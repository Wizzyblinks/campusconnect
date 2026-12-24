import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import MessagingDevice from "../src/models/MessagingDevice.js";
import Conversation from "../src/models/Conversation.js";
import {
  getConversationMessagingKeys,
  getMyMessagingDevices,
  registerMessagingDevice,
  revokeMessagingDevice,
} from "../src/controllers/messagingKeyController.js";

const response = () => ({
  statusCode: 200,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

const publicKey = (character = "A") => `${character.repeat(43)}=`;

test("device registration does not silently replace a registered public key", async (context) => {
  const userId = new mongoose.Types.ObjectId();
  const existing = {
    publicKey: publicKey("B"),
    active: true,
  };
  context.mock.method(MessagingDevice, "findOne", async () => existing);
  const create = context.mock.method(MessagingDevice, "create", async () => {
    throw new Error("A changed key must not create or overwrite a device.");
  });
  const res = response();

  await registerMessagingDevice({
    user: { _id: userId },
    body: { deviceId: "stable-device-123", publicKey: publicKey() },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.keyChanged, true);
  assert.equal(create.mock.callCount(), 0);
});

test("revoked device identifiers cannot be silently reactivated", async (context) => {
  context.mock.method(MessagingDevice, "findOne", async () => ({
    publicKey: publicKey(),
    active: false,
  }));
  const res = response();

  await registerMessagingDevice({
    user: { _id: new mongoose.Types.ObjectId() },
    body: { deviceId: "revoked-device-123", publicKey: publicKey() },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /revoked/i);
});

test("device listing returns only the authenticated user's devices", async (context) => {
  const userId = new mongoose.Types.ObjectId();
  let filter;
  context.mock.method(MessagingDevice, "find", (query) => {
    filter = query;
    return {
      select() { return this; },
      sort() { return this; },
      lean: async () => [{
        deviceId: "owned-device-1",
        publicKey: publicKey(),
        active: true,
        createdAt: new Date("2025-01-01T00:00:00.000Z"),
        lastSeenAt: new Date("2025-01-02T00:00:00.000Z"),
      }],
    };
  });
  const res = response();

  await getMyMessagingDevices({ user: { _id: userId } }, res);

  assert.equal(filter.user, userId);
  assert.equal(res.body.devices.length, 1);
  assert.equal(res.body.devices[0].deviceId, "owned-device-1");
});

test("key directory denies users who are not conversation participants", async (context) => {
  const participant = new mongoose.Types.ObjectId();
  const outsider = new mongoose.Types.ObjectId();
  context.mock.method(Conversation, "findById", async () => ({
    participants: [participant],
  }));
  const deviceLookup = context.mock.method(MessagingDevice, "find", () => {
    throw new Error("An outsider must not reach the device directory.");
  });
  const res = response();

  await getConversationMessagingKeys({
    params: { conversationId: new mongoose.Types.ObjectId().toString() },
    user: { _id: outsider },
  }, res);

  assert.equal(res.statusCode, 403);
  assert.equal(deviceLookup.mock.callCount(), 0);
});

test("device revocation is scoped to the authenticated owner", async (context) => {
  const userId = new mongoose.Types.ObjectId();
  let filter;
  context.mock.method(MessagingDevice, "findOneAndUpdate", async (query) => {
    filter = query;
    return { deviceId: "owned-device-1" };
  });
  const res = response();

  await revokeMessagingDevice({
    params: { deviceId: "owned-device-1" },
    user: { _id: userId },
  }, res);

  assert.equal(filter.user, userId);
  assert.equal(filter.deviceId, "owned-device-1");
  assert.equal(res.body.message, "Messaging device revoked.");
});
