import express from "express";
import multer from "multer";
import {
  createStudyConversation,
  deleteStudyConversation,
  deleteStudyResource,
  getMyStudyResources,
  getRecentStudyResources,
  getSavedStudyResources,
  getStudyConversation,
  getStudyReports,
  getStudyResource,
  getStudyResourceDownload,
  getStudyResources,
  listStudyConversations,
  reportStudyResource,
  reviewStudyReport,
  sendStudyMessage,
  setStudyResourceVisibility,
  toggleStudyBookmark,
  toggleStudyHelpful,
  uploadStudyResource,
} from "../controllers/studyController.js";
import protect from "../middleware/authMiddleware.js";
import adminOnly from "../middleware/adminMiddleware.js";
import uploadStudyResourceFile from "../middleware/studyResourceUploadMiddleware.js";
import { createStudyRateLimiter } from "../middleware/studyRateLimit.js";

const router = express.Router();
const studyAIRateLimit = createStudyRateLimiter();

router.get("/resources", protect, getStudyResources);
router.get("/resources/mine", protect, getMyStudyResources);
router.get("/resources/saved", protect, getSavedStudyResources);
router.get("/resources/recent", protect, getRecentStudyResources);
router.post("/resources", protect, uploadStudyResourceFile.single("file"), uploadStudyResource);
router.get("/resources/:id/download", protect, getStudyResourceDownload);
router.get("/resources/:id", protect, getStudyResource);
router.patch("/resources/:id/bookmark", protect, toggleStudyBookmark);
router.patch("/resources/:id/helpful", protect, toggleStudyHelpful);
router.post("/resources/:id/reports", protect, reportStudyResource);
router.delete("/resources/:id", protect, deleteStudyResource);

router.get("/ai/conversations", protect, listStudyConversations);
router.post("/ai/conversations", protect, createStudyConversation);
router.get("/ai/conversations/:id", protect, getStudyConversation);
router.delete("/ai/conversations/:id", protect, deleteStudyConversation);
router.post("/ai/conversations/:id/messages", protect, studyAIRateLimit, sendStudyMessage);

router.get("/admin/reports", protect, adminOnly, getStudyReports);
router.patch("/admin/reports/:reportId", protect, adminOnly, reviewStudyReport);
router.patch("/admin/resources/:id/visibility", protect, adminOnly, setStudyResourceVisibility);

router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    return res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
      message: error.code === "LIMIT_FILE_SIZE"
        ? "Study resources must be 15 MB or smaller."
        : "Choose one PDF or plain-text study resource.",
    });
  }
  if (error.message === "Unsupported study resource type") {
    return res.status(400).json({ message: "Choose a PDF or UTF-8 plain-text study resource." });
  }
  return next(error);
});

export default router;
