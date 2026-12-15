import express from "express";
import protect from "../middleware/authMiddleware.js";
import requireSeller from "../middleware/requireSeller.js";
import adminOnly from "../middleware/adminMiddleware.js";
import { completeManualPayout, getBanks, getMyPayouts, savePayoutAccount } from "../controllers/payoutController.js";

const router = express.Router();
router.get("/banks", protect, getBanks);
router.get("/me", protect, requireSeller, getMyPayouts);
router.put("/account", protect, requireSeller, savePayoutAccount);
router.post("/:id/complete-manual", protect, adminOnly, completeManualPayout);
export default router;
