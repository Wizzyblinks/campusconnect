import assert from "node:assert/strict";
import test from "node:test";
import {
  isValidDisplayName,
  isValidUsername,
  normalizeDisplayName,
  normalizeUsername,
} from "../src/services/usernames.js";

test("normal usernames and display names are accepted", () => {
  assert.equal(isValidUsername(normalizeUsername(" Student.One ")), true);
  assert.equal(isValidDisplayName(normalizeDisplayName("  Ada   Lovelace  ")), true);
});

test("emoji, stickers, invisible characters, HTML, and control characters are rejected", () => {
  assert.equal(isValidDisplayName("Ada Lovelace 😀"), false);
  assert.equal(isValidDisplayName("Ada Lovelace 🎓"), false);
  assert.equal(isValidDisplayName("𝓢tudent"), false);
  assert.equal(isValidDisplayName("Ada\u200B Lovelace"), false);
  assert.equal(isValidDisplayName("Ada<script>alert(1)</script>"), false);
  assert.equal(isValidDisplayName("Ada\nLovelace"), false);
});

test("malformed usernames and duplicate normalization are handled", () => {
  assert.equal(isValidUsername(normalizeUsername("  TEST_USER  ")), true);
  assert.equal(isValidUsername(normalizeUsername("test user")), false);
  assert.equal(isValidUsername(normalizeUsername("<script>")), false);
  assert.equal(isValidUsername(normalizeUsername("user😀name")), false);
  assert.equal(isValidUsername(normalizeUsername("user🎓")), false);
  assert.equal(isValidUsername(normalizeUsername("𝓤ser")), false);
  assert.equal(normalizeUsername("  MIXED.User  "), "mixed.user");
});
