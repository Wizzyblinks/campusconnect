import assert from "node:assert/strict";
import test from "node:test";
import {
  getAvailableCampuses,
  getInstitutionRegistrationPayload,
  loadInstitutionDirectory,
  searchInstitutions,
} from "./institutionDirectory.js";

const institution = (id, name, campuses = [{ _id: `${id}-main`, name: "Main Campus" }]) => ({
  _id: id,
  name,
  nucId: id,
  campuses,
});
const completeDirectory = (expectedNucCount) => ({
  expectedNucCount,
  availableNucCount: expectedNucCount,
  complete: true,
});

test("loads all records when the API returns an unpaginated directory", async () => {
  const records = Array.from({ length: 355 }, (_, index) =>
    institution(`university-${index}`, `University ${index}`),
  );
  const loaded = await loadInstitutionDirectory(async () => ({
    institutions: records,
    directory: completeDirectory(355),
  }));

  assert.equal(loaded.length, 355);
  assert.equal(loaded.at(-1).name, "University 354");
});

test("loads every page and rejects an incomplete later page", async () => {
  const calls = [];
  const loaded = await loadInstitutionDirectory(async (url) => {
    calls.push(url);
    const page = Number(new URL(url, "https://campus-connect.test").searchParams.get("page") || 1);
    return {
      institutions: [institution(`page-${page}`, `University ${page}`)],
      ...(page === 1 ? {
        directory: {
          expectedNucCount: 3,
          availableNucCount: 1,
          complete: false,
        },
      } : {}),
      pagination: { page, totalPages: 3 },
    };
  });

  assert.deepEqual(calls, [
    "/api/institutions",
    "/api/institutions?page=2",
    "/api/institutions?page=3",
  ]);
  assert.equal(loaded.length, 3);

  await assert.rejects(
    loadInstitutionDirectory(async (url) => (
      url.endsWith("page=2")
        ? { message: "unavailable" }
        : {
          institutions: [institution("first", "University One")],
          directory: completeDirectory(2),
          pagination: { totalPages: 2 },
        }
    )),
    /invalid response/,
  );
});

test("rejects failed and malformed directory responses rather than displaying a partial list", async () => {
  await assert.rejects(
    loadInstitutionDirectory(async () => {
      throw new Error("Network unavailable");
    }),
    /Network unavailable/,
  );
  await assert.rejects(
    loadInstitutionDirectory(async () => ({
      institutions: [],
      directory: completeDirectory(0),
      pagination: { totalPages: 0 },
    })),
    /invalid pagination/,
  );
  await assert.rejects(
    loadInstitutionDirectory(async () => ({
      institutions: [{ _id: "missing-campus", name: "Incomplete", nucId: "missing-campus" }],
      directory: completeDirectory(1),
    })),
    /incomplete records/,
  );
  await assert.rejects(
    loadInstitutionDirectory(async () => ({
      institutions: [institution("partial", "Partial university")],
      directory: { expectedNucCount: 355, availableNucCount: 1, complete: false },
    })),
    /directory is incomplete/,
  );
  await assert.rejects(
    loadInstitutionDirectory(async () => ({
      institutions: [
        institution("database-id-1", "University One"),
        { ...institution("database-id-2", "University One Copy"), nucId: "database-id-1" },
      ],
      directory: completeDirectory(1),
    })),
    /duplicate NUC records/,
  );
});

test("search finds names across a large directory and campus selection stays tied to its university ID", () => {
  const records = Array.from({ length: 355 }, (_, index) =>
    institution(`university-${index}`, `University ${index}`),
  );
  records[354] = institution("ritman-id", "Ritman University", [
    { _id: "ritman-main-id", name: "Main Campus" },
    { _id: "custom-campus-id", name: "Custom Campus" },
  ]);

  assert.deepEqual(searchInstitutions(records, "ritman"), [records[354]]);
  assert.deepEqual(getAvailableCampuses(records, "ritman-id"), records[354].campuses);
  assert.deepEqual(
    getInstitutionRegistrationPayload({
      institution: "ritman-id",
      campus: "ritman-main-id",
    }),
    { institution: "ritman-id", campus: "ritman-main-id" },
  );
});
