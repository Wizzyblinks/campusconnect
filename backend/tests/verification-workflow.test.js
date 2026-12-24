import assert from "node:assert/strict";
import test from "node:test";
import protect, { authenticate, requireTermsAcceptance } from "../src/middleware/authMiddleware.js";
import adminOnly from "../src/middleware/adminMiddleware.js";
import { CURRENT_TERMS_VERSION } from "../src/config/terms.js";
import { validateVerificationImage } from "../src/services/documentFileValidation.js";
import { canResubmitVerification, compareVerificationFields } from "../src/controllers/verificationController.js";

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

test("pending and flagged students pass feature protection after accepting current Terms", () => {
  assert.deepEqual(protect, [authenticate, requireTermsAcceptance]);

  for (const verificationStatus of ["pending", "flagged"]) {
    let continued = false;
    const response = createResponse();
    requireTermsAcceptance({
      user: {
        role: "student",
        isVerifiedStudent: false,
        verificationStatus,
        termsAcceptances: [{
          version: CURRENT_TERMS_VERSION,
          acceptedAt: new Date(),
        }],
      },
    }, response, () => { continued = true; });
    assert.equal(continued, true, `${verificationStatus} users retain platform access`);
  }
});

test("terms and admin authorization remain enforced", () => {
  const missingTerms = createResponse();
  requireTermsAcceptance({ user: { termsAcceptances: [] } }, missingTerms, () => {});
  assert.equal(missingTerms.statusCode, 428);

  const studentResponse = createResponse();
  adminOnly({ user: { role: "student" } }, studentResponse, () => {});
  assert.equal(studentResponse.statusCode, 403);

  let adminContinued = false;
  adminOnly({ user: { role: "admin" } }, createResponse(), () => { adminContinued = true; });
  assert.equal(adminContinued, true);
});
