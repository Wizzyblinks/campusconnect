import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import Conversation from "../src/models/Conversation.js";
import DirectMessage from "../src/models/DirectMessage.js";
import User from "../src/models/User.js";
import VibeCheckInteraction from "../src/models/VibeCheckInteraction.js";
import {
  getConversationMessages,
  reportConversation,
  searchMessageRecipients,
  startConversation,
} from "../src/controllers/messageController.js";
import { isConversationParticipant } from "../src/services/conversationAccess.js";
import {
  canSendInConversation,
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

test("unverified registered users can open an existing legacy conversation", async (context) => {
  const senderId = new mongoose.Types.ObjectId();
  const receiverId = new mongoose.Types.ObjectId();
  const existingConversation = {
    _id: new mongoose.Types.ObjectId(),
    participants: [senderId, receiverId],
    status: "PENDING",
  };
  const activeConversation = { ...existingConversation, status: "ACCEPTED" };
  const sender = {
    _id: senderId,
    name: "Sender",
    role: "admin",
    isVerifiedStudent: false,
    isRestricted: false,
  };
  const receiver = {
    _id: receiverId,
    role: "admin",
    isVerifiedStudent: false,
    isRestricted: false,
  };
  context.mock.method(User, "findById", async (id) =>
    String(id) === String(senderId) ? sender : receiver
  );
  context.mock.method(VibeCheckInteraction, "exists", async () => false);
  context.mock.method(Conversation, "findOne", async () => existingConversation);
  const activateConversation = context.mock.method(
    Conversation,
    "findOneAndUpdate",
    async () => activeConversation,
  );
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
  assert.equal(res.body.conversation, activeConversation);
  assert.equal(activateConversation.mock.callCount(), 1);
  assert.equal(createConversation.mock.callCount(), 0);
});

test("an unverified registered user can create an immediately accepted conversation", async (context) => {
  const senderId = new mongoose.Types.ObjectId();
  const receiverId = new mongoose.Types.ObjectId();
  const sender = { isRestricted: false, role: "student", isVerifiedStudent: false };
  const receiver = { isRestricted: false, role: "admin", isVerifiedStudent: false };
  context.mock.method(User, "findById", async (id) =>
    String(id) === String(senderId) ? sender : receiver
  );
  context.mock.method(VibeCheckInteraction, "exists", async () => false);
  context.mock.method(Conversation, "findOne", async () => null);
  const createdConversation = {
    _id: new mongoose.Types.ObjectId(),
    participants: [senderId, receiverId],
    status: "ACCEPTED",
  };
  const createConversation = context.mock.method(
    Conversation,
    "create",
    async (values) => {
      assert.equal(values.status, "ACCEPTED");
      return createdConversation;
    },
  );
  const socketEvents = [];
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
    app: {
      get: () => ({
        to: (room) => ({
          emit: (event) => socketEvents.push({ room, event }),
        }),
      }),
    },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.conversation, createdConversation);
  assert.equal(createConversation.mock.callCount(), 1);
  assert.deepEqual(socketEvents, []);
});

