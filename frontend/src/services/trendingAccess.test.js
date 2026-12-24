import assert from "node:assert/strict";
import test from "node:test";
import { canRequestTrending } from "./trendingAccess.js";

test("verified users can request trending once verification state is loaded", () => {
  assert.equal(canRequestTrending({ isVerifiedStudent: true }, true), true);
});

test("unverified users cannot request trending", () => {
  assert.equal(canRequestTrending({ isVerifiedStudent: false }, true), false);
});

test("users cannot request trending while verification state is loading", () => {
  assert.equal(canRequestTrending({ isVerifiedStudent: true }, false), false);
  assert.equal(canRequestTrending({ isVerifiedStudent: false }, false), false);
});

test("logged-out users cannot request authenticated trending", () => {
  assert.equal(canRequestTrending(null, true), false);
});

test("administrators retain access after the gate state has loaded", () => {
  assert.equal(canRequestTrending({ role: "admin" }, true), true);
});
