import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import Verification from "../src/models/Verification.js";
import { applyVerificationDecision } from "../src/services/verificationReview.js";

const makeVerification = () => ({
  status: "pending",
  history: [{ status: "pending", reason: "Submitted for administrator review" }],
  internalNotes: [],
  rejectionReason: "",
  isRestricted: false,
});

test("new verification applications default to pending", () => {
  const verification = new Verification({
    user: new mongoose.Types.ObjectId(),
    documentUrl: "private-document",
    documentType: "student_id",
  });
  assert.equal(verification.status, "pending");
});

test("approval records reviewer and timestamp and marks the student verified", () => {
  const verification = makeVerification();
  const reviewedBy = new mongoose.Types.ObjectId();
  const at = new Date("2026-12-24T11:00:00.000Z");
  const userUpdate = applyVerificationDecision({
    verification,
    status: "approved",
    reason: "",
    internalNote: "Matched the submitted records.",
    reviewedBy,
    at,
  });

  assert.equal(verification.status, "approved");
  assert.equal(verification.reviewedBy, reviewedBy);
  assert.equal(verification.reviewedAt, at);
  assert.equal(verification.history.at(-1).status, "approved");
  assert.equal(verification.internalNotes[0].createdBy, reviewedBy);
  assert.deepEqual(userUpdate, { isVerifiedStudent: true });
});

test("flagging records the reason and reviewer without restricting the account", () => {
  const verification = makeVerification();
  const reviewedBy = new mongoose.Types.ObjectId();
  const userUpdate = applyVerificationDecision({
    verification,
    status: "flagged",
    reason: "Institution details need independent confirmation.",
    internalNote: "",
    reviewedBy,
  });
  const account = { isRestricted: false, isVerifiedStudent: false };
  Object.assign(account, userUpdate);

  assert.equal(verification.status, "flagged");
  assert.equal(verification.rejectionReason, "Institution details need independent confirmation.");
  assert.equal(verification.history.at(-1).reason, verification.rejectionReason);
  assert.equal(verification.reviewedBy, reviewedBy);
  assert.ok(verification.reviewedAt instanceof Date);
  assert.equal(account.isRestricted, false);
  assert.equal(account.isVerifiedStudent, false);
});

test("flagged applications can be revisited and approved without losing audit history", () => {
  const verification = makeVerification();
  const adminId = new mongoose.Types.ObjectId();
  applyVerificationDecision({
    verification,
    status: "flagged",
    reason: "Check document issuing office.",
    internalNote: "",
    reviewedBy: adminId,
  });
  const userUpdate = applyVerificationDecision({
    verification,
    status: "approved",
    reason: "",
    internalNote: "Confirmed with the institution.",
    reviewedBy: adminId,
  });

  assert.equal(verification.status, "approved");
  assert.deepEqual(verification.history.map((item) => item.status), ["pending", "flagged", "approved"]);
  assert.equal(verification.history[1].reason, "Check document issuing office.");
  assert.deepEqual(userUpdate, { isVerifiedStudent: true });
});

test("rejection preserves earlier review history and does not erase the supplied reason", () => {
  const verification = makeVerification();
  verification.history.push({
    status: "flagged",
    reason: "Needs confirmation.",
    reviewedBy: new mongoose.Types.ObjectId(),
    at: new Date(),
  });
  applyVerificationDecision({
    verification,
    status: "rejected",
    reason: "The submitted document is not a student ID.",
    internalNote: "",
    reviewedBy: new mongoose.Types.ObjectId(),
  });

  assert.equal(verification.status, "rejected");
  assert.equal(verification.history.length, 3);
  assert.equal(verification.history.at(-1).reason, "The submitted document is not a student ID.");
});
