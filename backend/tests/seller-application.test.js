import assert from "node:assert/strict";
import test, { mock } from "node:test";
import mongoose from "mongoose";
import SellerApplication from "../src/models/SellerApplication.js";
import {
  reviewSellerApplication,
  submitSellerApplication,
} from "../src/controllers/sellerApplicationController.js";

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

const userId = () => new mongoose.Types.ObjectId();
const validApplicationBody = {
  businessName: "Campus Books",
  applicantName: "Student Applicant",
  applicantPhone: "08012345678",
  contactEmail: "student@example.com",
  contactInfo: "Campus pickup",
  additionalInfo: "Books are sourced from verified distributors.",
  categories: ["books"],
  description: "Selling course books and supplies to students.",
};

const submitNewApplication = async (context, user) => {
  context.mock.method(SellerApplication, "findOne", async () => null);
  context.mock.method(SellerApplication.prototype, "save", async function save() {
    return this;
  });
  const res = responseStub();
  await submitSellerApplication({ user, body: validApplicationBody }, res);
  return res;
};

test("unverified registered users can submit seller applications", async (context) => {
  const res = await submitNewApplication(context, {
    _id: userId(),
    institution: userId(),
    campus: userId(),
    role: "student",
    isVerifiedStudent: false,
  });

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.application.status, "PENDING");
});

test("verified registered users can submit seller applications", async (context) => {
  const res = await submitNewApplication(context, {
    _id: userId(),
    institution: userId(),
    campus: userId(),
    role: "student",
    isVerifiedStudent: true,
  });

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.application.status, "PENDING");
});

test("authenticated non-student accounts can submit seller applications", async (context) => {
  const res = await submitNewApplication(context, {
    _id: userId(),
    institution: userId(),
    campus: userId(),
    role: "admin",
    isVerifiedStudent: false,
  });

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.application.status, "PENDING");
});

test("duplicate pending seller applications are rejected", async (context) => {
  const existing = { status: "PENDING" };
  const findOne = mock.method(SellerApplication, "findOne", async () => existing);
  context.after(() => findOne.mock.restore());
  const res = responseStub();

  await submitSellerApplication(
    {
      user: {
        _id: userId(),
        institution: userId(),
        campus: userId(),
        isVerifiedStudent: true,
      },
      body: validApplicationBody,
    },
    res,
  );

  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /already awaiting review/i);
});

test("suspended sellers cannot resubmit an application", async (context) => {
  const findOne = context.mock.method(
    SellerApplication,
    "findOne",
    async () => ({ status: "SUSPENDED" }),
  );
  const save = context.mock.method(SellerApplication.prototype, "save");
  const res = responseStub();

  await submitSellerApplication(
    {
      user: {
        _id: userId(),
        institution: userId(),
        campus: userId(),
        isVerifiedStudent: false,
      },
      body: validApplicationBody,
    },
    res,
  );

  assert.equal(res.statusCode, 403);
  assert.match(res.body.message, /suspended/i);
  assert.equal(save.mock.callCount(), 0);
  assert.equal(findOne.mock.callCount(), 1);
});

test("rejected applicants can resubmit and retain review history", async (context) => {
  const existing = {
    _id: userId(),
    status: "REJECTED",
    history: [
      { status: "PENDING" },
      { status: "REJECTED", reviewNote: "Please add contact details." },
    ],
  };
  const findOne = mock.method(SellerApplication, "findOne", async () => existing);
  const findOneAndUpdate = mock.method(
    SellerApplication,
    "findOneAndUpdate",
    async (_filter, update) => ({ status: update.$set.status, history: update.$set.history }),
  );
  context.after(() => {
    findOne.mock.restore();
    findOneAndUpdate.mock.restore();
  });
  const res = responseStub();

  await submitSellerApplication(
    {
      user: {
        _id: userId(),
        institution: userId(),
        campus: userId(),
        isVerifiedStudent: true,
      },
      body: validApplicationBody,
    },
    res,
  );

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.application.status, "PENDING");
  assert.equal(findOneAndUpdate.mock.calls[0].arguments[1].$set.history.length, 3);
});

