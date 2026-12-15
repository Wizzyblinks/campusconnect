import mongoose from "mongoose";
import Conversation from "../models/Conversation.js";
import CampusService from "../models/CampusService.js";
import CampusServiceActivity from "../models/CampusServiceActivity.js";
import Dispute from "../models/Dispute.js";
import MarketplaceListing from "../models/MarketplaceListing.js";
import Order from "../models/Order.js";
import Payment from "../models/Payment.js";
import Payout from "../models/Payout.js";
import Post from "../models/Post.js";
import PostReport from "../models/PostReport.js";
import ServiceRequest from "../models/ServiceRequest.js";
import User from "../models/User.js";

const adminScope = (user) => ({
  institution: user.institution,
  campus: user.campus,
});

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isInAdminScope = (user, admin) =>
  String(user.institution) === String(admin.institution) &&
  String(user.campus) === String(admin.campus);

export const getAdminOverview = async (req, res) => {
  try {
    const scope = adminScope(req.user);
    const campusUserIds = await User.distinct("_id", scope);
    const [totalUsers, verifiedStudents, onlineUsers, totalPosts, activeListings, totalOrders, openDisputes, serviceSummary, serviceRequests, serviceActivityCount] = await Promise.all([
      User.countDocuments(scope),
      User.countDocuments({ ...scope, isVerifiedStudent: true }),
      User.countDocuments({ ...scope, isOnline: true }),
      Post.countDocuments({ ...scope, isDeleted: { $ne: true } }),
      MarketplaceListing.countDocuments({ ...scope, status: "active", stock: { $gt: 0 } }),
      Order.countDocuments({ $or: [{ buyer: { $in: campusUserIds } }, { seller: { $in: campusUserIds } }] }),
      Dispute.countDocuments({
        $or: [{ buyer: { $in: campusUserIds } }, { seller: { $in: campusUserIds } }],
        status: { $in: ["OPEN", "UNDER_REVIEW"] },
      }),
      CampusService.aggregate([
        { $match: scope },
        {
          $facet: {
            counts: [{
              $group: {
                _id: null,
                total: { $sum: 1 },
                active: { $sum: { $cond: ["$active", 1, 0] } },
                views: { $sum: "$views" },
              },
            }],
            popularCategories: [
              { $group: { _id: "$category", count: { $sum: 1 }, views: { $sum: "$views" } } },
              { $sort: { views: -1, count: -1, _id: 1 } },
              { $limit: 5 },
            ],
          },
        },
      ]),
      ServiceRequest.aggregate([
        { $match: scope },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      CampusServiceActivity.countDocuments({
        ...scope,
        createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
      }),
    ]);
    const serviceCounts = serviceSummary[0]?.counts[0] || {
      total: 0,
      active: 0,
      views: 0,
    };
    const requestCounts = Object.fromEntries(
      serviceRequests.map(({ _id, count }) => [_id.toLowerCase(), count]),
    );
    return res.json({
      scope: "Your campus",
      counts: {
        totalUsers,
        verifiedStudents,
        onlineUsers,
        offlineUsers: Math.max(0, totalUsers - onlineUsers),
        totalPosts,
        activeListings,
        totalOrders,
        openDisputes,
        totalServices: serviceCounts.total,
        activeServices: serviceCounts.active,
        inactiveServices: Math.max(0, serviceCounts.total - serviceCounts.active),
        serviceViews: serviceCounts.views,
        pendingServiceRequests: requestCounts.pending || 0,
        approvedServiceRequests: requestCounts.approved || 0,
        rejectedServiceRequests: requestCounts.rejected || 0,
        serviceActivityLast30Days: serviceActivityCount,
      },
      popularServiceCategories: serviceSummary[0]?.popularCategories || [],
    });
  } catch (error) {
    console.error("Admin overview error:", error.message);
    return res.status(500).json({ message: "Failed to load admin overview" });
  }
};

export const getAdminUsers = async (req, res) => {
  try {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const search = req.query.search || "";
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      typeof search !== "string" ||
      search.length > 100
    ) {
      return res.status(400).json({ message: "Invalid user list filters" });
    }

    const filter = adminScope(req.user);
    if (search.trim()) {
      const escaped = escapeRegex(search.trim());
      filter.$or = [
        { name: { $regex: escaped, $options: "i" } },
        { username: { $regex: escaped, $options: "i" } },
        { email: { $regex: escaped, $options: "i" } },
      ];
    }
    const [users, total] = await Promise.all([
      User.find(filter)
        .select("name username email role profile.avatar isVerifiedStudent isRestricted isOnline createdAt +restrictionReason +restrictedAt")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);
    return res.json({
      users,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Admin user list error:", error.message);
    return res.status(500).json({ message: "Failed to load users" });
  }
};

export const getAdminPosts = async (req, res) => {
  try {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      return res.status(400).json({ message: "Invalid post list filters" });
    }
    const filter = { ...adminScope(req.user), isDeleted: { $ne: true } };
    const [posts, total] = await Promise.all([
      Post.find(filter)
        .select("author text visibility media.url media.type createdAt moderatedBy moderatedAt moderationReason")
        .populate("author", "name profile.avatar")
        .populate("moderatedBy", "name")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Post.countDocuments(filter),
    ]);
    return res.json({
      posts,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("Admin post list error:", error.message);
    return res.status(500).json({ message: "Failed to load posts" });
  }
};

export const moderateAdminPost = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid post ID" });
    }
    const { reason = "" } = req.body || {};
    if (typeof reason !== "string" || reason.trim().length > 300) {
      return res.status(400).json({ message: "Moderation reason must be 300 characters or fewer" });
    }
    const post = await Post.findOneAndUpdate(
      { _id: req.params.id, ...adminScope(req.user), isDeleted: { $ne: true } },
      {
        $set: {
          isDeleted: true,
          text: "",
          hashtags: [],
          moderatedBy: req.user._id,
          moderatedAt: new Date(),
          moderationReason: reason.trim(),
        },
      },
      { returnDocument: "after" },
    );
    if (!post) return res.status(404).json({ message: "Post not found" });
    return res.json({ message: "Post removed from Campus Connect." });
  } catch (error) {
    console.error("Admin post moderation error:", error.message);
    return res.status(500).json({ message: "Failed to remove post" });
  }
};

export const getAdminListings = async (req, res) => {
  try {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      return res.status(400).json({ message: "Invalid listing filters" });
    }
    const filter = adminScope(req.user);
    const [listings, total] = await Promise.all([
      MarketplaceListing.find(filter)
        .select("title description price category images condition stock status seller businessName createdAt moderatedBy moderatedAt moderationReason")
        .populate("seller", "name username profile.avatar")
        .populate("moderatedBy", "name")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      MarketplaceListing.countDocuments(filter),
    ]);
    return res.json({
      listings,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("Admin listing list error:", error.message);
    return res.status(500).json({ message: "Failed to load marketplace listings" });
  }
};

export const moderateAdminListing = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid listing ID" });
    }
    const { reason = "" } = req.body || {};
    if (typeof reason !== "string" || reason.trim().length > 300) {
      return res.status(400).json({ message: "Moderation reason must be 300 characters or fewer" });
    }
    const listing = await MarketplaceListing.findOneAndUpdate(
      { _id: req.params.id, ...adminScope(req.user) },
      {
        $set: {
          status: "hidden",
          moderatedBy: req.user._id,
          moderatedAt: new Date(),
          moderationReason: reason.trim(),
        },
      },
      { returnDocument: "after" },
    );
    if (!listing) return res.status(404).json({ message: "Listing not found" });
    return res.json({ message: "Marketplace listing removed." });
  } catch (error) {
    console.error("Admin listing moderation error:", error.message);
    return res.status(500).json({ message: "Failed to remove marketplace listing" });
  }
};

