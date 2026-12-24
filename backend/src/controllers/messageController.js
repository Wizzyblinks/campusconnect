import mongoose from "mongoose";
import User from "../models/User.js";
import Conversation from "../models/Conversation.js";
import DirectMessage from "../models/DirectMessage.js";
import VibeCheckInteraction from "../models/VibeCheckInteraction.js";
import {
  loadAuthorizedConversation,
  canSendInConversation,
  activateLegacyConversation,
  MessagingError,
  persistDirectMessage,
} from "../services/directMessageService.js";
import { safelyCreateNotification } from "../services/notificationService.js";
import cloudinary from "../config/cloudinary.js";
import {
  createPrivateImageAccessUrl,
} from "../services/cloudinaryImageUpload.js";
import { uploadBufferToCloudinary } from "../services/cloudinaryUpload.js";

const getMessagingBlock = (firstUserId, secondUserId) =>
  VibeCheckInteraction.exists({
    action: "BLOCK",
    $or: [
      { actor: firstUserId, target: secondUserId },
      { actor: secondUserId, target: firstUserId },
    ],
  });

const removeUnpersistedEncryptedAttachment = async (asset) => {
  if (!asset?.publicId) return;
  try {
    await cloudinary.uploader.destroy(asset.publicId, {
      resource_type: "raw",
      type: "authenticated",
    });
  } catch (error) {
    console.error("Could not remove temporary encrypted attachment:", error.message);
  }
};

export const searchMessageRecipients = async (req, res) => {
  try {
    const search = req.query.search;
    if (typeof search !== "string" || search.trim().length < 2 || search.length > 80) {
      return res.status(400).json({
        message: "Enter at least two characters to search for users",
      });
    }

    const currentUser = await User.findById(req.user._id).select("_id");
    if (!currentUser) {
      return res.status(404).json({ message: "User not found" });
    }
    const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const filters = {
      _id: { $ne: req.user._id },
      isRestricted: { $ne: true },
      $or: [
        { name: { $regex: escaped, $options: "i" } },
        { username: { $regex: escaped, $options: "i" } },
      ],
    };
    const candidates = await User.find(filters)
      .select("name username profile.avatar isOnline")
      .sort({ name: 1 })
      .limit(20)
      .lean();
    if (candidates.length === 0) {
      return res.json({ users: [] });
    }
    const existing = await Conversation.find({
      participants: req.user._id,
      $or: candidates.map((candidate) => ({
        participants: candidate._id,
      })),
    }).select("participants");
    const existingByUser = new Map();
    existing.forEach((conversation) => {
      const other = conversation.participants.find(
        (participant) => participant.toString() !== req.user._id.toString(),
      );
      if (other) existingByUser.set(other.toString(), conversation);
    });

    const users = [];
    for (const candidate of candidates) {
      if (await getMessagingBlock(req.user._id, candidate._id)) {
        continue;
      }
      const conversation = existingByUser.get(candidate._id.toString());
      users.push({
        ...candidate,
        conversationId: conversation?._id || null,
      });
    }
    return res.json({ users });
  } catch (error) {
    console.error("Search message recipients error:", error.message);
    return res.status(500).json({ message: "Failed to search users" });
  }
};