test("users cannot start a conversation with themselves", async () => {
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

test("message search includes registered users regardless of role or verification", async (context) => {
  const currentUserId = new mongoose.Types.ObjectId();
  const adminUser = {
    _id: new mongoose.Types.ObjectId(),
    name: "Campus Admin",
    role: "admin",
    isVerifiedStudent: false,
  };
  context.mock.method(User, "findById", () => ({
    select: async () => ({ _id: currentUserId }),
  }));
  context.mock.method(User, "find", (filters) => {
    assert.equal(filters.role, undefined);
    return {
      select() {
        return this;
      },
      sort() {
        return this;
      },
      limit() {
        return this;
      },
      lean: async () => [adminUser],
    };
  });
  context.mock.method(Conversation, "find", () => ({
    select: async () => [],
  }));
  context.mock.method(VibeCheckInteraction, "exists", async () => false);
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

  await searchMessageRecipients({
    query: { search: "Campus" },
    user: { _id: currentUserId },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.users[0]._id, adminUser._id);
  assert.equal(res.body.users[0].conversationId, null);
});

test("all participants can send in accepted conversations, but reported conversations stay locked", () => {
  assert.equal(canSendInConversation({ status: "ACCEPTED" }), true);
  assert.equal(canSendInConversation({ status: "PENDING" }), false);
  assert.equal(canSendInConversation({ status: "DECLINED" }), false);
  assert.equal(canSendInConversation({ status: "REPORTED" }), false);
});

test("unverified users can access pending and declined legacy conversations immediately", async (context) => {
  const conversationId = new mongoose.Types.ObjectId();
  const senderId = new mongoose.Types.ObjectId();
  const receiverId = new mongoose.Types.ObjectId();
  const conversation = {
    _id: conversationId,
    participants: [senderId, receiverId],
    status: "PENDING",
    initiatedBy: senderId,
  };
  context.mock.method(Conversation, "findById", async () => conversation);
  const activateConversation = context.mock.method(
    Conversation,
    "findOneAndUpdate",
    async () => ({ ...conversation, status: "ACCEPTED" }),
  );
  context.mock.method(User, "findById", () => ({
    select: async () => ({ role: "admin", isVerifiedStudent: false, isRestricted: false }),
  }));
  context.mock.method(VibeCheckInteraction, "exists", async () => false);

  for (const legacyStatus of ["PENDING", "DECLINED"]) {
    conversation.status = legacyStatus;
    const authorized = await loadAuthorizedConversation(
      conversationId.toString(),
      receiverId,
    );
    assert.equal(authorized.conversation.status, "ACCEPTED");
    assert.equal(canSendInConversation(authorized.conversation), true);
  }
  assert.equal(activateConversation.mock.callCount(), 2);
});

test("blocking and account restrictions still prevent direct messaging", async (context) => {
  const conversationId = new mongoose.Types.ObjectId();
  const senderId = new mongoose.Types.ObjectId();
  const receiverId = new mongoose.Types.ObjectId();
  const conversation = {
    _id: conversationId,
    participants: [senderId, receiverId],
    status: "ACCEPTED",
  };
  context.mock.method(Conversation, "findById", async () => conversation);
  context.mock.method(User, "findById", (id) => ({
    select: async () => ({
      isRestricted: String(id) === String(senderId),
    }),
  }));
  context.mock.method(VibeCheckInteraction, "exists", async () => false);
  await assert.rejects(
    loadAuthorizedConversation(conversationId.toString(), senderId),
    (error) => error.status === 403 && /unavailable for this account/.test(error.message),
  );
});

test("blocked participants cannot access an existing conversation", async (context) => {
  const conversationId = new mongoose.Types.ObjectId();
  const senderId = new mongoose.Types.ObjectId();
  const receiverId = new mongoose.Types.ObjectId();
  context.mock.method(Conversation, "findById", async () => ({
    _id: conversationId,
    participants: [senderId, receiverId],
    status: "ACCEPTED",
  }));
  context.mock.method(User, "findById", () => ({
    select: async () => ({ isRestricted: false }),
  }));
  context.mock.method(VibeCheckInteraction, "exists", async () => true);
  await assert.rejects(
    loadAuthorizedConversation(conversationId.toString(), senderId),
    (error) => error.status === 403 && /unavailable for this conversation/.test(error.message),
  );
});

test("conversation reporting still freezes messaging for moderation", async (context) => {
  const conversationId = new mongoose.Types.ObjectId();
  const reporterId = new mongoose.Types.ObjectId();
  const otherId = new mongoose.Types.ObjectId();
  const conversation = {
    _id: conversationId,
    participants: [reporterId, otherId],
    status: "ACCEPTED",
    save: async () => {},
  };
  context.mock.method(Conversation, "findById", async () => conversation);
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

  await reportConversation({
    params: { conversationId: conversationId.toString() },
    body: { reason: "Please review this conversation" },
    user: { _id: reporterId },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(conversation.status, "REPORTED");
  assert.equal(conversation.reportedBy, reporterId);
  assert.equal(conversation.moderationStatus, "OPEN");
  assert.equal(canSendInConversation(conversation), false);
});
