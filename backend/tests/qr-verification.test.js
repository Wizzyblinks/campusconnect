import assert from "node:assert/strict";
import test from "node:test";
import { inspectRitmanQrPayload } from "../src/services/qrVerificationService.js";

test("Ritman QR structure is inconclusive until official verification is confirmed", () => {
  const result = inspectRitmanQrPayload(
    "https://campus.ritmanuniversity.org/school-gate-checkin/card?code=example",
    "Ritman University",
  );

  assert.equal(result.status, "unavailable");
  assert.equal(result.officialEndpoint, "https://campus.ritmanuniversity.org/school-gate-checkin/card");
  assert.match(result.reason, /not confirmed/i);
});

test("untrusted QR hosts and malformed Ritman URLs are rejected", () => {
  assert.equal(inspectRitmanQrPayload("https://example.com/card?code=x", "Ritman University").status, "invalid");
  assert.equal(inspectRitmanQrPayload("not-a-url", "Ritman University").status, "invalid");
  assert.equal(inspectRitmanQrPayload("https://campus.ritmanuniversity.org/other?code=x", "Ritman University").status, "invalid");
});