export const startConversation = async (req, res) => {
  try {
    const senderId = req.user._id;
    const { receiverId } = req.body;

    if (!mongoose.isValidObjectId(receiverId)) {
      return res.status(400).json({
        message: "A valid receiver ID is required",
      });
    }

    if (senderId.toString() === receiverId.toString()) {
      return res.status(400).json({
        message: "You cannot message yourself",
      });
    }

    const sender = await User.findById(senderId);
    const receiver = await User.findById(receiverId);

    if (!sender || !receiver) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    if (sender.isRestricted || receiver.isRestricted) {
      return res.status(403).json({
        message: "Messaging is unavailable for this account",
      });
    }

    // Check if conversation already exists
    if (await getMessagingBlock(senderId, receiverId)) {
      return res.status(403).json({
        message: "You cannot start a conversation with this user",
      });
    }

    const participantPair = [senderId.toString(), receiverId.toString()]
      .sort()
      .join(":");
    const existingConversation = await Conversation.findOne({
      $or: [
        { participantPair },
        { participants: { $all: [senderId, receiverId] } },
      ],
    });

    if (existingConversation) {
      const activeConversation = await activateLegacyConversation(existingConversation);
      return res.status(200).json({
        message: "Conversation opened",
        conversation: activeConversation,
      });
    }

    const conversation = await Conversation.create({
      participants: [senderId, receiverId],
      initiatedBy: senderId,
      participantPair,
      status: "ACCEPTED",
    });

    return res.status(201).json({
      message: "Conversation opened",
      conversation,
    });
  } catch (error) {
    if (error.code === 11000) {
      try {
        const participantPair = [
          req.user._id.toString(),
          req.body.receiverId.toString(),
        ]
          .sort()
          .join(":");
        const existingConversation = await Conversation.findOne({
          participantPair,
        });
        if (existingConversation) {
          const activeConversation = await activateLegacyConversation(existingConversation);
          return res.status(200).json({
            message: "Conversation opened",
            conversation: activeConversation,
          });
        }
      } catch (lookupError) {
        console.error("Existing conversation lookup failed:", lookupError.message);
      }
    }
    console.error("Start conversation error:", error);

    return res.status(500).json({
      message: "Failed to start conversation",
    });
  }
};

export const reportConversation = async (req, res) => {
  try {
    const { conversationId } = req.params;
    if (!mongoose.isValidObjectId(conversationId)) {
      return res.status(400).json({ message: "Invalid conversation ID" });
    }
    const { reason = "" } = req.body;
    if (typeof reason !== "string" || reason.trim().length > 500) {
      return res.status(400).json({ message: "Report details must be 500 characters or fewer" });
    }
    const conversation = await Conversation.findById(conversationId);

    if (!conversation) {
      return res.status(404).json({
        message: "Conversation not found",
      });
    }

    const isParticipant = conversation.participants.some(
      (participant) => participant.toString() === req.user._id.toString(),
    );

    if (!isParticipant) {
      return res.status(403).json({
        message: "You are not part of this conversation",
      });
    }

    if (conversation.status === "REPORTED") {
      return res.status(409).json({ message: "This conversation has already been reported" });
    }
    conversation.status = "REPORTED";
    conversation.reportReason = reason.trim();
    conversation.reportedBy = req.user._id;
    conversation.moderationStatus = "OPEN";

    await conversation.save();

    res.json({
      message: "Conversation reported",
      conversation,
    });
  } catch (error) {
    console.error("Report conversation error:", error);

    res.status(500).json({
      message: "Failed to report conversation",
    });
  }
};

