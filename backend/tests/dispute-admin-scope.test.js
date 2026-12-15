import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import {
  getDisputeById,
  isAdminInDisputeScope,
  resolveDispute,
} from "../src/controllers/disputeController.js";
import Dispute from "../src/models/Dispute.js";
import Order from "../src/models/Order.js";
import User from "../src/models/User.js";

const createResponse = () => ({
  statusCode: 200,
  body: null,
  status(statusCode) {
    this.statusCode = statusCode;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

const campusAdmin = () => ({
  _id: new mongoose.Types.ObjectId(),
  role: "admin",
  institution: new mongoose.Types.ObjectId(),
  campus: new mongoose.Types.ObjectId(),
});

test("dispute scope requires a party in the administrator's institution and campus", async (context) => {
  const admin = campusAdmin();
  const buyer = new mongoose.Types.ObjectId();
  const seller = new mongoose.Types.ObjectId();
  let filter;
  context.mock.method(User, "exists", async (query) => {
    filter = query;
    return { _id: buyer };
  });

  assert.equal(await isAdminInDisputeScope({ buyer, seller }, admin), true);
  assert.deepEqual(filter, {
    _id: { $in: [buyer, seller] },
    institution: admin.institution,
    campus: admin.campus,
  });
  assert.equal(await isAdminInDisputeScope({ buyer, seller }, { ...admin, campus: null }), false);
});

test("out-of-campus administrators cannot read a dispute by ID", async (context) => {
  const admin = campusAdmin();
  const dispute = {
    buyer: { _id: new mongoose.Types.ObjectId() },
    seller: { _id: new mongoose.Types.ObjectId() },
  };
  const query = {
    populate() {
      return this;
    },
    then(resolve, reject) {
      return Promise.resolve(dispute).then(resolve, reject);
    },
  };
  context.mock.method(Dispute, "findById", () => query);
  context.mock.method(User, "exists", async () => null);

  const response = createResponse();
  await getDisputeById({
    params: { id: new mongoose.Types.ObjectId().toString() },
    user: admin,
  }, response);

  assert.equal(response.statusCode, 404);
});

test("out-of-campus administrators cannot resolve disputes or initiate refunds", async (context) => {
  const admin = campusAdmin();
  const dispute = {
    buyer: new mongoose.Types.ObjectId(),
    seller: new mongoose.Types.ObjectId(),
    status: "OPEN",
  };
  context.mock.method(Dispute, "findById", async () => dispute);
  context.mock.method(User, "exists", async () => null);
  const orderLookup = context.mock.method(Order, "findById");

  const response = createResponse();
  await resolveDispute({
    params: { id: new mongoose.Types.ObjectId().toString() },
    body: { resolution: "BUYER" },
    user: admin,
  }, response);

  assert.equal(response.statusCode, 404);
  assert.equal(orderLookup.mock.callCount(), 0);
});
