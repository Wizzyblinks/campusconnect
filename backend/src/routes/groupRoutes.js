import express from "express";
import multer from "multer";

import groupUpload from "../middleware/groupUploadMiddleware.js";

import {
  createGroup,
  getGroups,
  getGroupById,
  getGroupMessages,
  deleteGroupMessage,
  sendGroupImage,
  joinGroup,
  leaveGroup,
  appointAdmin,
  removeAdmin,
  removeMember,
  transferOwnership,
} from "../controllers/groupController.js";

import protect from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/", protect, groupUpload.single("image"), createGroup);

router.get("/", protect, getGroups);

router.get("/:id", protect, getGroupById);

router.get("/:id/messages", protect, getGroupMessages);

router.post(
  "/:id/messages/image",
  protect,
  groupUpload.single("image"),
  sendGroupImage,
);

router.delete("/:id/messages/:messageId", protect, deleteGroupMessage);

router.post("/:id/join", protect, joinGroup);

router.post("/:id/leave", protect, leaveGroup);

router.patch("/:id/appoint-admin", protect, appointAdmin);

router.patch("/:id/remove-admin", protect, removeAdmin);

router.patch("/:id/remove-member", protect, removeMember);

router.patch("/:id/transfer-ownership", protect, transferOwnership);

router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    return res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
      message: error.code === "LIMIT_FILE_SIZE"
        ? "A group image must be 10 MB or smaller."
        : "Choose one supported group image.",
    });
  }
  if (error.message === "Unsupported group image type") {
    return res.status(400).json({ message: "Choose a JPG, PNG, or WebP group image." });
  }
  return next(error);
});

export default router;
