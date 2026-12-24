import express from "express";
import mongoose from "mongoose";
import multer from "multer";
import uploadDirectMessageImage from "../middleware/directMessageUploadMiddleware.js";
import {
  getMyMessagingDevices,
  getConversationMessagingKeys,
  registerMessagingDevice,
  revokeMessagingDevice,
} from "../controllers/messagingKeyController.js";

import protect from "../middleware/authMiddleware.js";

import {
  startConversation,
  reportConversation,
  sendDirectMessage,
  getMyConversations,
  getConversationMessages,
  markConversationRead,
  searchMessageRecipients,
} from "../controllers/messageController.js";

const router = express.Router();

router.param("conversationId", (req, res, next, conversationId) => {
  if (!mongoose.isValidObjectId(conversationId)) {
    return res.status(400).json({ message: "Invalid conversation ID" });
  }
  return next();
});

router.get("/users", protect, searchMessageRecipients);

router.put("/keys/device", protect, registerMessagingDevice);
router.get("/keys/devices", protect, getMyMessagingDevices);
router.delete("/keys/device/:deviceId", protect, revokeMessagingDevice);
router.get("/keys/conversation/:conversationId", protect, getConversationMessagingKeys);

router.post("/conversations", protect, startConversation);

router.get("/conversations", protect, getMyConversations);

router.get(
  "/conversations/:conversationId/messages",
  protect,
  getConversationMessages,
);

router.patch(
  "/conversations/:conversationId/read",
  protect,
  markConversationRead,
);

router.patch(
  "/conversations/:conversationId/report",
  protect,
  reportConversation,
);

router.post(
  "/conversations/:conversationId/messages",
  protect,
  uploadDirectMessageImage.single("image"),
  sendDirectMessage,
);

router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    return res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
      message: error.code === "LIMIT_FILE_SIZE"
        ? "A message image must be 10 MB or smaller."
        : "Choose one supported message image.",
    });
  }
  if (error.message === "Unsupported direct message image type") {
    return res.status(400).json({ message: "Choose a JPG, PNG, or WebP message image." });
  }
  return next(error);
});

export default router;
