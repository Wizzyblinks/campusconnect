import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    type: {
      type: String,
      enum: [
        "post_like",
        "post_comment",
        "direct_message",
        "follow_request",
        "broadcast",
        "verification",
      ],
      required: true,
    },
    category: {
      type: String,
      enum: [
        "General Announcement",
        "Platform Update",
        "Maintenance",
        "Security Alert",
        "Marketplace",
        "Study Centre",
        "Campus News",
      ],
      default: "General Announcement",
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
    targetType: {
      type: String,
      enum: [
        "post",
        "conversation",
        "user",
        "broadcast",
        "news",
        "marketplace",
        "listing",
        "order",
        "group",
        "community",
        "verification",
        "verification_admin",
      ],
      required: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    sourceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, readAt: 1, createdAt: -1 });
notificationSchema.index(
  { recipient: 1, sourceId: 1, type: 1 },
  { unique: true, sparse: true },
);

const Notification = mongoose.model("Notification", notificationSchema);

export default Notification;
