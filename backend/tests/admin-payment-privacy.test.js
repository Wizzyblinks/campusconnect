import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import { getAdminPayments } from "../src/controllers/adminController.js";
import Order from "../src/models/Order.js";
import Payment from "../src/models/Payment.js";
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

test("admin payment queries omit buyer email and checkout credentials", async (context) => {
  const admin = {
    institution: new mongoose.Types.ObjectId(),
    campus: new mongoose.Types.ObjectId(),
    role: "admin",
  };
  let paymentFields = "";
  const buyerSelections = [];
  const query = {
    select(fields) {
      paymentFields = fields;
      return this;
    },
    populate(path, fields) {
      if (path === "buyer") buyerSelections.push(fields);
      return this;
    },
    sort() {
      return this;
    },
    limit() {
      return this;
    },
    lean: async () => [],
  };

  context.mock.method(User, "distinct", async () => []);
  context.mock.method(Order, "distinct", async () => []);
  context.mock.method(Payment, "find", () => query);
  context.mock.method(Payment, "countDocuments", async () => 0);

  const response = createResponse();
  await getAdminPayments({ user: admin }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(buyerSelections, ["name"]);
  for (const sensitiveField of ["email", "authorizationUrl", "accessCode", "verificationDetails"]) {
    assert.equal(paymentFields.split(/\s+/).includes(sensitiveField), false);
  }
  assert.ok(paymentFields.includes("refundProviderId"));
});
