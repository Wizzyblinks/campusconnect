import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import cloudinary from "../src/config/cloudinary.js";
import {
  getConversationMessages,
  sendDirectMessage,
} from "../src/controllers/messageController.js";
import Conversation from "../src/models/Conversation.js";
import DirectMessage from "../src/models/DirectMessage.js";
import MessagingDevice from "../src/models/MessagingDevice.js";
import Notification from "../src/models/Notification.js";
import User from "../src/models/User.js";
import VibeCheckInteraction from "../src/models/VibeCheckInteraction.js";
import directMessageSocketService from "../src/services/directMessageSocketService.js";

const query = (value) => ({
  select() {
    return this;
  },
  populate() {
    return this;
  },
  lean() {
    return Promise.resolve(value);
  },
  then(resolve, reject) {
    return Promise.resolve(value).then(resolve, reject);
  },
});

const setupMessagingModels = (context, conversation) => {
  const messages = new Map();
  const notifications = [];
  context.mock.method(Conversation, "findById", async () => conversation);
  context.mock.method(Conversation, "findByIdAndUpdate", async () => conversation);
  context.mock.method(DirectMessage, "findOne", () => query(null));
  context.mock.method(DirectMessage, "create", async (values) => {
    const message = {
      ...values,
      _id: new mongoose.Types.ObjectId(),
      createdAt: new Date(),
      toObject() {
        return { ...this };
      },
    };
    messages.set(message._id.toString(), message);
    return message;
  });
  context.mock.method(DirectMessage, "findById", (id) =>
    query(messages.get(id.toString())),
  );
  context.mock.method(User, "findById", () => ({
    select: async () => ({ isRestricted: false }),
  }));
  context.mock.method(VibeCheckInteraction, "exists", async () => false);
  context.mock.method(MessagingDevice, "find", () => ({
    select() {
      return this;
    },
    lean() {
      return Promise.resolve(conversation.participants.map((user) => ({
        user,
        deviceId: `device-${user}`,
      })));
    },
  }));
  context.mock.method(Notification, "findOneAndUpdate", async (_filter, update) => {
    notifications.push(update.$set || update.$setOnInsert);
    return { _id: new mongoose.Types.ObjectId() };
  });
  context.mock.method(Notification, "findById", (id) =>
    query({ _id: id, actor: { name: "Sender" } }),
  );

  const events = [];
  const io = {
    to(room) {
      return {
        to(nextRoom) {
          events.push({ room, nextRoom });
          return this;
        },
        emit(event, payload) {
          events.push({ room, event, payload });
        },
      };
    },
  };
  return { messages, notifications, events, io };
};

