import express from "express";
import { authenticate } from "../middleware/authMiddleware.js";
import { logoutSession } from "../controllers/sessionController.js";
import {
  acceptTerms,
  declineTerms,
  getTermsVersion,
} from "../controllers/termsController.js";
import {
  register,
  login,
  verifySignupOtp,
  resendSignupOtp,
  requestPasswordReset,
  verifyPasswordResetOtp,
  resendPasswordResetOtp,
  resetPassword,
  googleAuth,
} from "../controllers/authController.js";

const router = express.Router();

router.post("/register", register);
router.post("/verify-signup-otp", verifySignupOtp);
router.post("/resend-signup-otp", resendSignupOtp);
router.post("/request-password-reset", requestPasswordReset);
router.post("/verify-password-reset-otp", verifyPasswordResetOtp);
router.post("/resend-password-reset-otp", resendPasswordResetOtp);
router.post("/reset-password", resetPassword);
router.post("/login", login);
router.post("/google", googleAuth);
router.post("/logout", authenticate, logoutSession);
router.post("/decline-terms", authenticate, declineTerms);
router.get("/terms-version", getTermsVersion);
router.post("/accept-terms", authenticate, acceptTerms);

export default router;
