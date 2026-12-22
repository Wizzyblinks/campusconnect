import assert from "node:assert/strict";
import test from "node:test";
import {
  formatTermsAcceptanceDate,
  formatTermsLastUpdated,
  getTermsAcceptance,
} from "./termsDates.js";

test("Last Updated formats the document date without local timezone drift", () => {
  assert.equal(formatTermsLastUpdated("2026-12-22"), "22 December 2026");
  assert.equal(formatTermsLastUpdated("not-a-date"), "");
});

test("effective dates come only from the user's acceptance of the current version", () => {
  const firstUserAcceptances = [
    { version: "0.9.0", acceptedAt: "2025-01-10T12:00:00.000Z" },
    { version: "1.0.0", acceptedAt: "2026-01-12T10:15:00.000Z" },
  ];
  const secondUserAcceptances = [
    { version: "1.0.0", acceptedAt: "2026-03-14T19:45:00.000Z" },
  ];

  assert.equal(
    getTermsAcceptance(firstUserAcceptances, "1.0.0").acceptedAt,
    "2026-01-12T10:15:00.000Z",
  );
  assert.equal(
    getTermsAcceptance(secondUserAcceptances, "1.0.0").acceptedAt,
    "2026-03-14T19:45:00.000Z",
  );
  assert.equal(getTermsAcceptance(firstUserAcceptances, "2.0.0"), null);
  assert.equal(getTermsAcceptance([{ version: "1.0.0", acceptedAt: null }], "1.0.0"), null);
});

test("acceptance date formatting accounts for the viewing timezone and includes time", () => {
  const acceptedAt = "2026-01-01T00:30:00.000Z";
  const lagos = formatTermsAcceptanceDate(acceptedAt, "Africa/Lagos");
  const losAngeles = formatTermsAcceptanceDate(acceptedAt, "America/Los_Angeles");

  assert.match(lagos, /1 January 2026/);
  assert.match(lagos, /01:30/);
  assert.match(losAngeles, /31 December 2025/);
  assert.notEqual(lagos, losAngeles);
  assert.equal(formatTermsAcceptanceDate(null), "");
});
