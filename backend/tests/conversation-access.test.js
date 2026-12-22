import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import Conversation from "../src/models/Conversation.js";
import DirectMessage from "../src/models/DirectMessage.js";
import User from "../src/models/User.js";
import VibeCheckInteraction from "../src/models/VibeCheckInteraction.js";
import {
  getConversationMessages,
  startConversation,
} from "../src/controllers/messageController.js";
import { isConversationParticipant } from "../src/services/conversationAccess.js";
import {
  canSendInConversation,
  isVerifiedMessagingAccount,
  loadAuthorizedConversation,
} from "../src/services/directMessageService.js";

test("private conversation access is limited to listed participants", () => {
  const participants = ["student-one", "student-two"];
  assert.equal(isConversationParticipant(participants, "student-one"), true);
  assert.equal(isConversationParticipant(participants, "outsider"), false);
  assert.equal(isConversationParticipant([], "outsider"), false);
});

test("unauthorized conversation readers are denied before private messages are loaded", async (context) => {
  const conversationId = new mongoose.Types.ObjectId();
  const ownerId = new mongoose.Types.ObjectId();
  const outsiderId = new mongoose.Types.ObjectId();
  context.mock.method(Conversation, "findById", async () => ({
    _id: conversationId,
    participants: [ownerId, new mongoose.Types.ObjectId()],
  }));
  const messageLookup = context.mock.method(DirectMessage, "find");
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  await getConversationMessages({
    params: { conversationId: conversationId.toString() },
    user: { _id: outsiderId },
  }, res);

  assert.equal(res.statusCode, 403);
  assert.equal(messageLookup.mock.callCount(), 0);
});

test("starting a conversation reuses an existing participant pair", async (context) => {
  const senderId = new mongoose.Types.ObjectId();
  const receiverId = new mongoose.Types.ObjectId();
  const existingConversation = {
    _id: new mongoose.Types.ObjectId(),
    participants: [senderId, receiverId],
    status: "ACCEPTED",
  };
  const sender = {
    _id: senderId,
    name: "Sender",
    role: "student",
    isVerifiedStudent: true,
    isRestricted: false,
  };
  const receiver = {
    _id: receiverId,
    role: "student",
    isRestricted: false,
  };
  context.mock.method(User, "findById", async (id) =>
    String(id) === String(senderId) ? sender : receiver
  );
  context.mock.method(VibeCheckInteraction, "exists", async () => false);
  context.mock.method(Conversation, "findOne", async () => existingConversation);
  const createConversation = context.mock.method(Conversation, "create");
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  await startConversation({
    user: { _id: senderId },
    body: { receiverId: receiverId.toString() },
    app: { get: () => null },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.conversation, existingConversation);
  assert.equal(createConversation.mock.callCount(), 0);
});

test("students cannot start a conversation with themselves", async () => {
  const userId = new mongoose.Types.ObjectId();
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  await startConversation({
    user: { _id: userId },
    body: { receiverId: userId.toString() },
    app: { get: () => null },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, "You cannot message yourself");
});

test("pending message requests allow one introductory message only from the initiator", () => {
  const conversation = {
    status: "PENDING",
    initiatedBy: "student-one",
  };
  assert.equal(canSendInConversation(conversation, "student-one", false), true);
  assert.equal(canSendInConversation(conversation, "student-one", true), false);
  assert.equal(canSendInConversation(conversation, "student-two", false), false);
  assert.equal(
    canSendInConversation({ ...conversation, status: "ACCEPTED" }, "student-two", true),
    true,
  );
  assert.equal(
    canSendInConversation({ ...conversation, status: "DECLINED" }, "student-one"),
    false,
  );
});

test("direct messaging requires a verified, unrestricted student account", () => {
  assert.equal(isVerifiedMessagingAccount({
    role: "student",
    isVerifiedStudent: true,
    isRestricted: false,
  }), true);
  assert.equal(isVerifiedMessagingAccount({
    role: "student",
    isVerifiedStudent: false,
  }), false);
  assert.equal(isVerifiedMessagingAccount({
    role: "student",
    isVerifiedStudent: true,
    isRestricted: true,
  }), false);
  assert.equal(isVerifiedMessagingAccount({
    role: "admin",
    isVerifiedStudent: true,
  }), false);
});

test("unverified recipients can read requests but cannot send messages", async (context) => {
  const conversationId = new mongoose.Types.ObjectId();
  const readerId = new mongoose.Types.ObjectId();
  const otherId = new mongoose.Types.ObjectId();
  const conversation = {
    _id: conversationId,
    participants: [readerId, otherId],
    status: "PENDING",
    initiatedBy: otherId,
  };
  const users = new Map([
    [readerId.toString(), { role: "student", isVerifiedStudent: false }],
    [otherId.toString(), { role: "student", isVerifiedStudent: true }],
  ]);
  context.mock.method(Conversation, "findById", async () => conversation);
  context.mock.method(User, "findById", (id) => ({
    select: async () => users.get(id.toString()),
  }));
  context.mock.method(VibeCheckInteraction, "exists", async () => false);

  const authorized = await loadAuthorizedConversation(
    conversationId.toString(),
    readerId,
  );
  assert.equal(authorized.conversation, conversation);
  await assert.rejects(
    loadAuthorizedConversation(
      conversationId.toString(),
      readerId,
      { requireVerifiedSender: true },
    ),
    (error) => error.status === 403,
  );
});
