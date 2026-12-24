import mongoose from "mongoose";

const messagingDeviceSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    deviceId: {
      type: String,
      required: true,
      maxlength: 100,
    },
    publicKey: {
      type: String,
      required: true,
      maxlength: 128,
    },
    active: {
      type: Boolean,
      default: true,
    },
    lastSeenAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true },
);

messagingDeviceSchema.index({ user: 1, deviceId: 1 }, { unique: true });
messagingDeviceSchema.index({ user: 1, active: 1 });

const MessagingDevice = mongoose.model("MessagingDevice", messagingDeviceSchema);

export default MessagingDevice;
