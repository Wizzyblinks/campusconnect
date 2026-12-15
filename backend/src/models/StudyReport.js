import mongoose from "mongoose";

const studyReportSchema = new mongoose.Schema(
  {
    resource: { type: mongoose.Schema.Types.ObjectId, ref: "StudyResource", required: true, index: true },
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    reason: {
      type: String,
      enum: ["COPYRIGHT", "INACCURATE", "INAPPROPRIATE", "OTHER"],
      required: true,
    },
    details: { type: String, trim: true, maxlength: 1000, default: "" },
    status: { type: String, enum: ["pending", "reviewed", "dismissed"], default: "pending", index: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

studyReportSchema.index({ resource: 1, reporter: 1, status: 1 });

export default mongoose.model("StudyReport", studyReportSchema);
