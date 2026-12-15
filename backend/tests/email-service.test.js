import assert from "node:assert/strict";
import test from "node:test";
import {
  getTermsLoginUrl,
  sendBroadcastEmail,
  sendTermsDeclinedEmail,
} from "../src/services/emailService.js";

const withEmailEnvironment = async (run) => {
  const previous = {
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.RESEND_FROM,
    frontendUrl: process.env.FRONTEND_URL,
    fetch: globalThis.fetch,
    error: console.error,
  };
  process.env.RESEND_API_KEY = "test-resend-key";
  process.env.RESEND_FROM = "Campus Connect <test@example.com>";
  process.env.FRONTEND_URL = "https://campus.example.test";
  console.error = () => {};
  try {
    await run();
  } finally {
    if (previous.apiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previous.apiKey;
    if (previous.from === undefined) delete process.env.RESEND_FROM;
    else process.env.RESEND_FROM = previous.from;
    if (previous.frontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = previous.frontendUrl;
    globalThis.fetch = previous.fetch;
    console.error = previous.error;
  }
};

test("Terms decline email sends a login-only link and explicitly requires active acceptance", async () => {
  await withEmailEnvironment(async () => {
    let request;
    globalThis.fetch = async (url, options) => {
      request = { url, options, body: JSON.parse(options.body) };
      return { ok: true, json: async () => ({ id: "email-terms-1" }) };
    };

    const result = await sendTermsDeclinedEmail({
      to: "student@example.test",
      loginUrl: getTermsLoginUrl(),
      termsVersion: "1.0.0",
    });

    assert.deepEqual(result, { id: "email-terms-1" });
    assert.equal(request.url, "https://api.resend.com/emails");
    assert.equal(request.options.headers.Authorization, "Bearer test-resend-key");
    assert.deepEqual(request.body.to, ["student@example.test"]);
    assert.match(request.body.text, /actively accept the current Terms/);
    assert.match(request.body.text, /does not accept the Terms/);
    assert.match(request.body.text, /https:\/\/campus\.example\.test\/\?terms=required/);
    assert.doesNotMatch(request.body.text, /accept-terms|token=/);
  });
});

test("broadcast email escapes markup and carries a stable provider idempotency key", async () => {
  await withEmailEnvironment(async () => {
    let request;
    globalThis.fetch = async (_url, options) => {
      request = { options, body: JSON.parse(options.body) };
      return { ok: true, json: async () => ({ id: "email-broadcast-1" }) };
    };

    await sendBroadcastEmail({
      to: "student@example.test",
      title: "<img src=x onerror=alert(1)>",
      message: "<script>alert(1)</script>",
      category: "General Announcement",
      loginUrl: "https://campus.example.test/?terms=required",
      idempotencyKey: "campus-broadcast-123-recipient-456",
    });

    assert.equal(
      request.options.headers["Idempotency-Key"],
      "campus-broadcast-123-recipient-456",
    );
    assert.doesNotMatch(request.body.html, /<img|<script>/);
    assert.match(request.body.html, /&lt;img/);
    assert.match(request.body.html, /&lt;script&gt;/);
  });
});

test("email failures are surfaced to callers for graceful handling", async () => {
  await withEmailEnvironment(async () => {
    globalThis.fetch = async () => ({
      ok: false,
      status: 503,
      json: async () => ({ message: "provider unavailable" }),
    });
    await assert.rejects(
      sendTermsDeclinedEmail({
        to: "student@example.test",
        loginUrl: getTermsLoginUrl(),
        termsVersion: "1.0.0",
      }),
      (error) => error.code === "RESEND_API_ERROR" && error.statusCode === 503,
    );
  });
});
