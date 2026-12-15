import assert from "node:assert/strict";
import test from "node:test";
import adminOnly from "../src/middleware/adminMiddleware.js";
import { buildAudienceFilter } from "../src/controllers/broadcastController.js";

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

test("students are denied broadcast administration and administrators continue", () => {
  const denied = createResponse();
  let continued = false;
  adminOnly({ user: { role: "student" } }, denied, () => {
    continued = true;
  });
  assert.equal(denied.statusCode, 403);
  assert.equal(denied.body.message, "Admin access required");
  assert.equal(continued, false);

  const allowed = createResponse();
  adminOnly({ user: { role: "admin" } }, allowed, () => {
    continued = true;
  });
  assert.equal(allowed.statusCode, 200);
  assert.equal(continued, true);
});

test("broadcast recipient filters are restricted to the administrator campus", () => {
  const scope = {
    institution: "institution-a",
    campus: "campus-a",
  };
  assert.deepEqual(buildAudienceFilter({ type: "all_users" }, scope), scope);
  assert.deepEqual(buildAudienceFilter({ type: "verified_students" }, scope), {
    ...scope,
    role: "student",
    isVerifiedStudent: true,
  });
  assert.throws(
    () => buildAudienceFilter({
      type: "campus",
      institution: "institution-a",
      campus: "campus-b",
    }, scope),
    /assigned campus/,
  );
});
