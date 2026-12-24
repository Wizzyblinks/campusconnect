import express from "express";

import {
  submitVerification,
  getVerificationStatus,
  getPendingVerifications,
  reviewVerification,
  getVerificationDocument,
  getAdminVerificationDetail,
} from "../controllers/verificationController.js";

import protect from "../middleware/authMiddleware.js";
import adminOnly from "../middleware/adminMiddleware.js";
import upload from "../middleware/uploadMiddleware.js";
import verificationUploadRateLimit from "../middleware/verificationUploadRateLimit.js";

const router = express.Router();

router.post("/", protect, verificationUploadRateLimit, upload.single("document"), submitVerification);

router.get("/status", protect, getVerificationStatus);

router.get("/admin/pending", protect, adminOnly, getPendingVerifications);

router.get("/admin/:id", protect, adminOnly, getAdminVerificationDetail);

router.patch("/admin/:id", protect, adminOnly, reviewVerification);

router.get("/admin/:id/document", protect, adminOnly, getVerificationDocument);

export default router;