export const sendDirectMessage = async (req, res) => {
  let uploadedImage;
  let messagePersisted = false;
  try {
    const { conversationId } = req.params;
    const { conversation, receiverId } = await loadAuthorizedConversation(
      conversationId,
      req.user._id,
    );
    const existingMessage = typeof req.body?.clientMessageId === "string"
      ? await DirectMessage.findOne({
          conversation: conversation._id,
          sender: req.user._id,
          clientMessageId: req.body.clientMessageId,
        }).select("_id")
      : null;
    if (req.file && !existingMessage) {
      uploadedImage = await uploadBufferToCloudinary({
        buffer: req.file.buffer,
        folder: "campus-connect/private/encrypted-messages",
        resourceType: "raw",
        options: {
          type: "authenticated",
          access_mode: "authenticated",
          overwrite: false,
        },
      });
    }
    if (!canSendInConversation(conversation)) {
      throw new MessagingError(
        403,
        "This conversation is unavailable while it is under review.",
      );
    }
    let encryptedPayload = req.body?.encryptedPayload;
    if (typeof encryptedPayload === "string") {
      try {
        encryptedPayload = JSON.parse(encryptedPayload);
      } catch {
        throw new MessagingError(400, "The encrypted message payload is invalid");
      }
    }
    let attachmentEncryptedPayload = req.body?.attachmentEncryptedPayload;
    if (typeof attachmentEncryptedPayload === "string") {
      try {
        attachmentEncryptedPayload = JSON.parse(attachmentEncryptedPayload);
      } catch {
        attachmentEncryptedPayload = null;
      }
    }
    const populatedMessage = existingMessage
      ? await DirectMessage.findById(existingMessage._id)
        .select(
          "+imagePublicId +imageFormat +imageDeliveryType +keyEnvelopes +attachmentEncryptedPayload +attachmentCiphertextPublicId",
        )
        .populate(
          "sender",
          "name profile.avatar",
        )
      : await persistDirectMessage({
          conversation,
          senderId: req.user._id,
          receiverId,
          clientMessageId: req.body?.clientMessageId,
          imageUrl: "",
          imagePublicId: "",
          imageFormat: "",
          imageDeliveryType: uploadedImage ? "authenticated" : "upload",
          encryptedPayload,
          attachmentEncrypted: Boolean(uploadedImage),
          attachmentCiphertextPublicId: uploadedImage?.publicId || "",
          attachmentEncryptedPayload,
        });
    messagePersisted = true;
    const responseMessage = populatedMessage.toObject();
    responseMessage.imageUrl = !responseMessage.attachmentEncrypted &&
      responseMessage.messageType === "IMAGE" &&
      responseMessage.imageDeliveryType === "authenticated"
      ? createPrivateImageAccessUrl(responseMessage.imagePublicId, responseMessage.imageFormat)
      : "";
    if (responseMessage.attachmentEncrypted && responseMessage.attachmentCiphertextPublicId) {
      responseMessage.attachmentCiphertextUrl = cloudinary.utils.private_download_url(
        responseMessage.attachmentCiphertextPublicId,
        "bin",
        {
          resource_type: "raw",
          type: "authenticated",
          expires_at: Math.floor(Date.now() / 1000) + 300,
        },
      );
    }
    delete responseMessage.imagePublicId;
    delete responseMessage.imageFormat;
    delete responseMessage.imageDeliveryType;
    delete responseMessage.attachmentCiphertextPublicId;
    delete responseMessage.attachmentMetadata;

    const io = req.app.get("io");
    await safelyCreateNotification({
      io,
      recipient: receiverId,
      actor: req.user._id,
      type: "direct_message",
      title: `${req.user.name} sent you a message`,
      message: "Open the conversation to read it.",
      targetType: "conversation",
      targetId: conversation._id,
      sourceId: populatedMessage._id,
    });
    if (io) {
      const payload = { conversationId, message: responseMessage };
      io.to(`conversation:${conversationId}`).emit("dm:new", payload);
      io.to(`user:${receiverId}`).emit("dm:new", payload);
      io.to(`user:${req.user._id}`).emit("dm:preview", payload);
    }

    return res.status(201).json({
      message: "Message sent",
      data: responseMessage,
    });
  } catch (error) {
    if (error instanceof MessagingError) {
      if (!messagePersisted) await removeUnpersistedEncryptedAttachment(uploadedImage);
      return res.status(error.status).json({ message: error.message });
    }
    if (!messagePersisted) await removeUnpersistedEncryptedAttachment(uploadedImage);
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    console.error("Send direct message error:", error.message);
    return res.status(500).json({ message: "Failed to send message" });
  }
};

