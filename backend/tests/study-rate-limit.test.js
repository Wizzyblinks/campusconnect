import assert from "node:assert/strict";
import test from "node:test";
import { createStudyRateLimiter } from "../src/middleware/studyRateLimit.js";

const invoke = (middleware, id, now) => {
  const response = {
    statusCode: 200,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    set(key, value) { this.headers[key] = value; return this; },
    json(body) { this.body = body; return this; },
  };
  let continued = false;
  middleware({ user: { _id: id } }, response, () => { continued = true; });
  return { response, continued, now };
};

test("study assistant rate limiting is per-user and resets after the window", () => {
  let now = 1000;
  const limiter = createStudyRateLimiter({ windowMs: 1000, maxRequests: 2, now: () => now });
  assert.equal(invoke(limiter, "student-a").continued, true);
  assert.equal(invoke(limiter, "student-a").continued, true);
  const limited = invoke(limiter, "student-a");
  assert.equal(limited.response.statusCode, 429);
  assert.equal(limited.response.headers["Retry-After"], "1");
  assert.equal(invoke(limiter, "student-b").continued, true);
  now += 1000;
  assert.equal(invoke(limiter, "student-a").continued, true);
});

test("study assistant rate limiting rejects requests without an authenticated user", () => {
  const limiter = createStudyRateLimiter();
  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  limiter({}, response, () => assert.fail("unauthenticated requests must not continue"));
  assert.equal(response.statusCode, 401);
});