test("administrators can approve an unverified, unrestricted seller", async (context) => {
  const adminId = userId();
  const sellerId = userId();
  const institution = userId();
  const campus = userId();
  const application = {
    _id: userId(),
    seller: { _id: sellerId, isVerifiedStudent: false, isRestricted: false },
    institution,
    campus,
    businessName: "Campus Books",
    applicantName: "Seller Applicant",
    applicantPhone: "08012345678",
    contactEmail: "seller@example.com",
    contactInfo: "",
    additionalInfo: "",
    categories: ["books"],
    description: "Selling course books and supplies to students.",
    status: "PENDING",
    history: [],
    lastSubmittedAt: new Date(),
    createdAt: new Date(),
  };
  const findOne = context.mock.method(SellerApplication, "findOne", () => ({
    populate: async () => application,
  }));
  const approvedApplication = { ...application, status: "APPROVED" };
  const findOneAndUpdate = context.mock.method(
    SellerApplication,
    "findOneAndUpdate",
    () => ({ populate: async () => approvedApplication }),
  );
  const res = responseStub();

  await reviewSellerApplication(
    {
      params: { id: String(application._id) },
      user: { _id: adminId, institution, campus, role: "admin" },
      body: { status: "APPROVED" },
    },
    res,
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.application.status, "APPROVED");
  assert.equal(findOne.mock.callCount(), 1);
  assert.equal(findOneAndUpdate.mock.calls[0].arguments[1].$set.status, "APPROVED");
});

test("restricted seller accounts cannot be approved", async (context) => {
  const institution = userId();
  const campus = userId();
  const application = {
    _id: userId(),
    seller: { _id: userId(), isVerifiedStudent: false, isRestricted: true },
    institution,
    campus,
    status: "PENDING",
    history: [],
  };
  context.mock.method(SellerApplication, "findOne", () => ({
    populate: async () => application,
  }));
  const updateApplication = context.mock.method(SellerApplication, "findOneAndUpdate");
  const res = responseStub();

  await reviewSellerApplication(
    {
      params: { id: String(application._id) },
      user: { _id: userId(), institution, campus, role: "admin" },
      body: { status: "APPROVED" },
    },
    res,
  );

  assert.equal(res.statusCode, 403);
  assert.match(res.body.message, /existing, unrestricted account/i);
  assert.equal(updateApplication.mock.callCount(), 0);
});

test("applications without an existing seller account cannot be approved", async (context) => {
  const institution = userId();
  const campus = userId();
  const application = {
    _id: userId(),
    seller: null,
    institution,
    campus,
    status: "PENDING",
    history: [],
  };
  context.mock.method(SellerApplication, "findOne", () => ({
    populate: async () => application,
  }));
  const updateApplication = context.mock.method(SellerApplication, "findOneAndUpdate");
  const res = responseStub();

  await reviewSellerApplication(
    {
      params: { id: String(application._id) },
      user: { _id: userId(), institution, campus, role: "admin" },
      body: { status: "APPROVED" },
    },
    res,
  );

  assert.equal(res.statusCode, 403);
  assert.equal(updateApplication.mock.callCount(), 0);
});

test("non-reviewable seller applications cannot be approved", async (context) => {
  const institution = userId();
  const campus = userId();
  const application = {
    _id: userId(),
    seller: { _id: userId(), isRestricted: false, isVerifiedStudent: false },
    institution,
    campus,
    status: "REJECTED",
    history: [],
  };
  context.mock.method(SellerApplication, "findOne", () => ({
    populate: async () => application,
  }));
  const updateApplication = context.mock.method(SellerApplication, "findOneAndUpdate");
  const res = responseStub();

  await reviewSellerApplication(
    {
      params: { id: String(application._id) },
      user: { _id: userId(), institution, campus, role: "admin" },
      body: { status: "APPROVED" },
    },
    res,
  );

  assert.equal(res.statusCode, 409);
  assert.equal(updateApplication.mock.callCount(), 0);
});

test("administrators cannot approve their own seller applications", async (context) => {
  const adminId = userId();
  const application = {
    _id: userId(),
    seller: { _id: adminId },
    status: "PENDING",
    history: [],
  };
  const findOne = mock.method(SellerApplication, "findOne", () => ({
    populate: async () => application,
  }));
  context.after(() => findOne.mock.restore());
  const res = responseStub();

  await reviewSellerApplication(
    {
      params: { id: String(application._id) },
      user: { _id: adminId, institution: userId(), campus: userId() },
      body: { status: "APPROVED" },
    },
    res,
  );

  assert.equal(res.statusCode, 403);
  assert.match(res.body.message, /own seller applications/i);
});

test("seller application reviews require reasons for rejection", async () => {
  const res = responseStub();
  await reviewSellerApplication(
    {
      params: { id: String(userId()) },
      user: { _id: userId(), institution: userId(), campus: userId() },
      body: { status: "REJECTED", reviewNote: "" },
    },
    res,
  );
  assert.equal(res.statusCode, 400);
});
