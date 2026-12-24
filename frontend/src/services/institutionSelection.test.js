import assert from "node:assert/strict";
import test from "node:test";
import {
  OTHER_CAMPUS_LABEL,
  OTHER_INSTITUTION_LABEL,
  resolveCampusInput,
  resolveInstitutionInput,
} from "./institutionSelection.js";

const institutions = [{
  _id: "ritman-id",
  name: "Ritman University",
  campuses: [{ _id: "main-campus-id", name: "Main Campus" }],
}];

test("typed listed names resolve to directory IDs without changing their relationships", () => {
  const institution = resolveInstitutionInput(institutions, " ritman university ");
  const campus = resolveCampusInput(institutions[0], "main campus");

  assert.deepEqual(institution, {
    institution: "ritman-id",
    institutionName: "Ritman University",
  });
  assert.deepEqual(campus, {
    campus: "main-campus-id",
    campusName: "Main Campus",
  });
});

test("unlisted names stay editable and explicit Other options clear the selected IDs", () => {
  assert.deepEqual(resolveInstitutionInput(institutions, "New Nigerian University"), {
    institution: "",
    institutionName: "New Nigerian University",
  });
  assert.deepEqual(resolveCampusInput(institutions[0], "North Campus"), {
    campus: "",
    campusName: "North Campus",
  });
  assert.deepEqual(resolveInstitutionInput(institutions, OTHER_INSTITUTION_LABEL), {
    institution: "",
    institutionName: "",
  });
  assert.deepEqual(resolveCampusInput(institutions[0], OTHER_CAMPUS_LABEL), {
    campus: "",
    campusName: "",
  });
});
