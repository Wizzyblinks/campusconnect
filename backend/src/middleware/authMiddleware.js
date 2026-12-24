import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { hasAcceptedCurrentTerms, CURRENT_TERMS_VERSION } from "../config/terms.js";

export const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        message: "Authentication required",
      });
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select("-password");

    if (!user) {
      return res.status(401).json({
        message: "User not found",
      });
    }

    const tokenVersion = decoded.tokenVersion ?? 0;

    if ((user.tokenVersion || 0) !== tokenVersion) {
      return res.status(401).json({
        message: "Session expired. Please log in again.",
      });
    }

    if (user.emailVerified === false) {
      return res.status(403).json({
        message: "Email verification is required before accessing this account.",
      });
    }

    if (user.isRestricted) {
      return res.status(403).json({
        message: "Account restricted",
      });
    }

    req.user = user;

    return next();
  } catch (error) {
    return res.status(401).json({
      message: "Invalid or expired token",
    });
  }
};

export const requireTermsAcceptance = (req, res, next) => {
  if (hasAcceptedCurrentTerms(req.user?.termsAcceptances)) {
    return next();
  }

  return res.status(428).json({
    code: "TERMS_ACCEPTANCE_REQUIRED",
    message: "Accept the current Terms and Conditions to continue.",
    requiredTermsVersion: CURRENT_TERMS_VERSION,
  });
};

export const requireStudentVerification = (req, res, next) => {
  if (req.user.role === "admin" || req.user.isVerifiedStudent === true) {
    return next();
  }

  const path = req.originalUrl || req.path || "";
  const essentialPrefixes = [
    "/api/auth/",
    "/api/verification",
    "/api/profile",
    "/api/messages",
    "/api/notifications",
    "/api/institutions",
  ];
  if (essentialPrefixes.some((prefix) => path.startsWith(prefix))) {
    return next();
  }
  if (path.startsWith("/api/marketplace/seller-status") ||
      path.startsWith("/api/marketplace/seller-application")) {
    return next();
  }

  return res.status(403).json({
    code: "STUDENT_VERIFICATION_REQUIRED",
    message: "Complete student verification before accessing this feature.",
  });
};

const protect = [authenticate, requireTermsAcceptance, requireStudentVerification];

export default protect;
