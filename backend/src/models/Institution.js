import mongoose from "mongoose";

const institutionSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    nucId: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
    },

    shortName: {
      type: String,
      trim: true,
    },

    type: {
      type: String,
      enum: ["federal", "state", "private", "other"],
      default: "other",
    },

    active: {
      type: Boolean,
      default: true,
    },

    verificationMethod: {
      type: String,
      enum: ["manual", "ritman_qr", "official_api"],
      default: "manual",
    },

    officialVerificationUrl: {
      type: String,
      trim: true,
      default: "",
    },

    state: {
      type: String,
      required: true,
      trim: true,
    },

    campuses: [
      {
        name: {
          type: String,
          required: true,
        },
        active: {
          type: Boolean,
          default: true,
        },
      },
    ],
  },
  {
    timestamps: true,
  },
);

const Institution = mongoose.model("Institution", institutionSchema);

export default Institution;
