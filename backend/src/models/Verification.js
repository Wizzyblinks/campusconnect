import mongoose from "mongoose";

const verificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },

    documentUrl: {
      type: String,
      required: true,
    },
    documentPublicId: {
      type: String,
      default: "",
      select: false,
    },
    documentFormat: {
      type: String,
      default: "",
    },

    institution: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Institution",
      default: null,
    },

    institutionName: {
      type: String,
      trim: true,
      maxlength: 160,
      default: "",
    },

    campus: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    campusName: {
      type: String,
      trim: true,
      maxlength: 160,
      default: "",
    },

    registrationNumber: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "",
      select: false,
    },

    submittedName: {
      type: String,
      trim: true,
      maxlength: 80,
      default: "",
    },

    programme: {
      type: String,
      trim: true,
      maxlength: 160,
      default: "",
    },

    department: {
      type: String,
      trim: true,
      maxlength: 160,
      default: "",
    },

    faculty: {
      type: String,
      trim: true,
      maxlength: 160,
      default: "",
    },

    level: {
      type: String,
      trim: true,
      maxlength: 40,
      default: "",
    },

    inspection: {
      ocrStatus: {
        type: String,
        enum: ["not_run", "completed", "unavailable", "failed"],
        default: "not_run",
      },
      qrStatus: {
        type: String,
        enum: ["not_found", "unsupported", "invalid", "unavailable", "pending", "verified", "decoded", "failed"],
        default: "not_found",
      },
      officialStatus: {
        type: String,
        enum: ["not_configured", "unavailable", "pending", "verified", "failed"],
        default: "not_configured",
      },
      extracted: {
        type: mongoose.Schema.Types.Mixed,
        default: {},
      },
      comparisons: {
        type: mongoose.Schema.Types.Mixed,
        default: {},
      },
      findings: {
        type: [{ type: String, maxlength: 500 }],
        default: [],
      },
      inspectedAt: {
        type: Date,
        default: null,
      },
    },

    internalNotes: {
      type: [{
        _id: false,
        note: { type: String, maxlength: 2000, required: true },
        createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        createdAt: { type: Date, default: Date.now },
      }],
      default: [],
      select: false,
    },

    extractedInformation: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    qrPayload: {
      type: String,
      default: "",
      select: false,
    },

    barcodeInspection: {
      status: {
        type: String,
        enum: ["not_found", "unsupported", "invalid", "decoded", "failed"],
        default: "not_found",
      },
      format: {
        type: String,
        default: "",
      },
      payload: {
        type: String,
        default: "",
        select: false,
      },
    },

    qrVerification: {
      status: {
        type: String,
        enum: ["not_found", "unsupported", "invalid", "unavailable", "pending", "verified", "failed"],
        default: "not_found",
      },
      officialEndpoint: {
        type: String,
        default: "",
      },
      checkedAt: {
        type: Date,
        default: null,
      },
    },

    duplicateSubmissionHash: {
      type: String,
      default: "",
      select: false,
    },

    history: {
      type: [{
        _id: false,
        status: { type: String, required: true },
        reason: { type: String, default: "" },
        reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
        internalNote: { type: String, default: "", maxlength: 2000 },
        at: { type: Date, default: Date.now },
      }],
      default: [],
      select: false,
    },

    documentType: {
      type: String,
      enum: ["student_id", "admission_letter", "school_fee_receipt"],
      required: true,
    },

    status: {
      type: String,
      enum: ["pending", "approved", "flagged", "rejected", "manual_review", "clarification_required", "revoked"],
      default: "pending",
    },

    aiConfidence: {
      type: Number,
      default: null,
    },

    rejectionReason: {
      type: String,
      default: "",
    },

    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    reviewedAt: {
      type: Date,
      default: null,
    },

    documentRetainUntil: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

const Verification = mongoose.model("Verification", verificationSchema);

export default Verification;
