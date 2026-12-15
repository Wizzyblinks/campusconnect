import mongoose from "mongoose";

const groupMessageSchema = new mongoose.Schema(
  {
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Group",
      required: true,
    },

    sender: {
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

    messageType: {
      type: String,
      enum: ["TEXT", "IMAGE"],
      default: "TEXT",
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
  },
  {
    timestamps: true,
  },
);

groupMessageSchema.index({ group: 1, createdAt: -1 });

const GroupMessage = mongoose.model("GroupMessage", groupMessageSchema);

export default GroupMessage;
