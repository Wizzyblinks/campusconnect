import ModerationAppeal from "../models/ModerationAppeal.js";
import Conversation from "../models/Conversation.js";
import Post from "../models/Post.js";

export const submitModerationAppeal = async (req, res) => {
  try {
    const { conversationId, postId, reason } = req.body || {};
    if ((!conversationId && !postId) || (conversationId && postId)) {
      return res.status(400).json({ message: "Choose one conversation or post to appeal." });
    }
    if (typeof reason !== "string" || reason.trim().length < 10 || reason.trim().length > 1000) {
      return res.status(400).json({ message: "Appeal explanations must contain 10 to 1000 characters." });
    }
    if (conversationId) {
      const conversation = await Conversation.findOne({
        _id: conversationId,
        participants: req.user._id,
      });
      if (!conversation) return res.status(404).json({ message: "Conversation not found." });
    } else {
      const post = await Post.findOne({ _id: postId, author: req.user._id });
      if (!post) return res.status(404).json({ message: "Post not found." });
    }
    const appeal = await ModerationAppeal.create({
      appellant: req.user._id,
      conversation: conversationId || null,
      post: postId || null,
      reason: reason.trim(),
    });
    return res.status(201).json({ message: "Moderation appeal submitted for review.", appeal });
  } catch {
    return res.status(500).json({ message: "Could not submit the moderation appeal." });
  }
};

export const getModerationAppeals = async (req, res) => {
  try {
    const appeals = await ModerationAppeal.find({ status: "PENDING" })
      .populate("appellant", "name username institution campus")
      .populate("reviewedBy", "name username")
      .sort({ createdAt: -1 })
      .limit(100);
    return res.json({ appeals });
  } catch {
    return res.status(500).json({ message: "Could not load moderation appeals." });
  }
};

export const reviewModerationAppeal = async (req, res) => {
  try {
    const { status, reviewNote = "" } = req.body || {};
    if (!["APPROVED", "REJECTED"].includes(status)) {
      return res.status(400).json({ message: "Choose approved or rejected." });
    }
    if (typeof reviewNote !== "string" || reviewNote.length > 1000) {
      return res.status(400).json({ message: "The review note is too long." });
    }
    const appeal = await ModerationAppeal.findById(req.params.id);
    if (!appeal) return res.status(404).json({ message: "Moderation appeal not found." });
    appeal.status = status;
    appeal.reviewNote = reviewNote.trim();
    appeal.reviewedBy = req.user._id;
    appeal.reviewedAt = new Date();
    await appeal.save();
    return res.json({ message: "Moderation appeal reviewed.", appeal });
  } catch {
    return res.status(500).json({ message: "Could not review the moderation appeal." });
  }
};
