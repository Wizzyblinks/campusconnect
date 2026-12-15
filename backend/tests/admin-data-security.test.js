import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import cloudinary from "../src/config/cloudinary.js";
import {
  getAdminPayments,
} from "../src/controllers/adminController.js";
import {
  completeManualPayout,
} from "../src/controllers/payoutController.js";
import {
  createStudyResourceAccessUrl,
  getStudyReports,
  reviewStudyReport,
  setStudyResourceVisibility,
} from "../src/controllers/studyController.js";
import Order from "../src/models/Order.js";
import Payment from "../src/models/Payment.js";
import Payout from "../src/models/Payout.js";
import StudyReport from "../src/models/StudyReport.js";
import StudyResource from "../src/models/StudyResource.js";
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

const replaceMethod = (context, object, name, implementation) => {
  const original = object[name];
  object[name] = implementation;
  context.after(() => {
    object[name] = original;
  });
};

const adminScope = () => ({
  _id: new mongoose.Types.ObjectId(),
  institution: new mongoose.Types.ObjectId(),
  campus: new mongoose.Types.ObjectId(),
  role: "admin",
});

test("manual payout completion rejects a seller outside the administrator campus", async (context) => {
  const admin = adminScope();
  const payout = {
    _id: new mongoose.Types.ObjectId(),
    seller: new mongoose.Types.ObjectId(),
    order: new mongoose.Types.ObjectId(),
  };
  let orderRead = false;
  let payoutChanged = false;

  replaceMethod(context, Payout, "findOne", async () => payout);
  replaceMethod(context, User, "exists", async (filter) => {
    assert.deepEqual(filter, {
      _id: payout.seller,
      institution: admin.institution,
      campus: admin.campus,
    });
    return null;
  });
  replaceMethod(context, Order, "findOne", async () => {
    orderRead = true;
    return null;
  });
  replaceMethod(context, Payout, "findOneAndUpdate", async () => {
    payoutChanged = true;
    return null;
  });

  const response = createResponse();
  await completeManualPayout({
    params: { id: String(payout._id) },
    body: { externalTransferReference: "bank-transfer-123" },
    user: admin,
  }, response);

  assert.equal(response.statusCode, 404);
  assert.equal(orderRead, false);
  assert.equal(payoutChanged, false);
});

