import assert from "node:assert/strict";
import test from "node:test";
import { canRequestTrending } from "./trendingAccess.js";

test("verified and unverified users can request trending", () => {
  assert.equal(canRequestTrending({ isVerifiedStudent: true }), true);
  assert.equal(canRequestTrending({ isVerifiedStudent: false }), true);
  assert.equal(canRequestTrending({ isVerifiedStudent: false, verificationStatus: "flagged" }), true);
});

test("logged-out users cannot request authenticated trending", () => {
  assert.equal(canRequestTrending(null), false);
});

test("administrators can request trending", () => {
  assert.equal(canRequestTrending({ role: "admin" }), true);
});
