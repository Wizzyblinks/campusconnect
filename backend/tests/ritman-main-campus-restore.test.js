import assert from "node:assert/strict";
import test from "node:test";
import { planRitmanMainCampusRestore } from "../src/services/ritmanMainCampusRestore.js";

test("Ritman restoration plan changes the existing Green campus record in place", () => {
  const plan = planRitmanMainCampusRestore({
    _id: "ritman-id",
    name: "Ritman University",
    campuses: [{ _id: "existing-campus-id", name: "Green Campus" }],
  });

  assert.deepEqual(plan, {
    changed: true,
    institutionId: "ritman-id",
    campusId: "existing-campus-id",
    previousName: "Green Campus",
    campusName: "Main Campus",
  });
});

test("Ritman campus restoration is idempotent when Main Campus is already present", () => {
  assert.deepEqual(
    planRitmanMainCampusRestore({
      _id: "ritman-id",
      name: "Ritman University",
      campuses: [{ _id: "existing-campus-id", name: "Main Campus" }],
    }),
    { changed: false, institutionId: "ritman-id" },
  );
});

test("Ritman restoration rejects unrelated institutions and ambiguous campus records", () => {
  assert.throws(
    () => planRitmanMainCampusRestore({
      _id: "other-id",
      name: "Another University",
      campuses: [{ _id: "campus-id", name: "Main Campus" }],
    }),
  );
  assert.throws(
    () => planRitmanMainCampusRestore({
      _id: "ritman-id",
      name: "Ritman University",
      campuses: [
        { _id: "main-id", name: "Main Campus" },
        { _id: "green-id", name: "Green Campus" },
      ],
    }),
  );
  assert.throws(
    () => planRitmanMainCampusRestore({
      _id: "ritman-id",
      name: "Ritman University",
      campuses: [
        { _id: "green-1", name: "Green Campus" },
        { _id: "green-2", name: "Green Campus" },
      ],
    }),
  );
  assert.throws(
    () => planRitmanMainCampusRestore({
      _id: "ritman-id",
      name: "Ritman University",
      campuses: [],
    }),
  );
});
