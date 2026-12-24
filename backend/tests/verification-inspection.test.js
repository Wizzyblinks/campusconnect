import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import Verification from "../src/models/Verification.js";
import { runVerificationInspections } from "../src/services/verificationInspection.js";

const baseAiResult = {
  decision: "manual_review",
  confidence: 25,
  extracted: {},
  findings: [],
};

const runInspection = (qrStatus, qrData = "") => runVerificationInspections(
  { buffer: Buffer.from("image"), mimetype: "image/png" },
  "student_id",
  "Ritman University",
  {
    verifyStudentDocument: async () => baseAiResult,
    decodeQrCode: async () => ({ status: qrStatus, data: qrData, format: qrData ? "QR_CODE" : "" }),
    decodeSupportedBarcode: async () => ({ status: "not_found", data: "", format: "" }),
  },
);

test("successfully decoded QR is retained as decoded and passes Verification enum validation", async () => {
  const result = await runInspection(
    "decoded",
    "https://campus.ritmanuniversity.org/school-gate-checkin/card?code=example",
  );
  assert.equal(result.decodedQr.status, "decoded");
  assert.equal(result.qrResult.status, "unavailable");

  const verification = new Verification({
    user: new mongoose.Types.ObjectId(),
    documentUrl: "private-document",
    documentType: "student_id",
    inspection: { qrStatus: result.decodedQr.status },
  });
  await verification.validate();
});

test("unreadable QR remains an inspection failure suitable for manual review", async () => {
  const result = await runInspection("invalid");
  assert.equal(result.decodedQr.status, "invalid");
  assert.equal(result.qrResult.status, "not_found");
});

test("missing QR code is recorded without failing the application inspection", async () => {
  const result = await runInspection("not_found");
  assert.equal(result.decodedQr.status, "not_found");
  assert.equal(result.qrResult.status, "not_found");
  assert.equal(result.aiResult.decision, "manual_review");
});

test("AI, QR, barcode, and payload inspection failures fall back to admin review", async () => {
  const result = await runVerificationInspections(
    { buffer: Buffer.from("image"), mimetype: "image/png" },
    "student_id",
    "Ritman University",
    {
      verifyStudentDocument: async () => { throw new Error("AI unavailable"); },
      decodeQrCode: async () => { throw new Error("decoder failed"); },
      decodeSupportedBarcode: async () => { throw new Error("barcode failed"); },
      inspectRitmanQrPayload: () => { throw new Error("inspector failed"); },
    },
  );

  assert.equal(result.aiResult.decision, "manual_review");
  assert.equal(result.decodedQr.status, "failed");
  assert.equal(result.decodedBarcode.status, "failed");
  assert.equal(result.qrResult.status, "failed");
  assert.equal(result.findings.length, 3);
});

test("QR payload inspection failure is retained for administrator review", async () => {
  const result = await runVerificationInspections(
    { buffer: Buffer.from("image"), mimetype: "image/png" },
    "student_id",
    "Ritman University",
    {
      verifyStudentDocument: async () => baseAiResult,
      decodeQrCode: async () => ({
        status: "decoded",
        data: "https://campus.ritmanuniversity.org/card?code=example",
        format: "QR_CODE",
      }),
      decodeSupportedBarcode: async () => ({ status: "not_found", data: "", format: "" }),
      inspectRitmanQrPayload: () => { throw new Error("inspector failed"); },
    },
  );

  assert.equal(result.decodedQr.status, "decoded");
  assert.equal(result.qrResult.status, "failed");
  assert.match(result.findings[0], /payload inspection failed/i);
});
