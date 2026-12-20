import assert from "node:assert/strict";
import test from "node:test";
import {
  getConfiguredWebOrigins,
  isAllowedWebOrigin,
} from "../src/config/webOrigins.js";

test("configured frontend URLs normalize to browser origins", () => {
  const originalCorsOrigin = process.env.CORS_ORIGIN;
  const originalFrontendUrl = process.env.FRONTEND_URL;
  process.env.CORS_ORIGIN = "https://campus.example/app/, https://admin.example/";
  process.env.FRONTEND_URL = "https://students.example/";

  try {
    const origins = getConfiguredWebOrigins();
    assert.deepEqual(origins, [
      "https://campus.example",
      "https://admin.example",
      "https://students.example",
    ]);
    assert.equal(isAllowedWebOrigin("https://campus.example", origins, true), true);
    assert.equal(isAllowedWebOrigin("https://students.example", origins, true), true);
    assert.equal(isAllowedWebOrigin("https://outside.example", origins, true), false);
  } finally {
    if (originalCorsOrigin === undefined) delete process.env.CORS_ORIGIN;
    else process.env.CORS_ORIGIN = originalCorsOrigin;
    if (originalFrontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = originalFrontendUrl;
  }
});

test("web origin authorization allows non-browser requests and development origins", () => {
  assert.equal(isAllowedWebOrigin(undefined, [], true), true);
  assert.equal(isAllowedWebOrigin("http://localhost:5173", [], false), true);
  assert.equal(isAllowedWebOrigin("null", ["https://campus.example"], true), false);
  assert.equal(isAllowedWebOrigin(
    "https://user:password@campus.example",
    ["https://campus.example"],
    true,
  ), false);
});

test("the apex and canonical production web origins can be allowlisted together", () => {
  const origins = [
    "https://campus-connect.com.ng",
    "https://www.campus-connect.com.ng",
  ];

  assert.equal(isAllowedWebOrigin("https://campus-connect.com.ng", origins, true), true);
  assert.equal(isAllowedWebOrigin("https://www.campus-connect.com.ng", origins, true), true);
  assert.equal(isAllowedWebOrigin("https://api.campus-connect.com.ng", origins, true), false);
});
