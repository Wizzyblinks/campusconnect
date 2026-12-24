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
      default: "",
      trim: true,
      maxlength: 2000,
    },

    encrypted: {
      type: Boolean,
      default: false,
    },

    ciphertext: {
      type: String,
      default: "",
      maxlength: 12000,
    },

    ciphertextNonce: {
      type: String,
      default: "",
      maxlength: 64,
    },

    keyEnvelopes: {
      type: [{
        _id: false,
        userId: { type: String, maxlength: 100, required: true },
        deviceId: { type: String, maxlength: 100, required: true },
        ephemeralPublicKey: { type: String, maxlength: 128, required: true },
        nonce: { type: String, maxlength: 64, required: true },
        ciphertext: { type: String, maxlength: 512, required: true },
      }],
      default: [],
      select: false,
    },

    cryptoAlgorithm: {
      type: String,
      enum: ["", "nacl-secretbox-x25519-xsalsa20-poly1305"],
      default: "",
    },

    encryptionVersion: {
      type: Number,
      default: 1,
    },

    legacyPlaintext: {
      type: Boolean,
      default: false,
    },

    clientMessageId: {
      type: String,
      maxlength: 100,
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

    attachmentEncrypted: {
      type: Boolean,
      default: false,
    },

    attachmentCiphertextUrl: {
      type: String,
      default: "",
      maxlength: 2048,
    },

    attachmentCiphertextPublicId: {
      type: String,
      default: "",
      select: false,
    },

    attachmentMetadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
      select: false,
    },

    attachmentEncryptedPayload: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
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
directMessageSchema.pre("validate", function preventNewPlaintextMessages() {
  if (this.isNew && this.message?.trim() && this.encrypted !== true) {
    this.invalidate("message", "New direct messages must be encrypted.");
  }
});
const DirectMessage = mongoose.model("DirectMessage", directMessageSchema);

export default DirectMessage;
