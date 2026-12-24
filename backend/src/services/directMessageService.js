import mongoose from "mongoose";
import Conversation from "../models/Conversation.js";
import DirectMessage from "../models/DirectMessage.js";
import User from "../models/User.js";
import MessagingDevice from "../models/MessagingDevice.js";
import VibeCheckInteraction from "../models/VibeCheckInteraction.js";
import { isConversationParticipant } from "./conversationAccess.js";

export class MessagingError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const canSendInConversation = (conversation) =>
  conversation?.status === "ACCEPTED";

export const activateLegacyConversation = async (conversation) => {
  if (!["PENDING", "DECLINED"].includes(conversation?.status)) {
    return conversation;
  }

  const activatedConversation = await Conversation.findOneAndUpdate(
    {
      _id: conversation._id,
      status: { $in: ["PENDING", "DECLINED"] },
    },
    { $set: { status: "ACCEPTED" } },
    { new: true },
  );
  return activatedConversation || Conversation.findById(conversation._id);
};

export const loadAuthorizedConversation = async (conversationId, userId) => {
  if (!mongoose.isValidObjectId(conversationId)) {
    throw new MessagingError(400, "Invalid conversation ID");
  }

  let conversation = await Conversation.findById(conversationId);
  if (!conversation) {
    throw new MessagingError(404, "Conversation not found");
  }

  if (!isConversationParticipant(conversation.participants, userId)) {
    throw new MessagingError(403, "You are not part of this conversation");
  }

  const receiverId = conversation.participants.find(
    (participant) => participant.toString() !== userId.toString(),
  );
  if (!receiverId) {
    throw new MessagingError(400, "Conversation participants are invalid");
  }

  const [sender, receiver] = await Promise.all([
    User.findById(userId).select("isRestricted"),
    User.findById(receiverId).select("isRestricted"),
  ]);
  if (!sender || !receiver) {
    throw new MessagingError(404, "Conversation participant not found");
  }
  if (sender.isRestricted || receiver.isRestricted) {
    throw new MessagingError(403, "Messaging is unavailable for this account");
  }
  const block = await VibeCheckInteraction.exists({
    action: "BLOCK",
    $or: [
      { actor: userId, target: receiverId },
      { actor: receiverId, target: userId },
    ],
  });
  if (block) {
    throw new MessagingError(403, "Messaging is unavailable for this conversation");
  }

  conversation = await activateLegacyConversation(conversation);
  if (!conversation) throw new MessagingError(404, "Conversation not found");

  return { conversation, receiverId };
};