export const setUserRestriction = async (req, res) => {
  try {
    const { id } = req.params;
    const { restricted, reason = "" } = req.body;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }
    if (String(id) === String(req.user._id)) {
      return res.status(400).json({ message: "You cannot restrict your own account" });
    }
    if (
      typeof restricted !== "boolean" ||
      typeof reason !== "string" ||
      reason.trim().length > 300
    ) {
      return res.status(400).json({ message: "Provide a valid restriction status and reason" });
    }

    const target = await User.findOneAndUpdate(
      {
        _id: id,
        ...adminScope(req.user),
        role: "student",
      },
      {
        $set: {
          isRestricted: restricted,
          restrictionReason: restricted ? reason.trim() : "",
          restrictedBy: restricted ? req.user._id : null,
          restrictedAt: restricted ? new Date() : null,
        },
      },
      { returnDocument: "after", runValidators: true },
    ).select(
      "name email role isVerifiedStudent isRestricted isOnline +restrictionReason +restrictedAt",
    );

    if (!target) {
      return res.status(404).json({ message: "Student account not found" });
    }

    if (restricted) {
      const io = req.app.get("io");
      if (io) {
        io.in(`user:${target._id}`).disconnectSockets(true);
      }
      await User.findByIdAndUpdate(target._id, { $set: { isOnline: false } });
    }

    return res.json({
      message: restricted ? "Student account restricted" : "Student account restored",
      user: target,
    });
  } catch (error) {
    console.error("Admin user restriction error:", error.message);
    return res.status(500).json({ message: "Failed to update student account" });
  }
};

