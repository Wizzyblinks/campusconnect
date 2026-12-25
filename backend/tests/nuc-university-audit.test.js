import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runNucUniversityAudit } from "../scripts/audit-nuc-universities.js";
import { auditNucUniversityDirectory } from "../src/services/nucUniversityAudit.js";
import {
  requireNucSeedApplyTarget,
  requireProductionMongoTarget,
  verifyProductionMongoConnection,
} from "../src/services/productionMongoTarget.js";

const directory = JSON.parse(
  await readFile(new URL("../src/data/nucUniversities.json", import.meta.url), "utf8"),
);
const productionEnvironment = {
  NODE_ENV: "production",
  STACKSHIFT_ENVIRONMENT: "production",
  STACKSHIFT_PRODUCTION_MONGO_HOST: "prod-mongo.example.invalid",
  STACKSHIFT_PRODUCTION_MONGO_DATABASE: "campus-connect-prod",
  MONGO_URI: "mongodb://prod-mongo.example.invalid/campus-connect-prod",
};

test("production audit requires explicit deployment, database and host confirmation", () => {
  assert.throws(
    () => requireProductionMongoTarget({
      ...productionEnvironment,
      STACKSHIFT_ENVIRONMENT: "staging",
    }),
    /StackShift production environment/,
  );
  assert.throws(
    () => requireProductionMongoTarget({
      ...productionEnvironment,
      STACKSHIFT_PRODUCTION_MONGO_HOST: "",
    }),
    /expected production host and database/,
  );
  assert.throws(
    () => requireProductionMongoTarget({
      ...productionEnvironment,
      MONGO_URI: "",
    }),
    (error) => {
      assert.match(error.message, /MONGO_URI/);
      assert.equal(error.message.includes(productionEnvironment.MONGO_URI), false);
      return true;
    },
  );
  for (const [key, value] of [
    ["STACKSHIFT_PRODUCTION_MONGO_HOST", "localhost"],
    ["STACKSHIFT_PRODUCTION_MONGO_HOST", "127.0.0.1"],
    ["STACKSHIFT_PRODUCTION_MONGO_HOST", "staging-mongo.example.invalid"],
    ["STACKSHIFT_PRODUCTION_MONGO_DATABASE", "campus-connect-staging"],
  ]) {
    assert.throws(
      () => requireProductionMongoTarget({
        ...productionEnvironment,
        [key]: value,
      }),
      /local or marked non-production/,
    );
  }
});

test("connected database must match the configured production host and database", () => {
  const target = requireProductionMongoTarget(productionEnvironment);
  assert.deepEqual(
    verifyProductionMongoConnection(target, {
      host: "PROD-MONGO.EXAMPLE.INVALID.",
      name: "campus-connect-prod",
    }),
    { environment: "StackShift production", database: "campus-connect-prod" },
  );
  assert.throws(
    () => verifyProductionMongoConnection(target, {
      host: "staging-mongo.example.invalid",
      name: "campus-connect-prod",
    }),
    /does not match the configured production target/,
  );
});

test("seed writes require explicit confirmation and verified production environment", () => {
  assert.equal(requireNucSeedApplyTarget([], productionEnvironment), null);
  assert.throws(
    () => requireNucSeedApplyTarget(["--apply"], productionEnvironment),
    /requires --apply --allow-production/,
  );
  assert.throws(
    () => requireNucSeedApplyTarget(
      ["--apply", "--allow-production"],
      { ...productionEnvironment, STACKSHIFT_ENVIRONMENT: "staging" },
    ),
    /StackShift production environment/,
  );
  assert.deepEqual(
    requireNucSeedApplyTarget(["--apply", "--allow-production"], productionEnvironment),
    {
      expectedHost: "prod-mongo.example.invalid",
      expectedDatabase: "campus-connect-prod",
    },
  );
});

