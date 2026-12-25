import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  NUC_UNIVERSITY_COUNT,
  serializeInstitutionDirectory,
} from "../src/services/institutionDirectory.js";
import {
  applyNucUniversityRecord,
  ensureNucMainCampus,
  hasNucMainCampus,
  planNucUniversitySeed,
  validateNucUniversityDirectory,
} from "../src/services/nucUniversitySeed.js";

const directory = JSON.parse(
  await readFile(new URL("../src/data/nucUniversities.json", import.meta.url), "utf8"),
);
const universities = validateNucUniversityDirectory(directory);
const ritman = universities.find((university) => university.name.startsWith("Ritman University"));

test("the imported NUC directory contains every uniquely identified university by ownership", () => {
  const ownershipCounts = universities.reduce((counts, university) => {
    counts[university.type] += 1;
    return counts;
  }, { federal: 0, state: 0, private: 0 });

  assert.equal(universities.length, NUC_UNIVERSITY_COUNT);
  assert.deepEqual(ownershipCounts, { federal: 79, state: 69, private: 207 });
  assert.equal(new Set(universities.map((university) => university.nucId)).size, NUC_UNIVERSITY_COUNT);
  assert.deepEqual(directory.expectedOwnershipCounts, ownershipCounts);
});

test("Main Campus is added for every NUC university without replacing custom campuses", () => {
  for (const university of universities) {
    const institution = { campuses: [] };
    applyNucUniversityRecord(institution, university);
    assert.deepEqual(institution.campuses, [{ name: "Main Campus", active: true }]);
  }

  const existing = {
    _id: "existing-ritman-id",
    name: "Ritman University",
    state: "Akwa Ibom",
    type: "private",
    campuses: [
      { _id: "ritman-main-id", name: "Main Campus", active: true },
      { _id: "ritman-green-id", name: "Green Campus", active: true },
      { _id: "ritman-custom-id", name: "Custom Campus", active: true },
    ],
  };
  const [plan] = planNucUniversitySeed([ritman], [existing]);
  assert.equal(plan.existingInstitution, existing);
  applyNucUniversityRecord(existing, plan.university);

  assert.equal(existing._id, "existing-ritman-id");
  assert.equal(existing.nucId, ritman.nucId);
  assert.equal(existing.campuses.find((campus) => campus.name === "Main Campus")._id, "ritman-main-id");
  assert.equal(existing.campuses.some((campus) => campus.name === "Green Campus"), true);
  assert.equal(existing.campuses.some((campus) => campus.name === "Custom Campus"), true);
});

test("directory serialization exposes all imported and custom institutions with active campuses", () => {
  const records = universities.map((university) => ({
    _id: `mongo-${university.nucId}`,
    name: university.name,
    nucId: university.nucId,
    state: university.state,
    type: university.type,
    campuses: [{ _id: `campus-${university.nucId}`, name: "Main Campus", active: true }],
  }));
  records.push({
    _id: "custom-institution-id",
    name: "Custom Institution",
    type: "other",
    state: "Lagos",
    campuses: [
      { _id: "custom-campus-id", name: "Custom Campus", active: true },
      { _id: "inactive-campus-id", name: "Inactive Campus", active: false },
    ],
  });

  const response = serializeInstitutionDirectory(records);
  assert.equal(response.institutions.length, 356);
  assert.equal(response.institutions.filter((item) => item.nucId).length, NUC_UNIVERSITY_COUNT);
  assert.deepEqual(
    response.institutions.at(-1).campuses.map((campus) => campus.name),
    ["Custom Campus"],
  );

  const duplicateNucRecord = {
    ...records[0],
    _id: "duplicate-mongo-id",
  };
  const incompleteResponse = serializeInstitutionDirectory([...records, duplicateNucRecord]);
  assert.equal(
    new Set(incompleteResponse.institutions.map((item) => item.nucId).filter(Boolean)).size,
    NUC_UNIVERSITY_COUNT,
  );
});