export const getMessageReports = async (req, res) => {
  try {
    const campusUserIds = await User.distinct("_id", adminScope(req.user));
    const reports = await Conversation.find({
      status: "REPORTED",
      moderationStatus: { $in: [null, "OPEN"] },
      participants: { $in: campusUserIds },
    })
      .populate("participants", "name profile.avatar institution campus")
      .populate("reportedBy", "name")
      .populate("reviewedBy", "name")
      .populate({
        path: "lastMessage",
        select: "message createdAt sender",
        populate: { path: "sender", select: "name" },
      })
      .sort({ updatedAt: -1 })
      .limit(500)
      .lean();
    const scopedReports = reports
      .filter(
        (report) =>
          report.participants.length === 2 &&
          report.participants.every((participant) =>
            isInAdminScope(participant, req.user),
          ),
      )
      .slice(0, 100)
      .map((report) => ({
        ...report,
        participants: report.participants.map(
          ({ _id, name, profile }) => ({ _id, name, profile }),
        ),
      }));
    return res.json({ reports: scopedReports });
  } catch (error) {
    console.error("Admin messaging reports error:", error.message);
    return res.status(500).json({ message: "Failed to load messaging reports" });
  }
};

export const reviewMessageReport = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid conversation report ID" });
    }
    const { status, note = "" } = req.body;
    if (
      !["REVIEWED", "RESOLVED", "DISMISSED"].includes(status) ||
      typeof note !== "string" ||
      note.trim().length > 500
    ) {
      return res.status(400).json({ message: "Provide a valid report outcome and note" });
    }
    const campusUserIds = await User.distinct("_id", adminScope(req.user));
    const existingReport = await Conversation.findOne({
      _id: req.params.id,
      status: "REPORTED",
      moderationStatus: { $in: [null, "OPEN"] },
      participants: { $in: campusUserIds },
    }).populate("participants", "institution campus");
    if (
      !existingReport ||
      existingReport.participants.length !== 2 ||
      !existingReport.participants.every((participant) =>
        isInAdminScope(participant, req.user),
      )
    ) {
      return res.status(404).json({ message: "Open messaging report not found" });
    }

    const report = await Conversation.findOneAndUpdate(
      {
        _id: existingReport._id,
        status: "REPORTED",
        moderationStatus: { $in: [null, "OPEN"] },
        participants: { $all: existingReport.participants.map(({ _id }) => _id) },
      },
      {
        $set: {
          moderationStatus: status,
          moderationNote: note.trim(),
          reviewedBy: req.user._id,
          reviewedAt: new Date(),
        },
      },
      { returnDocument: "after", runValidators: true },
    )
      .populate("participants", "name profile.avatar")
      .populate("reviewedBy", "name");
    if (!report) {
      return res.status(404).json({ message: "Open messaging report not found" });
    }
    return res.json({ message: "Messaging report review saved", report });
  } catch (error) {
    console.error("Admin messaging report review error:", error.message);
    return res.status(500).json({ message: "Failed to review messaging report" });
  }
};

