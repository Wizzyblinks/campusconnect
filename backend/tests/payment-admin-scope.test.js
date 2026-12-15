import assert from "node:assert/strict";
import test from "node:test";
import { isPaymentPartyInAdminScope } from "../src/controllers/paymentController.js";

test("refund verification is denied outside the administrator campus", () => {
  const admin = { institution: "institution-a", campus: "campus-a" };
  assert.equal(isPaymentPartyInAdminScope({
    buyer: { institution: "institution-a", campus: "campus-a" },
    seller: { institution: "institution-a", campus: "campus-b" },
  }, admin), true);
  assert.equal(isPaymentPartyInAdminScope({
    buyer: { institution: "institution-b", campus: "campus-b" },
    seller: { institution: "institution-b", campus: "campus-c" },
  }, admin), false);
});
