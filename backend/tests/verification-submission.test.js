import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import Verification from "../src/models/Verification.js";
import { submitVerification } from "../src/controllers/verificationController.js";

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

test("submission persists and notifies a pending application before optional inspection", async () => {
  const events = [];
  let createdVerification;
  const VerificationModel = {
    findOne: () => ({ select: async () => null }),
    create: async (fields) => {
      createdVerification = new Verification(fields);
      createdVerification.save = async () => {
        await createdVerification.validate();
        events.push(`saved:${createdVerification.status}`);
        return createdVerification;
      };
      await createdVerification.save();
      events.push("created");
      return createdVerification;
    },
  };
  const response = createResponse();
  const image = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

  await submitVerification({
    body: {
      documentType: "student_id",
      institutionName: "Ritman University",
      campusName: "Main Campus",
      submittedName: "Ada Student",
      registrationNumber: "RIT/2026/001",
      programme: "B.Sc. Computer Science",
      department: "Computer Science",
      faculty: "Science",
      level: "300",
    },
    file: { buffer: image, size: image.length, mimetype: "image/png" },
    user: { _id: new mongoose.Types.ObjectId() },
    app: { get: () => null },
  }, response, {
    VerificationModel,
    InstitutionModel: { findOne: async () => null },
    uploadDocument: async ({ folder, options }) => {
      assert.equal(folder, "campus-connect/private/student-verifications");
      assert.equal(options.type, "authenticated");
      assert.equal(options.access_mode, "authenticated");
      return {
        url: "private://student-id",
        publicId: "private-document-id",
        format: "png",
      };
    },
    notifyAdmins: async ({ verification }) => {
      assert.equal(verification.status, "pending");
      events.push("admin-notified");
    },
    notifyStudent: async (notification) => {
      assert.equal(notification.targetType, "verification");
      events.push("student-notified");
    },
    inspectDocument: async () => {
      events.push("inspection-started");
      assert.ok(events.indexOf("created") < events.indexOf("inspection-started"));
      throw new Error("AI and QR providers unavailable");
    },
  });

  assert.equal(response.statusCode, 201);
  assert.equal(response.body.verification.status, "pending");
  assert.equal(response.body.verification.history[0].status, "pending");
  assert.ok(events.indexOf("admin-notified") < events.indexOf("inspection-started"));
  assert.ok(events.indexOf("student-notified") < events.indexOf("inspection-started"));
  assert.equal(createdVerification.inspection.findings.length, 1);
});
