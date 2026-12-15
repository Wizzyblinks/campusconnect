import mongoose from "mongoose";

const studyActivitySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    resource: { type: mongoose.Schema.Types.ObjectId, ref: "StudyResource", required: true, index: true },
    action: { type: String, enum: ["VIEW", "DOWNLOAD"], required: true },
  },
  { timestamps: true },
);

studyActivitySchema.index({ user: 1, createdAt: -1 });

export default mongoose.model("StudyActivity", studyActivitySchema);
