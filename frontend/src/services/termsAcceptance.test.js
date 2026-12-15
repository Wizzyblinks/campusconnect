import assert from "node:assert/strict";
import test from "node:test";
import { hasAcceptedCurrentTerms } from "./termsAcceptance.js";

test("terms acceptance is current only when its version and timestamp match", () => {
  const acceptedUser = {
    requiredTermsVersion: "1.0.0",
    termsAcceptances: [
      { version: "0.9.0", acceptedAt: "2026-11-01T10:00:00.000Z" },
      { version: "1.0.0", acceptedAt: "2026-12-13T10:00:00.000Z" },
    ],
  };

  assert.equal(hasAcceptedCurrentTerms(acceptedUser), true);
  assert.equal(hasAcceptedCurrentTerms({
    ...acceptedUser,
    requiredTermsVersion: "1.1.0",
  }), false);
  assert.equal(hasAcceptedCurrentTerms({
    ...acceptedUser,
    termsAcceptances: [{ version: "1.0.0", acceptedAt: null }],
  }), false);
  assert.equal(hasAcceptedCurrentTerms({}), false);
});