test("manual payout updates retain seller scope after authorization", async (context) => {
  const admin = adminScope();
  const payout = {
    _id: new mongoose.Types.ObjectId(),
    seller: new mongoose.Types.ObjectId(),
    order: new mongoose.Types.ObjectId(),
  };
  const order = { _id: payout.order };
  let payoutFilter;
  let orderFilter;

  replaceMethod(context, Payout, "findOne", async () => payout);
  replaceMethod(context, User, "exists", async () => ({ _id: payout.seller }));
  replaceMethod(context, Order, "findOne", async () => order);
  replaceMethod(context, Payout, "findOneAndUpdate", async (filter, update) => {
    payoutFilter = filter;
    return { ...payout, ...update.$set };
  });
  replaceMethod(context, Order, "findOneAndUpdate", async (filter) => {
    orderFilter = filter;
    return { ...order, sellerPayoutStatus: "RELEASED" };
  });

  const response = createResponse();
  await completeManualPayout({
    params: { id: String(payout._id) },
    body: { externalTransferReference: "bank-transfer-123" },
    user: admin,
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(payoutFilter.seller, payout.seller);
  assert.equal(orderFilter.seller, payout.seller);
});

test("admin payment queries explicitly omit buyer email and checkout credentials", async (context) => {
  const admin = adminScope();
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

  replaceMethod(context, User, "distinct", async () => []);
  replaceMethod(context, Order, "distinct", async () => []);
  replaceMethod(context, Payment, "find", () => query);
  replaceMethod(context, Payment, "countDocuments", async () => 0);

  const response = createResponse();
  await getAdminPayments({ user: admin }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(buyerSelections, ["name"]);
  for (const sensitiveField of ["email", "authorizationUrl", "accessCode", "verificationDetails"]) {
    assert.equal(paymentFields.split(/\s+/).includes(sensitiveField), false);
  }
  assert.ok(paymentFields.includes("refundProviderId"));
});

test("study report listing and moderation are limited to campus resources", async (context) => {
  const admin = adminScope();
  const campusResourceId = new mongoose.Types.ObjectId();
  let reportFilter;
  let reportPopulate = [];

  replaceMethod(context, StudyResource, "distinct", async (field, filter) => {
    assert.equal(field, "_id");
    assert.deepEqual(filter, { institution: admin.institution, campus: admin.campus });
    return [campusResourceId];
  });
  const query = {
    sort() {
      return this;
    },
    limit() {
      return this;
    },
    populate(path, fields) {
      reportPopulate.push([path, fields]);
      return this;
    },
    then(resolve, reject) {
      return Promise.resolve([]).then(resolve, reject);
    },
  };
  replaceMethod(context, StudyReport, "find", (filter) => {
    reportFilter = filter;
    return query;
  });

  const response = createResponse();
  await getStudyReports({ user: admin, query: {} }, response);

  assert.deepEqual(reportFilter, {
    status: "pending",
    resource: { $in: [campusResourceId] },
  });
  assert.deepEqual(reportPopulate, [
    ["resource", "title fileName uploader"],
    ["reporter", "name username"],
  ]);
  assert.equal(response.statusCode, 200);
});

test("study report updates and resource visibility changes include campus scope", async (context) => {
  const admin = adminScope();
  const campusResourceId = new mongoose.Types.ObjectId();
  let reportFilter;
  let resourceFilter;

  replaceMethod(context, StudyResource, "distinct", async () => [campusResourceId]);
  replaceMethod(context, StudyReport, "findOneAndUpdate", (filter) => {
    reportFilter = filter;
    return {
      populate: async () => ({ _id: new mongoose.Types.ObjectId() }),
    };
  });
  replaceMethod(context, StudyResource, "findOneAndUpdate", async (filter) => {
    resourceFilter = filter;
    return {
      _id: campusResourceId,
      uploader: admin._id,
      bookmarkedBy: [],
      helpfulBy: [],
    };
  });

  const reportResponse = createResponse();
  const reportId = new mongoose.Types.ObjectId();
  await reviewStudyReport({
    params: { reportId: String(reportId) },
    body: { status: "reviewed" },
    user: admin,
  }, reportResponse);
  assert.deepEqual(reportFilter, {
    _id: String(reportId),
    resource: { $in: [campusResourceId] },
  });

  const visibilityResponse = createResponse();
  await setStudyResourceVisibility({
    params: { id: String(campusResourceId) },
    body: { isHidden: true },
    user: admin,
  }, visibilityResponse);
  assert.deepEqual(resourceFilter, {
    _id: String(campusResourceId),
    institution: admin.institution,
    campus: admin.campus,
  });
});

test("study document access URLs are signed, authenticated, and short-lived", (context) => {
  const original = cloudinary.utils.private_download_url;
  let request;
  cloudinary.utils.private_download_url = (publicId, format, options) => {
    request = { publicId, format, options };
    return "https://cloudinary.test/private-download";
  };
  context.after(() => {
    cloudinary.utils.private_download_url = original;
  });

  const before = Math.floor(Date.now() / 1000);
  const previewUrl = createStudyResourceAccessUrl({
    filePublicId: "campus-connect/study-centre/resources/lesson.pdf",
    fileName: "lesson.pdf",
  });
  assert.equal(previewUrl, "https://cloudinary.test/private-download");
  assert.equal(request.publicId, "campus-connect/study-centre/resources/lesson.pdf");
  assert.equal(request.format, "pdf");
  assert.deepEqual(request.options, {
    resource_type: "raw",
    type: "authenticated",
    expires_at: request.options.expires_at,
    attachment: false,
  });
  assert.ok(request.options.expires_at >= before + 300);
  assert.ok(request.options.expires_at <= before + 301);

  createStudyResourceAccessUrl({
    filePublicId: "campus-connect/study-centre/resources/lesson.txt",
    fileName: "lesson.txt",
  }, true);
  assert.equal(request.format, "txt");
  assert.equal(request.options.attachment, true);

  assert.throws(
    () => createStudyResourceAccessUrl({ filePublicId: "", fileName: "lesson.pdf" }),
    { statusCode: 503 },
  );
});