export const getPostReports = async (req, res) => {
  try {
    const campusPosts = await Post.distinct("_id", adminScope(req.user));
    const reports = await PostReport.find({ post: { $in: campusPosts }, status: "OPEN" })
      .populate({
        path: "post",
        select: "text visibility author createdAt",
        populate: { path: "author", select: "name" },
      })
      .populate("reporter", "name")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return res.json({ reports });
  } catch (error) {
    console.error("Admin post reports error:", error.message);
    return res.status(500).json({ message: "We couldn't load post reports right now." });
  }
};

export const reviewPostReport = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "That report link is invalid." });
    }
    const { status, note = "" } = req.body;
    if (!["REVIEWED", "DISMISSED"].includes(status) ||
        typeof note !== "string" || note.trim().length > 500) {
      return res.status(400).json({ message: "Choose a valid report outcome and note." });
    }
    const campusPosts = await Post.distinct("_id", adminScope(req.user));
    const report = await PostReport.findOneAndUpdate(
      { _id: req.params.id, post: { $in: campusPosts }, status: "OPEN" },
      {
        $set: {
          status,
          moderationNote: note.trim(),
          reviewedBy: req.user._id,
          reviewedAt: new Date(),
        },
      },
      { returnDocument: "after", runValidators: true },
    ).populate("reviewedBy", "name");
    if (!report) return res.status(404).json({ message: "Open post report not found." });
    return res.json({ message: "Post report review saved.", report });
  } catch (error) {
    console.error("Admin post report review error:", error.message);
    return res.status(500).json({ message: "We couldn't save that report review." });
  }
};

export const getAdminDisputes = async (req, res) => {
  try {
    const campusUserIds = await User.distinct("_id", adminScope(req.user));
    const disputes = await Dispute.find({
      $or: [{ buyer: { $in: campusUserIds } }, { seller: { $in: campusUserIds } }],
    })
      .populate("order", "status paymentStatus totalAmount createdAt")
      .populate("buyer", "name")
      .populate("seller", "name")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return res.json({ disputes });
  } catch (error) {
    console.error("Admin dispute list error:", error.message);
    return res.status(500).json({ message: "We couldn't load marketplace disputes." });
  }
};

export const getAdminPayments = async (req, res) => {
  try {
    const campusUserIds = await User.distinct("_id", adminScope(req.user));
    const campusOrderIds = await Order.distinct("_id", {
      $or: [{ buyer: { $in: campusUserIds } }, { seller: { $in: campusUserIds } }],
    });
    const paymentScope = {
      $or: [
        { buyer: { $in: campusUserIds } },
        { order: { $in: campusOrderIds } },
      ],
    };
    const [payments, total] = await Promise.all([
      Payment.find(paymentScope)
        .select("_id order buyer amount currency status reference provider providerReference providerTransactionId paidAt refundAmount refundStatus refundProviderId createdAt")
        .populate("order", "status paymentStatus totalAmount currency createdAt")
        .populate("buyer", "name")
        .sort({ createdAt: -1 })
        .limit(200)
        .lean(),
      Payment.countDocuments(paymentScope),
    ]);
    return res.json({ payments, total });
  } catch (error) {
    console.error("Admin payment list failed:", error.message);
    return res.status(500).json({ message: "We couldn't load payment records." });
  }
};

export const getAdminPayouts = async (req, res) => {
  try {
    const campusUserIds = await User.distinct("_id", adminScope(req.user));
    const payouts = await Payout.find({ seller: { $in: campusUserIds } })
      .populate("seller", "name username")
      .populate("processedBy", "name username")
      .populate("order", "status paymentStatus sellerPayoutStatus createdAt")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return res.json({ payouts });
  } catch (error) {
    console.error("Admin payout queue failed:", error.message);
    return res.status(500).json({ message: "We couldn't load the payout queue." });
  }
};
