import mongoose from "mongoose";

const studyMessageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true, maxlength: 12000 },
    mode: { type: String, maxlength: 32, default: "ask" },
    resource: { type: mongoose.Schema.Types.ObjectId, ref: "StudyResource", default: null },
    status: { type: String, enum: ["complete", "failed"], default: "complete" },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const studyConversationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, trim: true, maxlength: 120, default: "New study session" },
    messages: { type: [studyMessageSchema], default: [] },
    lastActivityAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true },
);

studyConversationSchema.index({ user: 1, lastActivityAt: -1 });

export default mongoose.model("StudyConversation", studyConversationSchema);
