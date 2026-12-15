import assert from "node:assert/strict";
import test from "node:test";
import {
  CURRENT_TERMS_VERSION,
  hasAcceptedCurrentTerms,
} from "../src/config/terms.js";
import { acceptTerms } from "../src/controllers/termsController.js";
import { requireTermsAcceptance } from "../src/middleware/authMiddleware.js";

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

test("acceptance requires explicit consent and the current Terms version", async () => {
  let saveCount = 0;
  const req = {
    body: { accepted: true, version: CURRENT_TERMS_VERSION },
    user: {
      termsAcceptances: [],
      async save() { saveCount += 1; },
    },
  };
  const response = createResponse();

  await acceptTerms(req, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.termsAcceptance.version, CURRENT_TERMS_VERSION);
  assert.ok(response.body.termsAcceptance.acceptedAt instanceof Date);
  assert.equal(response.body.termsAcceptances.length, 1);
  assert.equal(saveCount, 1);

  const firstAcceptedAt = response.body.termsAcceptance.acceptedAt;
  const repeatedResponse = createResponse();
  await acceptTerms(req, repeatedResponse);
  assert.equal(repeatedResponse.statusCode, 200);
  assert.equal(repeatedResponse.body.termsAcceptances.length, 1);
  assert.equal(repeatedResponse.body.termsAcceptance.acceptedAt, firstAcceptedAt);
  assert.equal(saveCount, 1);

  const declinedResponse = createResponse();
  await acceptTerms({
    body: { accepted: false, version: CURRENT_TERMS_VERSION },
    user: { async save() { saveCount += 1; } },
  }, declinedResponse);
  assert.equal(declinedResponse.statusCode, 400);
  assert.equal(saveCount, 1);

  const staleResponse = createResponse();
  await acceptTerms({
    body: { accepted: true, version: "older-version" },
    user: { async save() { saveCount += 1; } },
  }, staleResponse);
  assert.equal(staleResponse.statusCode, 409);
  assert.equal(staleResponse.body.code, "TERMS_VERSION_CHANGED");
  assert.equal(saveCount, 1);
});
