import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import {
  resolveVerificationPlace,
  VerificationPlaceError,
} from "../src/services/verificationPlace.js";
import Verification from "../src/models/Verification.js";
import {
  buildVerificationListFilter,
  verificationAdminScope,
  verificationMatchesAdminScope,
} from "../src/controllers/verificationController.js";

const institutionId = new mongoose.Types.ObjectId();
const mainCampusId = new mongoose.Types.ObjectId();

const listedInstitution = {
  _id: institutionId,
  name: "Ritman University",
  active: true,
  campuses: [
    { _id: mainCampusId, name: "Main Campus", active: true },
  ],
};

test("listed university and campus retain their directory IDs and canonical names", () => {
  const place = resolveVerificationPlace({
    institution: listedInstitution,
    campusId: String(mainCampusId),
    institutionName: "Ritman University",
    campusName: "Main Campus",
  });

  assert.equal(String(place.institution), String(institutionId));
  assert.equal(String(place.campus), String(mainCampusId));
  assert.equal(place.institutionName, "Ritman University");
  assert.equal(place.campusName, "Main Campus");
});

test("custom university and campus remain reviewable name-only values", () => {
  const place = resolveVerificationPlace({
    institution: null,
    campusId: "",
    institutionName: "New Nigerian University",
    campusName: "North Campus",
  });
  const verification = new Verification({
    user: new mongoose.Types.ObjectId(),
    documentUrl: "private-document-url",
    documentType: "student_id",
    ...place,
  });

  assert.equal(place.institution, null);
  assert.equal(place.campus, null);
  assert.equal(verification.institutionName, "New Nigerian University");
  assert.equal(verification.campusName, "North Campus");
});

test("a custom campus preserves its listed university relation", () => {
  const place = resolveVerificationPlace({
    institution: listedInstitution,
    campusId: "",
    institutionName: "Ritman University",
    campusName: "Learning Centre",
  });

  assert.equal(String(place.institution), String(institutionId));
  assert.equal(place.campus, null);
  assert.equal(place.institutionName, "Ritman University");
  assert.equal(place.campusName, "Learning Centre");
});

test("invalid or incomplete custom place values are rejected", () => {
  assert.throws(
    () => resolveVerificationPlace({
      institution: null,
      campusId: "",
      institutionName: "Other — Enter university name",
      campusName: "Main",
    }),
    VerificationPlaceError,
  );
  assert.throws(
    () => resolveVerificationPlace({
      institution: null,
      campusId: "",
      institutionName: "University",
      campusName: "",
    }),
    /University and campus are required/,
  );
});

test("admin review scope includes custom campus and institution applications", () => {
  const campusAdminScope = verificationAdminScope({
    institution: institutionId,
    campus: mainCampusId,
  });
  assert.equal(campusAdminScope.$or.length, 3);
  assert.equal(String(campusAdminScope.$or[0].institution), String(institutionId));
  assert.equal(String(campusAdminScope.$or[0].campus), String(mainCampusId));
  assert.equal(campusAdminScope.$or[1].campus, null);
  assert.equal(campusAdminScope.$or[2].institution, null);
});

test("pending and flagged applications appear in the matching administrator queue", () => {
  const admin = { institution: institutionId, campus: mainCampusId };
  const pendingFilter = buildVerificationListFilter("pending", admin);
  const flaggedFilter = buildVerificationListFilter("flagged", admin);
  const allFilter = buildVerificationListFilter("all", admin);

  assert.deepEqual(pendingFilter.status.$in, ["pending", "manual_review", "clarification_required"]);
  assert.equal(flaggedFilter.status, "flagged");
  assert.equal(Object.hasOwn(allFilter, "status"), false);
});

test("private verification review scope allows the assigned campus only", () => {
  const admin = { institution: institutionId, campus: mainCampusId };
  const application = {
    institution: institutionId,
    campus: mainCampusId,
    institutionName: "Ritman University",
    campusName: "Main Campus",
  };
  assert.equal(verificationMatchesAdminScope(application, admin), true);
  assert.equal(verificationMatchesAdminScope({
    ...application,
    campus: new mongoose.Types.ObjectId(),
  }, admin), false);
});