export const persistDirectMessage = async ({
  conversation,
  senderId,
  receiverId,
  clientMessageId,
  imageUrl = "",
  imagePublicId = "",
  imageFormat = "",
  imageDeliveryType = "upload",
  encryptedPayload = null,
  attachmentEncrypted = false,
  attachmentCiphertextPublicId = "",
  attachmentEncryptedPayload = null,
}) => {
  const payload = encryptedPayload;
  if (!payload ||
      payload.algorithm !== "nacl-secretbox-x25519-xsalsa20-poly1305" ||
      typeof payload.ciphertext !== "string" ||
      typeof payload.nonce !== "string" ||
      !Array.isArray(payload.keyEnvelopes) ||
      payload.keyEnvelopes.length === 0 ||
      payload.keyEnvelopes.length > 64) {
    throw new MessagingError(400, "An encrypted message payload is required");
  }
  const activeDevices = await MessagingDevice.find({
    user: { $in: conversation.participants },
    active: true,
  }).select("user deviceId").lean();
  const requiredDevices = new Set(
    activeDevices.map((device) => `${device.user.toString()}:${device.deviceId}`),
  );
  const participantIds = new Set(conversation.participants.map((participant) => participant.toString()));
  if (
    conversation.participants.some((participant) =>
      !activeDevices.some((device) => device.user.toString() === participant.toString()),
    ) ||
    payload.keyEnvelopes.length !== requiredDevices.size
  ) {
    throw new MessagingError(409, "All conversation participants must register an active encryption device.");
  }
  const validateEnvelopes = (envelopes, label) => {
    if (!Array.isArray(envelopes) || envelopes.length !== requiredDevices.size) {
      throw new MessagingError(400, `Encrypted ${label} key envelopes are invalid.`);
    }
    const submittedDevices = new Set();
    for (const envelope of envelopes) {
      if (!envelope ||
          typeof envelope.userId !== "string" ||
          typeof envelope.deviceId !== "string" ||
          typeof envelope.ephemeralPublicKey !== "string" ||
          typeof envelope.nonce !== "string" ||
          typeof envelope.ciphertext !== "string") {
        throw new MessagingError(400, `Encrypted ${label} key envelopes are invalid.`);
      }
      const deviceKey = `${envelope.userId}:${envelope.deviceId}`;
      if (
        !participantIds.has(envelope.userId) ||
        !requiredDevices.has(deviceKey) ||
        submittedDevices.has(deviceKey)
      ) {
        throw new MessagingError(400, `Encrypted ${label} recipients are invalid.`);
      }
      submittedDevices.add(deviceKey);
    }
    if (submittedDevices.size !== requiredDevices.size) {
      throw new MessagingError(400, `An encrypted ${label} envelope is missing for a registered device.`);
    }
    return envelopes.map(({ userId, deviceId, ephemeralPublicKey, nonce, ciphertext }) => ({
      userId,
      deviceId,
      ephemeralPublicKey,
      nonce,
      ciphertext,
    }));
  };
  const messageEnvelopes = validateEnvelopes(payload.keyEnvelopes, "message");
  let safeAttachmentPayload = null;
  if (attachmentEncrypted) {
    if (
      typeof attachmentCiphertextPublicId !== "string" || !attachmentCiphertextPublicId ||
      attachmentEncryptedPayload?.algorithm !== payload.algorithm ||
      typeof attachmentEncryptedPayload?.nonce !== "string"
    ) {
      throw new MessagingError(400, "An encrypted attachment payload is required.");
    }
    safeAttachmentPayload = {
      algorithm: attachmentEncryptedPayload.algorithm,
      nonce: attachmentEncryptedPayload.nonce,
      keyEnvelopes: validateEnvelopes(attachmentEncryptedPayload.keyEnvelopes, "attachment"),
    };
  } else if (attachmentEncryptedPayload) {
    throw new MessagingError(400, "Attachment encryption metadata was supplied without an attachment.");
  }
  if (
    typeof clientMessageId !== "string" ||
    !/^[\w-]{1,100}$/.test(clientMessageId)
  ) {
    throw new MessagingError(400, "A valid client message ID is required");
  }

  const existing = await DirectMessage.findOne({
    conversation: conversation._id,
    sender: senderId,
    clientMessageId,
  });
  let savedMessage = existing;
  if (!savedMessage) {
    try {
      savedMessage = await DirectMessage.create({
        conversation: conversation._id,
        sender: senderId,
        receiver: receiverId,
        message: "",
        encrypted: true,
        ciphertext: payload.ciphertext,
        ciphertextNonce: payload.nonce,
        keyEnvelopes: messageEnvelopes,
        cryptoAlgorithm: payload.algorithm,
        encryptionVersion: 2,
        legacyPlaintext: false,
        messageType: imageUrl || attachmentEncrypted ? "IMAGE" : "TEXT",
        imageUrl,
        imagePublicId,
        imageFormat,
        imageDeliveryType,
        attachmentEncrypted,
        attachmentCiphertextPublicId,
        attachmentEncryptedPayload: safeAttachmentPayload,
        clientMessageId,
      });
    } catch (error) {
      if (error.code !== 11000) {
        throw error;
      }
      savedMessage = await DirectMessage.findOne({
        conversation: conversation._id,
        sender: senderId,
        clientMessageId,
      });
      if (!savedMessage) throw error;
    }
  }

  await Conversation.findByIdAndUpdate(conversation._id, {
    $set: {
      lastMessage: savedMessage._id,
      lastMessageAt: savedMessage.createdAt,
    },
  });

  return DirectMessage.findById(savedMessage._id).populate(
    "sender",
    "name profile.avatar",
  ).select(
    "+imagePublicId +imageFormat +imageDeliveryType +keyEnvelopes +attachmentEncryptedPayload +attachmentCiphertextPublicId",
  );
};
