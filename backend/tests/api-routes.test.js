import assert from "node:assert/strict";
import test from "node:test";
import app from "../src/app.js";

test("protected routes remain authenticated and message request routes are removed", async (context) => {
  const server = app.listen(0);
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const conversationId = "000000000000000000000001";

  const protectedRoutes = [
    ["GET", "/api/posts"],
    ["GET", "/api/posts/hidden"],
    ["GET", "/api/search/trending"],
    ["GET", "/api/notifications"],
    ["GET", "/api/messages/users?search=campus"],
    ["GET", "/api/messages/conversations"],
    ["POST", "/api/messages/conversations"],
    ["GET", `/api/messages/conversations/${conversationId}/messages`],
    ["POST", `/api/messages/conversations/${conversationId}/messages`],
    ["POST", "/api/profile/avatar"],
    ["GET", "/api/verification/admin/pending"],
    ["GET", `/api/verification/admin/${conversationId}`],
    ["GET", `/api/verification/admin/${conversationId}/document`],
    ["PATCH", `/api/verification/admin/${conversationId}`],
    ["GET", "/api/services/mine"],
    ["GET", "/api/services/requests"],
    ["POST", "/api/services/requests"],
    ["GET", "/api/services/admin/requests"],
    ["GET", "/api/study/resources"],
    ["POST", "/api/study/resources"],
    ["GET", "/api/study/ai/conversations"],
    ["POST", "/api/study/ai/conversations"],
    ["GET", "/api/study/admin/reports"],
    ["POST", "/api/auth/accept-terms"],
    ["POST", "/api/auth/decline-terms"],
    ["GET", "/api/admin/seller-applications"],
    ["PATCH", `/api/admin/seller-applications/${conversationId}`],
    ["GET", "/api/admin/broadcasts"],
    ["POST", "/api/admin/broadcasts"],
    ["GET", "/api/admin/broadcasts/options"],
    ["GET", "/api/admin/broadcasts/audience-count"],
  ];
  for (const [method, path] of protectedRoutes) {
    const response = await fetch(`${baseUrl}${path}`, { method });
    assert.equal(response.status, 401, `${method} ${path} should require authentication`);
  }

  for (const action of ["accept", "decline"]) {
    const response = await fetch(
      `${baseUrl}/api/messages/conversations/${conversationId}/${action}`,
      { method: "PATCH" },
    );
    assert.equal(response.status, 404, `message ${action} route should be removed`);
  }

  for (const duplicatedPath of [
    "/api/api/posts",
    "/api/api/search/trending",
    "/api/api/notifications",
  ]) {
    const response = await fetch(`${baseUrl}${duplicatedPath}`);
    assert.equal(response.status, 404, `${duplicatedPath} should not be a mounted route`);
  }

  const termsVersionResponse = await fetch(`${baseUrl}/api/auth/terms-version`);
  assert.equal(termsVersionResponse.status, 200);
  assert.equal(typeof (await termsVersionResponse.json()).requiredTermsVersion, "string");
});
