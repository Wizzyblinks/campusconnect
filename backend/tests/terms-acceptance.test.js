import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import {
  CURRENT_TERMS_LAST_UPDATED,
  CURRENT_TERMS_VERSION,
  hasAcceptedCurrentTerms,
} from "../src/config/terms.js";
import {
  acceptTerms,
  getTermsVersion,
} from "../src/controllers/termsController.js";
import User from "../src/models/User.js";
import {
  authenticate,
  requireTermsAcceptance,
} from "../src/middleware/authMiddleware.js";

const createResponse = () => ({
  statusCode: 200,
  body: null,
  status(statusCode) {
    this.statusCode = statusCode;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

test("terms acceptance is current only for the required version with a timestamp", () => {
  assert.equal(hasAcceptedCurrentTerms([{
    version: CURRENT_TERMS_VERSION,
    acceptedAt: new Date(),
  }]), true);
  assert.equal(hasAcceptedCurrentTerms([{
    version: "older-version",
    acceptedAt: new Date(),
  }]), false);
  assert.equal(hasAcceptedCurrentTerms([{
    version: CURRENT_TERMS_VERSION,
    acceptedAt: null,
  }]), false);
});

test("Terms metadata returns the document update date without modifying user records", () => {
  const response = createResponse();
  getTermsVersion({}, response);

  assert.deepEqual(response.body, {
    requiredTermsVersion: CURRENT_TERMS_VERSION,
    lastUpdated: CURRENT_TERMS_LAST_UPDATED,
  });
  assert.equal(CURRENT_TERMS_LAST_UPDATED, "2026-12-22");
});

test("protected requests require current terms acceptance", () => {
  const response = createResponse();
  let continued = false;
  requireTermsAcceptance(
    { user: { termsAcceptances: [{ version: "older-version", acceptedAt: new Date() }] } },
    response,
    () => { continued = true; },
  );
  assert.equal(response.statusCode, 428);
  assert.equal(response.body.code, "TERMS_ACCEPTANCE_REQUIRED");
  assert.equal(response.body.requiredTermsVersion, CURRENT_TERMS_VERSION);
  assert.equal(continued, false);

  const acceptedResponse = createResponse();
  requireTermsAcceptance(
    { user: { termsAcceptances: [{ version: CURRENT_TERMS_VERSION, acceptedAt: new Date() }] } },
    acceptedResponse,
    () => { continued = true; },
  );
  assert.equal(acceptedResponse.statusCode, 200);
  assert.equal(continued, true);
});

test("acceptance updates Terms history without validating an existing display name", async (context) => {
  const legacyName = "Legacy Student 😀";
  const priorAcceptance = {
    version: "0.9.0",
    acceptedAt: new Date("2025-01-10T12:00:00.000Z"),
  };
  const user = new User({
    name: legacyName,
    email: "legacy@example.test",
    password: "securepassword",
    institution: new mongoose.Types.ObjectId(),
    campus: new mongoose.Types.ObjectId(),
    tokenVersion: 0,
    termsAcceptances: [priorAcceptance],
  });
  await assert.rejects(user.validate(), (error) => Boolean(error.errors.name));

  const persistedUser = {
    _id: user._id,
    name: user.name,
    termsAcceptances: [priorAcceptance],
  };
  const findOneAndUpdate = context.mock.method(
    User,
    "findOneAndUpdate",
    async (filter, update, options) => {
      assert.equal(filter._id, user._id);
      assert.deepEqual(filter.$or, [
        { tokenVersion: 0 },
        { tokenVersion: { $exists: false } },
      ]);
      assert.equal(
        filter.termsAcceptances.$not.$elemMatch.version,
        CURRENT_TERMS_VERSION,
      );
      assert.deepEqual(Object.keys(update), ["$push"]);
      assert.deepEqual(Object.keys(update.$push), ["termsAcceptances"]);
      assert.equal(update.$push.termsAcceptances.version, CURRENT_TERMS_VERSION);
      assert.ok(update.$push.termsAcceptances.acceptedAt instanceof Date);
      assert.equal(options.runValidators, true);

      persistedUser.termsAcceptances.push(update.$push.termsAcceptances);
      return { termsAcceptances: persistedUser.termsAcceptances };
    },
  );
  const save = context.mock.method(user, "save", async () => {
    throw new Error("Full-document save should not be used for Terms acceptance.");
  });
  const req = {
    body: { accepted: true, version: CURRENT_TERMS_VERSION },
    user,
  };
  const response = createResponse();

  await acceptTerms(req, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.termsAcceptance.version, CURRENT_TERMS_VERSION);
  assert.ok(response.body.termsAcceptance.acceptedAt instanceof Date);
  assert.equal(response.body.termsAcceptances.length, 2);
  assert.equal(response.body.termsAcceptances[0].acceptedAt.getTime(), priorAcceptance.acceptedAt.getTime());
  assert.equal(persistedUser.name, legacyName);
  assert.equal(user.name, legacyName);
  assert.equal(findOneAndUpdate.mock.callCount(), 1);
  assert.equal(save.mock.callCount(), 0);

  const firstAcceptedAt = response.body.termsAcceptance.acceptedAt;
  const repeatedResponse = createResponse();
  await acceptTerms(req, repeatedResponse);
  assert.equal(repeatedResponse.statusCode, 200);
  assert.equal(repeatedResponse.body.termsAcceptances.length, 2);
  assert.equal(
    repeatedResponse.body.termsAcceptance.acceptedAt.getTime(),
    firstAcceptedAt.getTime(),
  );
  assert.equal(findOneAndUpdate.mock.callCount(), 1);

  const declinedResponse = createResponse();
  await acceptTerms({
    body: { accepted: false, version: CURRENT_TERMS_VERSION },
    user: {},
  }, declinedResponse);
  assert.equal(declinedResponse.statusCode, 400);

  const staleResponse = createResponse();
  await acceptTerms({
    body: { accepted: true, version: "older-version" },
    user: {},
  }, staleResponse);
  assert.equal(staleResponse.statusCode, 409);
  assert.equal(staleResponse.body.code, "TERMS_VERSION_CHANGED");
});

test("unauthenticated users cannot accept Terms", async () => {
  const response = createResponse();
  let continued = false;

  await authenticate(
    { headers: {} },
    response,
    () => { continued = true; },
  );

  assert.equal(response.statusCode, 401);
  assert.equal(continued, false);
});
