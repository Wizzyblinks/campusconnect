import express from "express";

import cors from "cors";

import helmet from "helmet";

import morgan from "morgan";

import authRoutes from "./routes/authRoutes.js";

import protect from "./middleware/authMiddleware.js";

import institutionRoutes from "./routes/institutionRoutes.js";

import profileRoutes from "./routes/profileRoutes.js";

import newsRoutes from "./routes/newsRoutes.js";

import verificationRoutes from "./routes/verificationRoutes.js";

import marketplaceRoutes from "./routes/marketplaceRoutes.js";

import orderRoutes from "./routes/orderRoutes.js";

import paymentRoutes from "./routes/paymentRoutes.js";

import deliveryRoutes from "./routes/deliveryRoutes.js";

import disputeRoutes from "./routes/disputeRoutes.js";

import groupRoutes from "./routes/groupRoutes.js";

import messageRoutes from "./routes/messageRoutes.js";
import payoutRoutes from "./routes/payoutRoutes.js";
import matchingRoutes from "./routes/matchingRoutes.js";
import serviceRoutes from "./routes/serviceRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import postRoutes from "./routes/postRoutes.js";
import discoveryRoutes from "./routes/discoveryRoutes.js";
import searchRoutes from "./routes/searchRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import followRoutes from "./routes/followRoutes.js";
import studyRoutes from "./routes/studyRoutes.js";
import moderationAppealRoutes from "./routes/moderationAppealRoutes.js";
import { getConfiguredWebOrigins, isAllowedWebOrigin } from "./config/webOrigins.js";

const app = express();

const configuredOrigins = getConfiguredWebOrigins();

app.use(cors({
  origin(origin, callback) {
    if (isAllowedWebOrigin(origin, configuredOrigins)) return callback(null, true);
    return callback(new Error("Origin is not allowed"));
  },
  credentials: true,
}));

app.use(helmet());

if (process.env.NODE_ENV !== "production") {
  app.use(morgan("dev"));
}

app.use(express.json());

const sensitiveRateLimit = new Map();
app.use((req, res, next) => {
  if (!/^\/api\/(auth|messages|discovery|profile|payments)/.test(req.path)) {
    return next();
  }
  const now = Date.now();
  const key = `${req.ip}:${req.path}`;
  const timestamps = (sensitiveRateLimit.get(key) || []).filter((timestamp) => now - timestamp < 60_000);
  if (timestamps.length >= 120) {
    return res.status(429).json({ message: "Too many requests. Please wait and try again." });
  }
  timestamps.push(now);
  sensitiveRateLimit.set(key, timestamps);
  return next();
});

app.use("/api/auth", authRoutes);

app.use("/api/institutions", institutionRoutes);

app.use("/api/profile", profileRoutes);

app.use("/api/news", newsRoutes);

app.use("/api/posts", postRoutes);

app.use("/api/discovery", discoveryRoutes);

app.use("/api/search", searchRoutes);

app.use("/api/notifications", notificationRoutes);

app.use("/api/follows", followRoutes);

app.use("/api/study", studyRoutes);

app.use("/api/moderation-appeals", moderationAppealRoutes);

app.use("/api/verification", verificationRoutes);

app.use("/api/marketplace", marketplaceRoutes);

app.use("/api/orders", orderRoutes);

app.use("/api/payments", paymentRoutes);

app.use("/api/delivery", deliveryRoutes);

app.use("/api/disputes", disputeRoutes);

app.use("/api/groups", groupRoutes);

app.use("/api/messages", messageRoutes);

app.use("/api/payouts", payoutRoutes);

app.use("/api/matching", matchingRoutes);

app.use("/api/services", serviceRoutes);

app.use("/api/admin", adminRoutes);

app.get("/", (req, res) => {
  res.json({
    message: "Campus Connect API is running",
  });
});

app.get("/api/auth/me", protect, (req, res) => {
  res.json({
    user: req.user,
  });
});

app.use((req, res) => {
  res.status(404).json({ message: "API route not found" });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const statusCode = error.statusCode || (error.message === "Origin is not allowed" ? 403 : 500);
  res.status(statusCode).json({
    message: statusCode >= 500
      ? "An unexpected server error occurred."
      : error.message || "Request failed.",
  });
});

export default app;