const makeResponse = () => ({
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

const makeSocket = (user) => {
  const handlers = new Map();
  const emitted = [];
  return {
    user,
    handlers,
    emitted,
    on(event, handler) {
      handlers.set(event, handler);
    },
    join: async () => {},
    leave: () => {},
    emit(event, payload) {
      emitted.push({ event, payload });
    },
  };
};

const encryptedPayload = (participants) => ({
  algorithm: "nacl-secretbox-x25519-xsalsa20-poly1305",
  ciphertext: "dGVzdC1jaXBoZXJ0ZXh0",
  nonce: "bm9uY2U",
  keyEnvelopes: participants.map((userId) => ({
    userId: userId.toString(),
    deviceId: `device-${userId}`,
    ephemeralPublicKey: "ZW50ZXI",
    nonce: "bm9uY2U",
    ciphertext: "ZW52ZWxvcGU",
  })),
});

test("HTTP messaging allows an unverified user to send the first message and reply", async (context) => {
  const senderId = new mongoose.Types.ObjectId();
  const receiverId = new mongoose.Types.ObjectId();
  const conversation = {
    _id: new mongoose.Types.ObjectId(),
    participants: [senderId, receiverId],
    status: "ACCEPTED",
  };
  const { messages, notifications, events, io } = setupMessagingModels(context, conversation);

  for (const [userId, recipientId, text] of [
    [senderId, receiverId, "First message"],
    [receiverId, senderId, "Immediate reply"],
  ]) {
    const res = makeResponse();
    await sendDirectMessage({
      params: { conversationId: conversation._id.toString() },
      body: {
        encryptedPayload: encryptedPayload(conversation.participants),
        clientMessageId: `message-${messages.size}`,
      },
      user: { _id: userId, name: "User" },
      app: { get: () => io },
    }, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.data.encrypted, true);
    assert.equal(res.body.data.legacyPlaintext, false);
    assert.equal(String(res.body.data.receiver), recipientId.toString());
  }

  assert.equal(messages.size, 2);
  assert.ok([...messages.values()].every((message) => message.message === ""));
  assert.ok([...messages.values()].every(
    (message) => !Object.hasOwn(message, "isRequestMessage"),
  ));
  assert.equal(notifications.length, 2);
  assert.ok(notifications.every((item) => item.targetType === "conversation"));
  assert.ok(notifications.every((item) =>
    !JSON.stringify(item).includes("First message") &&
    !JSON.stringify(item).includes("Immediate reply"),
  ));
  assert.ok(events.some((item) => item.event === "dm:new"));
});

test("HTTP messaging rejects envelopes addressed to unregistered devices", async (context) => {
  const senderId = new mongoose.Types.ObjectId();
  const receiverId = new mongoose.Types.ObjectId();
  const conversation = {
    _id: new mongoose.Types.ObjectId(),
    participants: [senderId, receiverId],
    status: "ACCEPTED",
  };
  const { messages } = setupMessagingModels(context, conversation);
  const payload = encryptedPayload(conversation.participants);
  payload.keyEnvelopes[0].userId = new mongoose.Types.ObjectId().toString();
  const res = makeResponse();

  await sendDirectMessage({
    params: { conversationId: conversation._id.toString() },
    body: { encryptedPayload: payload, clientMessageId: "unknown-device" },
    user: { _id: senderId, name: "Sender" },
    app: { get: () => null },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(messages.size, 0);
});

test("HTTP image messages use the same open-conversation authorization", async (context) => {
  const senderId = new mongoose.Types.ObjectId();
  const receiverId = new mongoose.Types.ObjectId();
  const conversation = {
    _id: new mongoose.Types.ObjectId(),
    participants: [senderId, receiverId],
    status: "ACCEPTED",
  };
  const { messages } = setupMessagingModels(context, conversation);

  const originalEnvironment = {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  };
  process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
  process.env.CLOUDINARY_API_KEY = "test-key";
  process.env.CLOUDINARY_API_SECRET = "test-secret";
  context.mock.method(cloudinary.uploader, "upload_stream", (_options, callback) => ({
    end() {
      callback(null, {
        secure_url: "https://example.test/message.jpg",
        public_id: "message-image",
        format: "jpg",
      });
    },
  }));
  context.mock.method(
    cloudinary.utils,
    "private_download_url",
    () => "https://example.test/private-message.jpg",
  );

  try {
    const res = makeResponse();
    await sendDirectMessage({
      params: { conversationId: conversation._id.toString() },
      body: {
        clientMessageId: "image-message",
        encryptedPayload: encryptedPayload(conversation.participants),
        attachmentEncryptedPayload: encryptedPayload(conversation.participants),
        attachmentMetadata: JSON.stringify({ name: "photo.jpg", type: "image/jpeg", size: 3 }),
      },
      file: { buffer: Buffer.from([1, 2, 3]), mimetype: "application/octet-stream" },
      user: { _id: senderId, name: "Unverified user" },
      app: { get: () => null },
    }, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.data.messageType, "IMAGE");
    assert.equal(res.body.data.attachmentEncrypted, true);
    assert.equal(res.body.data.attachmentMetadata, undefined);
    assert.equal(res.body.data.attachmentEncryptedPayload.keyEnvelopes.length, 2);
    assert.equal(res.body.data.attachmentCiphertextUrl, "https://example.test/private-message.jpg");
    const stored = [...messages.values()][0];
    assert.equal(stored.attachmentEncryptedPayload.ciphertext, undefined);
    assert.equal(stored.attachmentMetadata, undefined);
    assert.equal(stored.imageUrl, "");
    assert.equal(stored.attachmentCiphertextPublicId, "message-image");
  } finally {
    if (originalEnvironment.cloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
    else process.env.CLOUDINARY_CLOUD_NAME = originalEnvironment.cloudName;
    if (originalEnvironment.apiKey === undefined) delete process.env.CLOUDINARY_API_KEY;
    else process.env.CLOUDINARY_API_KEY = originalEnvironment.apiKey;
    if (originalEnvironment.apiSecret === undefined) delete process.env.CLOUDINARY_API_SECRET;
    else process.env.CLOUDINARY_API_SECRET = originalEnvironment.apiSecret;
  }
});

test("message history explicitly loads encrypted attachment fields and signs a temporary URL", async (context) => {
  const senderId = new mongoose.Types.ObjectId();
  const receiverId = new mongoose.Types.ObjectId();
  const conversation = {
    _id: new mongoose.Types.ObjectId(),
    participants: [senderId, receiverId],
    status: "ACCEPTED",
  };
  setupMessagingModels(context, conversation);
  context.mock.method(DirectMessage, "updateMany", async () => ({ modifiedCount: 0 }));
  const storedPayload = {
    algorithm: "nacl-secretbox-x25519-xsalsa20-poly1305",
    nonce: "bm9uY2U",
    keyEnvelopes: encryptedPayload(conversation.participants).keyEnvelopes,
  };
  const storedMessage = {
    _id: new mongoose.Types.ObjectId(),
    conversation: conversation._id,
    sender: senderId,
    receiver: receiverId,
    message: "",
    encrypted: true,
    keyEnvelopes: encryptedPayload(conversation.participants).keyEnvelopes,
    attachmentEncrypted: true,
    attachmentCiphertextPublicId: "private-ciphertext",
    attachmentEncryptedPayload: storedPayload,
    attachmentMetadata: { name: "must-not-be-returned.png" },
    createdAt: new Date(),
  };
  let projection = "";
  context.mock.method(DirectMessage, "find", () => ({
    select(value) {
      projection = value;
      return this;
    },
    populate() { return this; },
    sort() { return this; },
    limit() { return this; },
    lean: async () => [storedMessage],
  }));
  context.mock.method(
    cloudinary.utils,
    "private_download_url",
    (_publicId, _format, options) => {
      assert.equal(options.expires_at <= Math.floor(Date.now() / 1000) + 300, true);
      return "https://example.test/temporary-ciphertext";
    },
  );
  const res = makeResponse();

  await getConversationMessages({
    params: { conversationId: conversation._id.toString() },
    user: { _id: senderId },
    app: { get: () => null },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.match(projection, /\+keyEnvelopes/);
  assert.match(projection, /\+attachmentEncryptedPayload/);
  assert.match(projection, /\+attachmentCiphertextPublicId/);
  assert.equal(res.body.messages[0].attachmentCiphertextUrl, "https://example.test/temporary-ciphertext");
  assert.equal(res.body.messages[0].attachmentEncryptedPayload, storedPayload);
  assert.equal(res.body.messages[0].attachmentCiphertextPublicId, undefined);
  assert.equal(res.body.messages[0].attachmentMetadata, undefined);
});

test("Socket.IO allows unverified participants to send and reply without request events", async (context) => {
  const senderId = new mongoose.Types.ObjectId();
  const receiverId = new mongoose.Types.ObjectId();
  const conversation = {
    _id: new mongoose.Types.ObjectId(),
    participants: [senderId, receiverId],
    status: "ACCEPTED",
  };
  const { messages, events, io } = setupMessagingModels(context, conversation);
  const senderSocket = makeSocket({ _id: senderId, name: "Sender" });
  const receiverSocket = makeSocket({ _id: receiverId, name: "Receiver" });
  directMessageSocketService(io, senderSocket);
  directMessageSocketService(io, receiverSocket);

  for (const [socket, text] of [
    [senderSocket, "Socket first message"],
    [receiverSocket, "Socket reply"],
  ]) {
    let acknowledgement;
    await socket.handlers.get("dm:send")({
      conversationId: conversation._id.toString(),
      encryptedPayload: encryptedPayload(conversation.participants),
      clientMessageId: `socket-${messages.size}`,
    }, (value) => {
      acknowledgement = value;
    });
    assert.equal(acknowledgement.message.encrypted, true);
  }

  assert.equal(messages.size, 2);
  assert.ok(events.some((item) => item.event === "dm:new"));
  assert.ok(!events.some((item) => item.event === "dm:request"));
});
