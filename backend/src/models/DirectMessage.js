import mongoose from "mongoose";

const directMessageSchema = new mongoose.Schema(
  {
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
    },

    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    receiver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },

    clientMessageId: {
      type: String,
      maxlength: 100,
    },

    isRequestMessage: {
      type: Boolean,
      default: false,
    },

    messageType: {
      type: String,
      enum: ["TEXT", "IMAGE"],
      default: "TEXT",
    },

    imageUrl: {
      type: String,
      default: "",
      maxlength: 2048,
    },

    imagePublicId: {
      type: String,
      default: "",
      select: false,
    },

    imageFormat: {
      type: String,
      enum: ["jpg", "jpeg", "png", "webp", ""],
      default: "",
      select: false,
    },

    imageDeliveryType: {
      type: String,
      enum: ["upload", "authenticated"],
      default: "upload",
      select: false,
    },

    isRead: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  },
);

directMessageSchema.index({
  conversation: 1,
  createdAt: -1,
});
directMessageSchema.index(
  { conversation: 1, sender: 1, clientMessageId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMessageId: { $type: "string" } },
  },
);
directMessageSchema.index(
  { conversation: 1, isRequestMessage: 1 },
  { unique: true, partialFilterExpression: { isRequestMessage: true } },
);

const DirectMessage = mongoose.model("DirectMessage", directMessageSchema);

export default DirectMessage;
