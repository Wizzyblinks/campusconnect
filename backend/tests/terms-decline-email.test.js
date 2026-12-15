import assert from "node:assert/strict";
import test from "node:test";
import User from "../src/models/User.js";
import { declineTerms } from "../src/controllers/termsController.js";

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

test("declining Terms revokes the active token before attempting email delivery", async () => {
  const previous = {
    updateOne: User.updateOne,
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.RESEND_FROM,
    frontendUrl: process.env.FRONTEND_URL,
    fetch: globalThis.fetch,
    error: console.error,
  };
  let updateQuery;
  let update;
  let requestBody;
  process.env.RESEND_API_KEY = "test-resend-key";
  process.env.RESEND_FROM = "Campus Connect <test@example.com>";
  process.env.FRONTEND_URL = "https://campus.example.test";
  console.error = () => {};
  User.updateOne = async (query, updateDoc) => {
    updateQuery = query;
    update = updateDoc;
    return { modifiedCount: 1 };
  };
  globalThis.fetch = async (_url, options) => {
    requestBody = JSON.parse(options.body);
    return { ok: true, json: async () => ({ id: "terms-mail-1" }) };
  };

  try {
    const response = createResponse();
    await declineTerms({
      user: {
        _id: "64b000000000000000000001",
        email: "student@example.test",
        tokenVersion: 4,
        termsAcceptances: [],
      },
    }, response);

    assert.deepEqual(updateQuery, {
      _id: "64b000000000000000000001",
      tokenVersion: 4,
    });
    assert.deepEqual(update, { $inc: { tokenVersion: 1 } });
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.emailSent, true);
    assert.match(requestBody.text, /actively accept the current Terms/);
    assert.match(requestBody.text, /https:\/\/campus\.example\.test\/\?terms=required/);
  } finally {
    User.updateOne = previous.updateOne;
    if (previous.apiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previous.apiKey;
    if (previous.from === undefined) delete process.env.RESEND_FROM;
    else process.env.RESEND_FROM = previous.from;
    if (previous.frontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = previous.frontendUrl;
    globalThis.fetch = previous.fetch;
    console.error = previous.error;
  }
});

test("Terms decline still signs the user out when email delivery fails", async () => {
  const previous = {
    updateOne: User.updateOne,
    apiKey: process.env.RESEND_API_KEY,
    frontendUrl: process.env.FRONTEND_URL,
    fetch: globalThis.fetch,
    error: console.error,
  };
  process.env.RESEND_API_KEY = "test-resend-key";
  process.env.FRONTEND_URL = "https://campus.example.test";
  console.error = () => {};
  User.updateOne = async () => ({ modifiedCount: 1 });
  globalThis.fetch = async () => ({
    ok: false,
    status: 503,
    json: async () => ({ message: "provider unavailable" }),
  });

  try {
    const response = createResponse();
    await declineTerms({
      user: {
        _id: "64b000000000000000000002",
        email: "student@example.test",
        tokenVersion: 0,
        termsAcceptances: [],
      },
    }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.emailSent, false);
    assert.match(response.body.message, /signed out/i);
  } finally {
    User.updateOne = previous.updateOne;
    if (previous.apiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previous.apiKey;
    if (previous.frontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = previous.frontendUrl;
    globalThis.fetch = previous.fetch;
    console.error = previous.error;
  }
});

test("a stale token cannot trigger a second Terms decline email", async () => {
  const previous = {
    updateOne: User.updateOne,
    apiKey: process.env.RESEND_API_KEY,
    frontendUrl: process.env.FRONTEND_URL,
    fetch: globalThis.fetch,
    error: console.error,
  };
  let fetchCount = 0;
  process.env.RESEND_API_KEY = "test-resend-key";
  process.env.FRONTEND_URL = "https://campus.example.test";
  console.error = () => {};
  User.updateOne = async () => ({ modifiedCount: 0 });
  globalThis.fetch = async () => {
    fetchCount += 1;
    return { ok: true, json: async () => ({ id: "duplicate-email" }) };
  };

  try {
    const response = createResponse();
    await declineTerms({
      user: {
        _id: "64b000000000000000000003",
        email: "student@example.test",
        tokenVersion: 1,
        termsAcceptances: [],
      },
    }, response);
    assert.equal(response.statusCode, 401);
    assert.equal(fetchCount, 0);
  } finally {
    User.updateOne = previous.updateOne;
    if (previous.apiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previous.apiKey;
    if (previous.frontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = previous.frontendUrl;
    globalThis.fetch = previous.fetch;
    console.error = previous.error;
  }
});
