import express from "express";
import protect from "../middleware/authMiddleware.js";
import adminOnly from "../middleware/adminMiddleware.js";
import {
  getModerationAppeals,
  reviewModerationAppeal,
  submitModerationAppeal,
} from "../controllers/moderationAppealController.js";

const router = express.Router();

router.post("/", protect, submitModerationAppeal);
router.get("/admin", protect, adminOnly, getModerationAppeals);
router.patch("/admin/:id", protect, adminOnly, reviewModerationAppeal);

export default router;