export const getMyConversations = async (req, res) => {
  try {
    await Conversation.updateMany(
      {
        participants: req.user._id,
        status: { $in: ["PENDING", "DECLINED"] },
      },
      { $set: { status: "ACCEPTED" } },
    );
    const conversations = await Conversation.find({
      participants: req.user._id,
    })
      .populate("participants", "name username profile.avatar isOnline")
      .populate({
        path: "lastMessage",
        select: "encrypted legacyPlaintext sender receiver createdAt isRead",
        populate: { path: "sender", select: "name profile.avatar" },
      })
      .sort({ lastMessageAt: -1, createdAt: -1 });

    const unreadCounts = await DirectMessage.aggregate([
      {
        $match: {
          receiver: req.user._id,
          isRead: false,
          conversation: { $in: conversations.map((conversation) => conversation._id) },
        },
      },
      { $group: { _id: "$conversation", count: { $sum: 1 } } },
    ]);
    const unreadByConversation = new Map(
      unreadCounts.map(({ _id, count }) => [_id.toString(), count]),
    );

    return res.json({
      conversations: conversations.map((conversation) => ({
        ...conversation.toObject(),
        unreadCount: unreadByConversation.get(conversation._id.toString()) || 0,
      })),
    });
  } catch (error) {
    console.error("Get conversations error:", error.message);
    return res.status(500).json({ message: "Failed to get conversations" });
  }
};

export const getConversationMessages = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const { conversation } = await loadAuthorizedConversation(
      conversationId,
      req.user._id,
    );
    const unreadMessages = await DirectMessage.updateMany(
      { conversation: conversationId, receiver: req.user._id, isRead: false },
      { $set: { isRead: true } },
    );
    const messages = await DirectMessage.find({ conversation: conversationId })
      .select("conversation sender receiver message encrypted ciphertext ciphertextNonce cryptoAlgorithm encryptionVersion legacyPlaintext messageType imageUrl attachmentEncrypted attachmentCiphertextUrl isRead createdAt clientMessageId +keyEnvelopes +imagePublicId +imageFormat +imageDeliveryType +attachmentCiphertextPublicId +attachmentEncryptedPayload")
      .populate("sender", "name username profile.avatar")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const result = messages.reverse().map((message) => {
      const safeMessage = { ...message };
      safeMessage.imageUrl = message.messageType === "IMAGE" &&
        message.imageDeliveryType === "authenticated" && message.imagePublicId
        ? createPrivateImageAccessUrl(message.imagePublicId, message.imageFormat)
        : "";
      delete safeMessage.imagePublicId;
      delete safeMessage.imageFormat;
      delete safeMessage.imageDeliveryType;
      delete safeMessage.attachmentMetadata;
      if (safeMessage.attachmentEncrypted && safeMessage.attachmentCiphertextPublicId) {
        safeMessage.attachmentCiphertextUrl = cloudinary.utils.private_download_url(
          safeMessage.attachmentCiphertextPublicId,
          "bin",
          {
            resource_type: "raw",
            type: "authenticated",
            expires_at: Math.floor(Date.now() / 1000) + 300,
          },
        );
      }
      delete safeMessage.attachmentCiphertextPublicId;
      return safeMessage;
    });
    const io = req.app.get("io");
    if (io && unreadMessages.modifiedCount) {
      const payload = { conversationId, readerId: req.user._id };
      io.to(`conversation:${conversationId}`).emit("dm:read", payload);
      io.to(`user:${req.user._id}`).emit("dm:read", payload);
    }

    return res.json({ conversation, messages: result });
  } catch (error) {
    if (error instanceof MessagingError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error("Get conversation messages error:", error.message);
    return res.status(500).json({ message: "Failed to get conversation messages" });
  }
};

export const markConversationRead = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const { conversation } = await loadAuthorizedConversation(
      conversationId,
      req.user._id,
    );
    await DirectMessage.updateMany(
      { conversation: conversation._id, receiver: req.user._id, isRead: false },
      { $set: { isRead: true } },
    );
    const readerId = req.user._id;
    const io = req.app.get("io");
    if (io) {
      const event = { conversationId, readerId };
      io.to(`conversation:${conversationId}`).emit("dm:read", event);
      io.to(`user:${readerId}`).emit("dm:read", event);
    }
    return res.json({ message: "Conversation marked as read" });
  } catch (error) {
    if (error instanceof MessagingError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error("Mark conversation read error:", error.message);
    return res.status(500).json({ message: "Failed to mark conversation as read" });
  }
};