test("audit reports all NUC decisions, existing campuses and Ritman without mutating records", () => {
  const ritman = Object.freeze({
    _id: "ritman-existing-id",
    name: "Ritman University",
    shortName: "Ritman",
    nucId: "",
    type: "private",
    state: "Akwa Ibom",
    campuses: Object.freeze([
      Object.freeze({ _id: "ritman-main-id", name: "Main Campus", active: true }),
      Object.freeze({ _id: "ritman-custom-id", name: "Custom Campus", active: true }),
    ]),
  });
  const customInstitution = Object.freeze({
    _id: "custom-id",
    name: "Local Custom University",
    shortName: "LCU",
    type: "other",
    state: "Lagos",
    campuses: Object.freeze([
      Object.freeze({ _id: "custom-campus-id", name: "Custom Campus", active: true }),
    ]),
  });
  const institutions = Object.freeze([ritman, customInstitution]);
  const before = JSON.stringify(institutions);

  assert.throws(
    () => auditNucUniversityDirectory({
      ...directory,
      universities: directory.universities.slice(1),
    }, institutions),
    /requires 355 universities/,
  );

  const report = auditNucUniversityDirectory(directory, institutions);

  assert.deepEqual(report.counts, {
    nucUniversities: 355,
    institutionsExamined: 2,
    campusesExamined: 3,
    exactNucMatches: 1,
    unmatchedNucUniversities: 354,
    existingInstitutionsNotMatched: 1,
    ambiguousMatches: 0,
    proposedInsertions: 354,
    proposedCampusAdditions: 0,
  });
  assert.deepEqual(report.exactMatches[0].matchMethods, ["NUC alias: Ritman University"]);
  assert.equal(report.exactMatches[0].nucType, "private");
  assert.equal(report.exactMatches[0].nucState, "Akwa Ibom");
  assert.equal(report.ritman.exists, true);
  assert.equal(report.ritman.mainCampusStatus, "active");
  assert.equal(report.ritman.mainCampusId, "ritman-main-id");
  assert.equal(report.proposedInsertions[0].campusToCreate, "Main Campus");
  assert.deepEqual(report.potentialDuplicates.existingIdentityCollisions, []);
  assert.equal(JSON.stringify(institutions), before);
});

test("audit flags ambiguous matches and reports potential normalized-name duplicates", () => {
  const first = Object.freeze({
    _id: "federal-1",
    name: "Federal University, Otuoke, Bayelsa",
    shortName: "",
    type: "federal",
    state: "Bayelsa",
    campuses: Object.freeze([]),
  });
  const second = Object.freeze({
    _id: "federal-2",
    name: "Federal University, Otuoke, Bayelsa",
    shortName: "FUO",
    type: "federal",
    state: "Bayelsa",
    campuses: Object.freeze([]),
  });
  const report = auditNucUniversityDirectory(directory, [first, second]);

  assert.ok(report.ambiguousMatches.length > 0);
  assert.ok(report.potentialDuplicates.existingIdentityCollisions.length > 0);
  assert.ok(report.ambiguousMatches.some(
    (match) => match.name === "Federal University, Otuoke, Bayelsa",
  ));
});

test("audit flags a name alias whose existing state or ownership conflicts with NUC", () => {
  const ritman = Object.freeze({
    _id: "custom-collision-id",
    name: "Ritman University",
    type: "other",
    state: "Lagos",
    campuses: Object.freeze([]),
  });
  const report = auditNucUniversityDirectory(directory, [ritman]);
  const flaggedRitman = report.ambiguousMatches.find(
    (match) => match.nucId === "198",
  );

  assert.ok(flaggedRitman);
  assert.ok(flaggedRitman.issues.some((issue) => issue.includes("state or ownership conflicts")));
  assert.equal(report.proposedInsertions.some((item) => item.nucId === "198"), false);
});

test("production audit refuses local targets before connecting and only reads on verified targets", async () => {
  let connectCalls = 0;
  let disconnectCalls = 0;
  let readCalls = 0;
  const output = [];
  const frozenInstitutions = Object.freeze([]);

  await assert.rejects(
    runNucUniversityAudit({
      environment: { ...productionEnvironment, NODE_ENV: "development" },
      connect: async () => {
        connectCalls += 1;
      },
      disconnect: async () => { disconnectCalls += 1; },
      findInstitutions: async () => { readCalls += 1; return frozenInstitutions; },
      log: (message) => output.push(message),
    }),
    /StackShift production environment/,
  );
  assert.equal(connectCalls, 0);
  assert.equal(readCalls, 0);
  assert.equal(disconnectCalls, 0);

  await runNucUniversityAudit({
    environment: productionEnvironment,
    connection: { host: "prod-mongo.example.invalid", name: "campus-connect-prod" },
    connect: async () => {
      connectCalls += 1;
    },
    disconnect: async () => { disconnectCalls += 1; },
    findInstitutions: async () => { readCalls += 1; return frozenInstitutions; },
    log: (message) => output.push(message),
  });

  assert.equal(connectCalls, 1);
  assert.equal(disconnectCalls, 1);
  assert.equal(readCalls, 1);
  assert.equal(output[0].includes("campus-connect-prod"), true);
  assert.equal(output.some((message) => message.includes("prod-mongo.example.invalid")), false);
  assert.equal(output.some((message) => message.includes(productionEnvironment.MONGO_URI)), false);
});
