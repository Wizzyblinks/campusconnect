import assert from "node:assert/strict";
import mongoose from "mongoose";
import test from "node:test";
import {
  connectDBWithoutAutomaticSchemaWrites,
  getMongoUri,
} from "../src/config/db.js";
import { executeNucUniversitySeed } from "../src/services/nucUniversitySeedExecution.js";

test("MongoDB configuration uses the application's MONGO_URI setting", () => {
  const uri = "mongodb://localhost/campus-connect-test";
  assert.equal(getMongoUri({ MONGO_URI: uri }), uri);
  assert.throws(
    () => getMongoUri({ MONGODB_URI: uri }),
    /MongoDB configuration is missing \(MONGO_URI\)/,
  );
});

test("seed connections disable automatic index and collection writes", async () => {
  const originalConnect = mongoose.connect;
  const originalUri = process.env.MONGO_URI;
  const calls = [];
  mongoose.connect = async (...args) => {
    calls.push(args);
    return mongoose;
  };
  process.env.MONGO_URI = "mongodb://seed-test.invalid/campus-connect-test";

  try {
    await connectDBWithoutAutomaticSchemaWrites();
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], process.env.MONGO_URI);
    assert.deepEqual(calls[0][1], { autoIndex: false, autoCreate: false });
  } finally {
    mongoose.connect = originalConnect;
    if (originalUri === undefined) delete process.env.MONGO_URI;
    else process.env.MONGO_URI = originalUri;
  }
});

test("NUC seed defaults to a dry run and never invokes persistence", async () => {
  const plans = [
    {
      university: { nucId: "101", name: "Federal University", type: "federal", state: "Lagos" },
      existingInstitution: null,
    },
    {
      university: { nucId: "102", name: "State University", type: "state", state: "Oyo" },
      existingInstitution: {
        _id: "existing-id",
        campuses: [{ _id: "custom-campus-id", name: "Custom Campus", active: true }],
      },
    },
  ];
  const messages = [];
  let saveCalls = 0;

  const result = await executeNucUniversitySeed(plans, {
    saveInstitution: async () => {
      saveCalls += 1;
    },
    log: (message) => messages.push(message),
  });

  assert.deepEqual(result, {
    applied: false,
    newInstitutions: 1,
    matchedInstitutions: 1,
    campusesToAdd: 2,
  });
  assert.equal(saveCalls, 0);
  assert.match(messages[0], /^Dry run only:/);
  assert.match(messages[1], /No database records were changed/);
});

test("applying the NUC seed requires an explicit persistence function", async () => {
  await assert.rejects(
    executeNucUniversitySeed([], { apply: true }),
    /persistence function is required/,
  );
});
