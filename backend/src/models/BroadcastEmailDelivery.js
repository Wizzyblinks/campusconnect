import mongoose from "mongoose";

const broadcastEmailDeliverySchema = new mongoose.Schema(
  {
    broadcast: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Broadcast",
      required: true,
    },
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "sending", "sent", "failed"],
      default: "pending",
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    providerMessageId: {
      type: String,
      default: "",
      select: false,
    },
    errorCode: {
      type: String,
      default: "",
      maxlength: 32,
    },
    nextAttemptAt: {
      type: Date,
      default: Date.now,
    },
    sentAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

broadcastEmailDeliverySchema.index(
  { broadcast: 1, recipient: 1 },
  { unique: true },
);
broadcastEmailDeliverySchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });

const BroadcastEmailDelivery = mongoose.model(
  "BroadcastEmailDelivery",
  broadcastEmailDeliverySchema,
);

export default BroadcastEmailDelivery;
