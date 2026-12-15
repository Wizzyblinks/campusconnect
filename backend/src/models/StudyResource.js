import mongoose from "mongoose";

const studyResourceSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    fileName: { type: String, required: true, maxlength: 255 },
    fileUrl: { type: String, required: true, maxlength: 2048 },
    filePublicId: { type: String, required: true, select: false },
    mimeType: { type: String, required: true, enum: ["application/pdf", "text/plain"] },
    fileSize: { type: Number, required: true, min: 1 },
    courseCode: { type: String, trim: true, maxlength: 32, default: "" },
    courseTitle: { type: String, trim: true, maxlength: 120, default: "" },
    faculty: { type: String, trim: true, maxlength: 120, default: "" },
    department: { type: String, trim: true, maxlength: 120, default: "" },
    level: { type: String, trim: true, maxlength: 40, default: "" },
    semester: { type: String, trim: true, maxlength: 40, default: "" },
    category: {
      type: String,
      enum: [
        "Lecture notes",
        "Course materials",
        "Past questions",
        "Assignments",
        "Textbooks",
        "Practical guides",
        "Tutorials",
        "Presentations",
        "Other",
      ],
      required: true,
    },
    institution: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Institution",
      required: true,
      index: true,
    },
    campus: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    uploader: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    extractedText: { type: String, default: "", select: false },
    views: { type: Number, default: 0, min: 0 },
    downloads: { type: Number, default: 0, min: 0 },
    bookmarkedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User", select: false }],
    helpfulBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User", select: false }],
    isHidden: { type: Boolean, default: false, index: true },
  },
  { timestamps: true },
);

studyResourceSchema.index({
  title: "text",
  description: "text",
  courseCode: "text",
  courseTitle: "text",
  faculty: "text",
  department: "text",
});
studyResourceSchema.index({ institution: 1, campus: 1, createdAt: -1 });
studyResourceSchema.index({ views: -1, downloads: -1, createdAt: -1 });

export default mongoose.model("StudyResource", studyResourceSchema);
