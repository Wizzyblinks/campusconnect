import mongoose from "mongoose";

export const BROADCAST_CATEGORIES = [
  "General Announcement",
  "Platform Update",
  "Maintenance",
  "Security Alert",
  "Marketplace",
  "Study Centre",
  "Campus News",
];

export const BROADCAST_AUDIENCES = [
  "all_users",
  "students",
  "verified_students",
  "institution",
  "campus",
];

const broadcastSchema = new mongoose.Schema(
  {
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
    },
    requestHash: {
      type: String,
      required: true,
      select: false,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    category: {
      type: String,
      enum: BROADCAST_CATEGORIES,
      required: true,
    },
    audience: {
      type: {
        type: String,
        enum: BROADCAST_AUDIENCES,
        required: true,
      },
      institution: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Institution",
        default: null,
      },
      campus: {
        type: mongoose.Schema.Types.ObjectId,
        default: null,
      },
    },
    recipientIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      required: true,
      select: false,
    },
    recipientCount: {
      type: Number,
      required: true,
      min: 1,
    },
    deliveredRecipientCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    deliveryStatus: {
      type: String,
      enum: ["pending", "processing", "delivered", "partial", "failed"],
      default: "pending",
    },
    lockExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
    emailRequested: {
      type: Boolean,
      default: false,
    },
    emailRecipientCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    emailSentCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    emailFailedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    emailStatus: {
      type: String,
      enum: ["not_requested", "queued", "sending", "delivered", "partial", "failed"],
      default: "not_requested",
    },
  },
  { timestamps: true },
);

broadcastSchema.index({ createdBy: 1, idempotencyKey: 1 }, { unique: true });
broadcastSchema.index({ createdAt: -1 });

const Broadcast = mongoose.model("Broadcast", broadcastSchema);

export default Broadcast;
