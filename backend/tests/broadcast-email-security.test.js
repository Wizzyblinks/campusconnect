import assert from "node:assert/strict";
import test from "node:test";
import { sendBroadcastEmail } from "../src/services/emailService.js";

test("broadcast emails escape content and use a stable provider idempotency key", async () => {
  const previous = {
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.RESEND_FROM,
    fetch: globalThis.fetch,
    error: console.error,
  };
  process.env.RESEND_API_KEY = "test-resend-key";
  process.env.RESEND_FROM = "Campus Connect <test@example.com>";
  console.error = () => {};
  let request;
  globalThis.fetch = async (_url, options) => {
    request = { options, body: JSON.parse(options.body) };
    return { ok: true, json: async () => ({ id: "email-broadcast-test" }) };
  };

  try {
    await sendBroadcastEmail({
      to: "student@example.test",
      title: "<img src=x onerror=alert(1)>",
      message: "<script>alert(1)</script>",
      category: "General Announcement",
      loginUrl: "https://campus.example.test/",
      idempotencyKey: "campus-broadcast-test-recipient",
    });

    assert.equal(
      request.options.headers["Idempotency-Key"],
      "campus-broadcast-test-recipient",
    );
    assert.doesNotMatch(request.body.html, /<img|<script>/);
    assert.match(request.body.html, /&lt;img/);
    assert.match(request.body.html, /&lt;script&gt;/);
  } finally {
    globalThis.fetch = previous.fetch;
    console.error = previous.error;
    if (previous.apiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previous.apiKey;
    if (previous.from === undefined) delete process.env.RESEND_FROM;
    else process.env.RESEND_FROM = previous.from;
  }
});