test("the registration directory supplies Main Campus when universities have not been seeded", () => {
  const response = serializeInstitutionDirectory([]);
  assert.equal(response.institutions.length, NUC_UNIVERSITY_COUNT);
  assert.equal(new Set(response.institutions.map((item) => item.nucId)).size, NUC_UNIVERSITY_COUNT);
  assert.ok(response.institutions.every((item) => (
    item.campuses.some((campus) => campus.name === "Main Campus")
  )));
  assert.deepEqual(
    response.institutions.reduce((counts, institution) => {
      counts[institution.type] += 1;
      return counts;
    }, { federal: 0, state: 0, private: 0 }),
    { federal: 79, state: 69, private: 207 },
  );
});

test("registration directory maps Ritman to its existing IDs and preserves all active campuses", () => {
  const existing = {
    _id: "existing-ritman-id",
    name: "Ritman University",
    shortName: "Ritman",
    state: "Akwa Ibom",
    type: "private",
    campuses: [
      { _id: "ritman-main-id", name: "Main Campus", active: true },
      { _id: "ritman-custom-id", name: "Custom Campus", active: true },
      { _id: "ritman-inactive-id", name: "Inactive Campus", active: false },
    ],
  };
  const response = serializeInstitutionDirectory([existing]);
  const ritmanEntry = response.institutions.find((item) => item.nucId === ritman.nucId);

  assert.equal(ritmanEntry._id, existing._id);
  assert.deepEqual(
    ritmanEntry.campuses.map((campus) => campus._id),
    ["ritman-main-id", "ritman-custom-id"],
  );
  assert.equal(response.institutions.filter((item) => item._id === existing._id).length, 1);
});

test("directory validation rejects duplicate identities and incomplete records", () => {
  assert.throws(
    () => validateNucUniversityDirectory({
      ...directory,
      universities: [universities[0], { ...universities[1], nucId: universities[0].nucId }],
    }),
    /duplicate records/,
  );
  assert.throws(
    () => validateNucUniversityDirectory({
      ...directory,
      universities: [{ ...universities[0], state: "" }],
    }),
    /incomplete record/,
  );
});

test("Main Campus is activated in place when it already exists but is inactive", () => {
  const institution = {
    campuses: [{ _id: "saved-main-campus-id", name: "Main Campus", active: false }],
  };

  assert.equal(ensureNucMainCampus(institution), "activated");
  assert.equal(institution.campuses.length, 1);
  assert.equal(institution.campuses[0]._id, "saved-main-campus-id");
  assert.equal(institution.campuses[0].active, true);
});

test("existing institution short names can safely match an otherwise unmatched university", () => {
  const ritmanUniversity = universities.find((university) => university.nucId === "198");
  const existing = {
    _id: "existing-ritman-id",
    name: "Ritman",
    shortName: "Ritman University",
    campuses: [{ _id: "ritman-main-id", name: "  Main   Campus ", active: true }],
  };
  const [plan] = planNucUniversitySeed([ritmanUniversity], [existing]);

  assert.equal(plan.existingInstitution, existing);
  assert.equal(hasNucMainCampus(existing), true);
  assert.equal(ensureNucMainCampus(existing), "unchanged");
  assert.equal(existing.campuses.length, 1);
  assert.equal(existing.campuses[0]._id, "ritman-main-id");
});

test("duplicate existing name or short-name candidates are rejected as ambiguous", () => {
  const university = universities.find((record) => record.nucId === "103");
  const first = { _id: "fuo-name-id", name: "Federal University, Otuoke, Bayelsa", campuses: [] };
  const second = { _id: "fuo-alias-id", name: "FUO", shortName: "Federal University, Otuoke, Bayelsa", campuses: [] };

  assert.throws(
    () => planNucUniversitySeed([university], [first, second]),
    /Ambiguous existing institution match/,
  );
});
