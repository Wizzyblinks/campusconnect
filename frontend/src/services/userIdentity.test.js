import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeDisplayName,
  normalizeUserIdentity,
  validateDisplayName,
} from "./userIdentity.js";

test("normalizes the login response id for components that use _id", () => {
  const user = { id: "student-id", name: "Student" };
  assert.equal(normalizeUserIdentity(user)._id, "student-id");
});

test("preserves an existing MongoDB _id", () => {
  const user = { id: "legacy-id", _id: "mongo-id" };
  assert.equal(normalizeUserIdentity(user)._id, "mongo-id");
});

test("display names reject emojis, markup, and invisible characters", () => {
  assert.equal(validateDisplayName("Ada Lovelace"), "");
  assert.equal(validateDisplayName("Ada Lovelace 😀"), "Display name cannot contain emojis or decorative symbols.");
  assert.equal(validateDisplayName("𝓢tudent"), "Display name cannot contain emojis or decorative symbols.");
  assert.equal(validateDisplayName("Ada<script>x</script>"), "Display name cannot contain HTML or script markup.");
  assert.equal(validateDisplayName("Ada\u200B Lovelace"), "Display name cannot contain control or invisible characters.");
  assert.equal(normalizeDisplayName("  Ada   Lovelace  "), "Ada Lovelace");
});
