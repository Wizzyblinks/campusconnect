import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import cloudinary from "../src/config/cloudinary.js";
import { sendDirectMessage } from "../src/controllers/messageController.js";
import Conversation from "../src/models/Conversation.js";
import DirectMessage from "../src/models/DirectMessage.js";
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
  context.mock.method(Notification, "findOneAndUpdate", async (_filter, update) => {
    notifications.push(update.$setOnInsert);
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
      body: { message: text, clientMessageId: `message-${messages.size}` },
      user: { _id: userId, name: "User" },
      app: { get: () => io },
    }, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.data.message, text);
    assert.equal(String(res.body.data.receiver), recipientId.toString());
  }

  assert.equal(messages.size, 2);
  assert.ok([...messages.values()].every(
    (message) => !Object.hasOwn(message, "isRequestMessage"),
  ));
  assert.equal(notifications.length, 2);
  assert.ok(notifications.every((item) => item.targetType === "conversation"));
  assert.ok(events.some((item) => item.event === "dm:new"));
});

test("HTTP image messages use the same open-conversation authorization", async (context) => {
  const senderId = new mongoose.Types.ObjectId();
  const receiverId = new mongoose.Types.ObjectId();
  const conversation = {
    _id: new mongoose.Types.ObjectId(),
    participants: [senderId, receiverId],
    status: "ACCEPTED",
  };
  setupMessagingModels(context, conversation);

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
      body: { clientMessageId: "image-message" },
      file: { buffer: Buffer.from([0xff, 0xd8, 0xff]), mimetype: "image/jpeg" },
      user: { _id: senderId, name: "Unverified user" },
      app: { get: () => null },
    }, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.data.messageType, "IMAGE");
    assert.equal(res.body.data.imageUrl, "https://example.test/private-message.jpg");
  } finally {
    if (originalEnvironment.cloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
    else process.env.CLOUDINARY_CLOUD_NAME = originalEnvironment.cloudName;
    if (originalEnvironment.apiKey === undefined) delete process.env.CLOUDINARY_API_KEY;
    else process.env.CLOUDINARY_API_KEY = originalEnvironment.apiKey;
    if (originalEnvironment.apiSecret === undefined) delete process.env.CLOUDINARY_API_SECRET;
    else process.env.CLOUDINARY_API_SECRET = originalEnvironment.apiSecret;
  }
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
      message: text,
      clientMessageId: `socket-${messages.size}`,
    }, (value) => {
      acknowledgement = value;
    });
    assert.equal(acknowledgement.message.message, text);
  }

  assert.equal(messages.size, 2);
  assert.ok(events.some((item) => item.event === "dm:new"));
  assert.ok(!events.some((item) => item.event === "dm:request"));
});
