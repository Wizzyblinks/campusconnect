import assert from "node:assert/strict";
import test from "node:test";
import nucDirectory from "../../../backend/src/data/nucUniversities.json" with { type: "json" };
import {
  buildRegistrationInstitutionDirectory,
  getAvailableCampuses,
  getInstitutionRegistrationPayload,
  loadInstitutionDirectory,
  searchInstitutions,
} from "./institutionDirectory.js";

test("API failure falls back to all bundled universities and Main Campuses", async () => {
  let requestCount = 0;
  let requestOptions;
  const result = await loadInstitutionDirectory(async (_url, options) => {
    requestCount += 1;
    requestOptions = options;
    throw new Error("Directory offline");
  });

  assert.equal(requestCount, 1);
  assert.deepEqual(requestOptions, { method: "GET", timeoutMs: 5_000 });
  assert.equal(result.usedFallback, true);
  assert.equal(result.institutions.length, 355);
  assert.ok(result.institutions.every((institution) => (
    institution.campuses.some((campus) => campus.name === "Main Campus")
  )));
  assert.deepEqual(
    result.institutions.reduce((counts, institution) => {
      counts[institution.type] += 1;
      return counts;
    }, { federal: 0, state: 0, private: 0 }),
    { federal: 79, state: 69, private: 207 },
  );
});

test("API records keep their saved IDs and custom campuses while missing schools use fallbacks", async () => {
  const ritman = nucDirectory.universities.find((university) => university.nucId === "198");
  const existing = {
    _id: "ritman-database-id",
    name: "Ritman University",
    nucId: "",
    campuses: [{ _id: "ritman-campus-id", name: "Main Campus", active: true }],
  };
  const result = await loadInstitutionDirectory(async () => ({
    institutions: [existing],
  }));
  const selected = result.institutions.find((institution) => institution.nucId === ritman.nucId);
  const unseeded = result.institutions.find((institution) => institution.nucId === "103");

  assert.equal(result.usedFallback, false);
  assert.equal(result.institutions.length, 355);
  assert.equal(selected._id, existing._id);
  assert.equal(selected.campuses[0]._id, "ritman-campus-id");
  assert.equal(unseeded._id, "nuc:103");
  assert.equal(unseeded.campuses[0]._id, "nuc-campus:103:main");
});

test("search, selection and registration payload retain the selected school's database IDs", () => {
  const institutions = buildRegistrationInstitutionDirectory([
    {
      _id: "ritman-database-id",
      name: "Ritman University",
      campuses: [
        { _id: "ritman-main-id", name: "Main Campus", active: true },
        { _id: "custom-campus-id", name: "Custom Campus", active: true },
      ],
    },
  ]);
  const match = searchInstitutions(institutions, "ritman");
  assert.equal(match.length, 1);
  const campuses = getAvailableCampuses(institutions, match[0]._id);
  assert.deepEqual(
    getInstitutionRegistrationPayload({
      institution: match[0]._id,
      campus: campuses[0]._id,
    }),
    { institution: "ritman-database-id", campus: "ritman-main-id" },
  );
});
