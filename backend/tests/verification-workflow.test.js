import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import { validateVerificationImage } from "../src/services/documentFileValidation.js";
import { canResubmitVerification, compareVerificationFields } from "../src/controllers/verificationController.js";
import { requireStudentVerification } from "../src/middleware/authMiddleware.js";

const createResponse = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

test("verification uploads require matching image signatures and supported MIME types", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.equal(validateVerificationImage({ buffer: png, mimetype: "image/png", size: png.length }).valid, true);

  assert.equal(validateVerificationImage({ buffer: png, mimetype: "image/jpeg", size: png.length }).valid, false);
  assert.equal(validateVerificationImage({ buffer: Buffer.from("not-an-image"), mimetype: "image/png", size: 12 }).valid, false);
});

test("OCR field comparison separates matches, mismatches and missing fields", () => {
  const result = compareVerificationFields({
    institutionName: "Ritman University",
    submitted: {
      name: "Ada Student",
      registrationNumber: "RIT/2024/001",
      institution: "Ritman University",
      department: "Computer Science",
      faculty: "Science",
      level: "300",
      programme: "B.Sc. Computer Science",
    },
    extracted: {
      name: "Ada Other",
      registrationNumber: "",
      institution: "Ritman University",
      department: "Computer Science",
      faculty: "Science",
      level: "300",
      programme: "B.Sc. Computer Science",
    },
  });

  assert.equal(result.comparisons.name, "mismatch");
  assert.equal(result.comparisons.registrationNumber, "missing");
  assert.equal(result.comparisons.department, "match");
  assert.ok(result.findings.some((finding) => finding.includes("Registration number")));
});

test("only rejected, clarification and revoked applications may resubmit", () => {
  assert.equal(canResubmitVerification("rejected"), true);
  assert.equal(canResubmitVerification("clarification_required"), true);
  assert.equal(canResubmitVerification("revoked"), true);
  assert.equal(canResubmitVerification("pending"), false);
  assert.equal(canResubmitVerification("manual_review"), false);
  assert.equal(canResubmitVerification("approved"), false);
});

test("verification gate blocks protected content while preserving essential routes", () => {
  const user = {
    _id: new mongoose.Types.ObjectId(),
    role: "student",
    isVerifiedStudent: false,
  };
  const blocked = createResponse();
  requireStudentVerification({ user, originalUrl: "/api/posts" }, blocked, () => {});
  assert.equal(blocked.statusCode, 403);
  assert.equal(blocked.body.code, "STUDENT_VERIFICATION_REQUIRED");

  const essential = createResponse();
  let continued = false;
  requireStudentVerification({ user, originalUrl: "/api/verification/status" }, essential, () => { continued = true; });
  assert.equal(continued, true);

  const trending = createResponse();
  continued = false;
  requireStudentVerification({ user, originalUrl: "/api/search/trending" }, trending, () => { continued = true; });
  assert.equal(trending.statusCode, 403);
  assert.equal(trending.body.code, "STUDENT_VERIFICATION_REQUIRED");

  const verifiedTrending = createResponse();
  continued = false;
  requireStudentVerification({
    user: { ...user, isVerifiedStudent: true },
    originalUrl: "/api/search/trending",
  }, verifiedTrending, () => { continued = true; });
  assert.equal(continued, true);

  const sellerApplication = createResponse();
  continued = false;
  requireStudentVerification({ user, originalUrl: "/api/marketplace/seller-application" }, sellerApplication, () => { continued = true; });
  assert.equal(continued, true);
});
