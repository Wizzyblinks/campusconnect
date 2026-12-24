import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import Conversation from "../src/models/Conversation.js";
import DirectMessage from "../src/models/DirectMessage.js";
import MessagingDevice from "../src/models/MessagingDevice.js";
import { persistDirectMessage } from "../src/services/directMessageService.js";

const query = (value) => ({
  populate() { return this; },
  select() { return this; },
  then(resolve, reject) {
    return Promise.resolve(value).then(resolve, reject);
  },
});

test("retries with the same client message ID return the original persisted message", async (context) => {
  const senderId = new mongoose.Types.ObjectId();
  const receiverId = new mongoose.Types.ObjectId();
  const conversation = {
    _id: new mongoose.Types.ObjectId(),
    participants: [senderId, receiverId],
  };
  const existing = {
    _id: new mongoose.Types.ObjectId(),
    createdAt: new Date(),
  };
  context.mock.method(MessagingDevice, "find", () => ({
    select() { return this; },
    lean: async () => conversation.participants.map((user) => ({
      user,
      deviceId: `device-${user}`,
    })),
  }));
  context.mock.method(DirectMessage, "findOne", async () => existing);
  const create = context.mock.method(DirectMessage, "create", async () => {
    throw new Error("An idempotent retry must not create another record.");
  });
  context.mock.method(DirectMessage, "findById", () => query(existing));
  context.mock.method(Conversation, "findByIdAndUpdate", async () => conversation);

  const encryptedPayload = {
    algorithm: "nacl-secretbox-x25519-xsalsa20-poly1305",
    ciphertext: "Y2lwaGVydGV4dA==",
    nonce: "bm9uY2U=",
    keyEnvelopes: conversation.participants.map((userId) => ({
      userId: userId.toString(),
      deviceId: `device-${userId}`,
      ephemeralPublicKey: "ZW50ZXI=",
      nonce: "bm9uY2U=",
      ciphertext: "ZW52ZWxvcGU=",
    })),
  };

  const result = await persistDirectMessage({
    conversation,
    senderId,
    receiverId,
    clientMessageId: "stable-retry-id",
    encryptedPayload,
  });

  assert.equal(result._id, existing._id);
  assert.equal(create.mock.callCount(), 0);
});
