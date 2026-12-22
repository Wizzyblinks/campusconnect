import assert from "node:assert/strict";
import test from "node:test";
import SellerApplication from "../src/models/SellerApplication.js";
import { createRequireSeller } from "../src/middleware/requireSeller.js";
import { submitSellerApplication } from "../src/controllers/sellerApplicationController.js";

const responseStub = () => ({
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

test("seller-only middleware rejects pending, rejected, and suspended applicants", async () => {
  for (const status of ["PENDING", "REJECTED", "SUSPENDED"]) {
    const middleware = createRequireSeller(async () => ({
      eligible: false,
      application: { status },
    }));
    const req = { user: { _id: "buyer-id" } };
    const res = responseStub();
    let continued = false;

    await middleware(req, res, () => { continued = true; });

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, "SELLER_APPROVAL_REQUIRED");
    assert.equal(res.body.applicationStatus, status);
    assert.equal(continued, false);
  }
});

test("seller-only middleware permits database-qualified approved and legacy sellers", async () => {
  for (const eligibility of [
    { eligible: true, legacySeller: false, application: { status: "APPROVED" } },
    { eligible: true, legacySeller: true, application: null },
  ]) {
    const middleware = createRequireSeller(async () => eligibility);
    const req = { user: { _id: "seller-id" } };
    const res = responseStub();
    let continued = false;

    await middleware(req, res, () => { continued = true; });

    assert.equal(continued, true);
    assert.equal(req.sellerEligibility, eligibility);
    assert.equal(res.statusCode, 200);
  }
});

test("unverified students can submit seller applications for review", async (context) => {
  context.mock.method(SellerApplication, "findOne", async () => null);
  context.mock.method(SellerApplication.prototype, "save", async function save() {
    return this;
  });
  const res = responseStub();
  await submitSellerApplication(
    {
      user: {
        _id: "unverified-student",
        institution: "institution-id",
        campus: "campus-id",
        isVerifiedStudent: false,
      },
      body: {
        businessName: "Campus Books",
        applicantName: "Student Applicant",
        applicantPhone: "08012345678",
        contactEmail: "student@example.com",
        contactInfo: "",
        additionalInfo: "",
        categories: ["books"],
        description: "Selling course books and supplies to students.",
      },
    },
    res,
  );
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.application.status, "PENDING");
  assert.equal(res.body.application.history[0].status, "PENDING");
});

test("seller applications reject protected fields and incomplete contact details", async () => {
  const protectedFieldResponse = responseStub();
  await submitSellerApplication(
    {
      user: { _id: "verified-student", isVerifiedStudent: true },
      body: {
        businessName: "Campus Books",
        applicantName: "Student Applicant",
        applicantPhone: "08012345678",
        contactEmail: "student@example.com",
        categories: ["books"],
        description: "Selling course books and supplies to students.",
        status: "APPROVED",
      },
    },
    protectedFieldResponse,
  );
  assert.equal(protectedFieldResponse.statusCode, 400);

  const invalidContactResponse = responseStub();
  await submitSellerApplication(
    {
      user: { _id: "verified-student", isVerifiedStudent: true },
      body: {
        businessName: "Campus Books",
        applicantName: "Student Applicant",
        applicantPhone: "abc",
        contactEmail: "student@example.com",
        categories: ["books"],
        description: "Selling course books and supplies to students.",
      },
    },
    invalidContactResponse,
  );
  assert.equal(invalidContactResponse.statusCode, 400);
});
