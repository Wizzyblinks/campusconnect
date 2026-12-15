import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import {
  buildAudienceFilter,
  normalizeBroadcastInput,
} from "../src/controllers/broadcastController.js";

const institutionId = new mongoose.Types.ObjectId();
const campusId = new mongoose.Types.ObjectId();

test("broadcast input is normalized as plain text and hashes the complete request", () => {
  const input = {
    title: "  <b>Platform update</b>  ",
    message: "Hello <script>alert(1)</script>\r\nStudents & staff",
    category: "Platform Update",
    audience: { type: "all_users" },
    sendEmail: true,
  };
  const normalized = normalizeBroadcastInput(input);

  assert.equal(normalized.title, "Platform update");
  assert.equal(normalized.message, "Hello alert(1)\nStudents & staff");
  assert.match(normalized.requestHash, /^[a-f0-9]{64}$/);
  assert.notEqual(
    normalized.requestHash,
    normalizeBroadcastInput({ ...input, sendEmail: false }).requestHash,
  );
});

test("broadcast validation rejects markup-only, oversized, and unsupported content", () => {
  assert.throws(
    () => normalizeBroadcastInput({
      title: "<b></b>",
      message: "announcement",
      category: "Platform Update",
      audience: { type: "all_users" },
      sendEmail: false,
    }),
    /title must be/i,
  );
  assert.throws(
    () => normalizeBroadcastInput({
      title: "Announcement",
      message: "x".repeat(2001),
      category: "Platform Update",
      audience: { type: "all_users" },
      sendEmail: false,
    }),
    /message 1–2000/i,
  );
  assert.throws(
    () => normalizeBroadcastInput({
      title: "Announcement",
      message: "hello",
      category: "Unsupported",
      audience: { type: "all_users" },
      sendEmail: false,
    }),
    /category/i,
  );
});

test("broadcast audience filters include the expected role and institution scope", () => {
  assert.deepEqual(buildAudienceFilter({ type: "all_users" }), {});
  assert.deepEqual(buildAudienceFilter({ type: "students" }), {
    role: "student",
  });
  assert.deepEqual(buildAudienceFilter({ type: "verified_students" }), {
    role: "student",
    isVerifiedStudent: true,
  });
  assert.deepEqual(buildAudienceFilter({
    type: "institution",
    institution: institutionId,
  }), { institution: institutionId });
  assert.deepEqual(buildAudienceFilter({
    type: "campus",
    institution: institutionId,
    campus: campusId,
  }), { institution: institutionId, campus: campusId });
});
