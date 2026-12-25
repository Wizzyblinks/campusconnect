import assert from "node:assert/strict";
import test from "node:test";
import {
  InstitutionSelectionError,
  resolveRegistrationInstitutionSelection,
} from "../src/services/registrationInstitution.js";

const universityId = "nuc:198";
const mainCampusId = "nuc-campus:198:main";

test("fallback university registration creates one Main Campus and returns persisted IDs", async () => {
  let created;
  const resolved = await resolveRegistrationInstitutionSelection({
    institutionId: universityId,
    campusId: mainCampusId,
    findInstitutionById: async () => null,
    findNucCandidates: async () => [],
    createNucInstitution: async (university) => {
      created = {
        _id: "ritman-database-id",
        active: true,
        campuses: [{ _id: "ritman-main-database-id", name: "Main Campus", active: true }],
        university,
      };
      return created;
    },
    saveInstitution: async () => assert.fail("A newly upserted campus must not be written twice."),
  });

  assert.ok(created.university.name.startsWith("Ritman University"));
  assert.deepEqual(resolved, {
    institution: "ritman-database-id",
    campus: "ritman-main-database-id",
  });
});

test("fallback registration adds Main Campus without replacing existing IDs or custom campuses", async () => {
  const existing = {
    _id: "existing-university-id",
    active: true,
    campuses: [
      { _id: "custom-campus-id", name: "Custom Campus", active: true },
      { _id: "main-campus-id", name: "Main Campus", active: false },
    ],
  };
  let saves = 0;
  const resolved = await resolveRegistrationInstitutionSelection({
    institutionId: universityId,
    campusId: mainCampusId,
    findInstitutionById: async () => null,
    findNucCandidates: async () => [existing],
    createNucInstitution: async () => assert.fail("Existing institution must be reused."),
    saveInstitution: async () => { saves += 1; },
  });

  assert.equal(saves, 1);
  assert.equal(existing.campuses.length, 2);
  assert.equal(existing.campuses[0]._id, "custom-campus-id");
  assert.equal(existing.campuses[1]._id, "main-campus-id");
  assert.equal(existing.campuses[1].active, true);
  assert.deepEqual(resolved, {
    institution: "existing-university-id",
    campus: "main-campus-id",
  });
});

test("registration rejects ambiguous NUC matches and campuses from another university", async () => {
  const base = {
    institutionId: universityId,
    campusId: mainCampusId,
    findInstitutionById: async () => null,
    findNucCandidates: async () => [{ _id: "one" }, { _id: "two" }],
    createNucInstitution: async () => assert.fail("Ambiguous records must not be merged."),
    saveInstitution: async () => {},
  };
  await assert.rejects(
    resolveRegistrationInstitutionSelection(base),
    (error) => error instanceof InstitutionSelectionError && error.status === 409,
  );
  await assert.rejects(
    resolveRegistrationInstitutionSelection({
      ...base,
      findNucCandidates: async () => [],
      campusId: "nuc-campus:103:main",
    }),
    InstitutionSelectionError,
  );
});

test("registration does not link a NUC selection to conflicting institution metadata", async () => {
  await assert.rejects(
    resolveRegistrationInstitutionSelection({
      institutionId: universityId,
      campusId: mainCampusId,
      findInstitutionById: async () => null,
      findNucCandidates: async () => [{
        _id: "conflicting-institution",
        active: true,
        state: "Lagos",
        type: "state",
        campuses: [],
      }],
      createNucInstitution: async () => assert.fail("Conflicting records must not be overwritten."),
      saveInstitution: async () => assert.fail("Conflicting records must not be modified."),
    }),
    (error) => error instanceof InstitutionSelectionError && error.status === 409,
  );
});

test("registered institutions retain custom campuses and validate selected campus IDs", async () => {
  const institution = {
    _id: "custom-institution-id",
    active: true,
    campuses: [
      { _id: "main-id", name: "Main Campus", active: true },
      { _id: "custom-campus-id", name: "Custom Campus", active: true },
    ],
  };
  const resolved = await resolveRegistrationInstitutionSelection({
    institutionId: institution._id,
    campusId: "custom-campus-id",
    findInstitutionById: async () => institution,
    findNucCandidates: async () => [],
    createNucInstitution: async () => null,
    saveInstitution: async () => {},
  });

  assert.deepEqual(resolved, {
    institution: institution._id,
    campus: "custom-campus-id",
  });
});
