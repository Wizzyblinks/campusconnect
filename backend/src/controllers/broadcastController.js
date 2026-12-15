import { createHash } from "node:crypto";
import mongoose from "mongoose";
import Broadcast, {
  BROADCAST_AUDIENCES,
  BROADCAST_CATEGORIES,
} from "../models/Broadcast.js";
import BroadcastEmailDelivery from "../models/BroadcastEmailDelivery.js";
import Institution from "../models/Institution.js";
import Notification from "../models/Notification.js";
import User from "../models/User.js";
import { emitNotification } from "../services/notificationService.js";

const MAX_BROADCAST_RECIPIENTS = 10000;
const MAX_BROADCASTS_PER_MINUTE = 5;
const BROADCAST_LOCK_MS = 2 * 60 * 1000;
const broadcastRequestsByAdmin = new Map();

const validationError = (message) => {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
};

const sanitizePlainText = (value, { preserveNewlines = false } = {}) => {
  const normalized = value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/[<>]/g, "");
  return preserveNewlines
    ? normalized.replace(/[ \t]+\n/g, "\n").trim()
    : normalized.replace(/\s+/g, " ").trim();
};

const normalizeAudience = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw validationError("Choose a valid broadcast audience.");
  }
  const { type, institution, campus } = value;
  if (!BROADCAST_AUDIENCES.includes(type)) {
    throw validationError("Choose a valid broadcast audience.");
  }

  if (type === "institution" || type === "campus") {
    if (!mongoose.isValidObjectId(institution)) {
      throw validationError("Choose a valid institution.");
    }
  }
  if (type === "campus" && !mongoose.isValidObjectId(campus)) {
    throw validationError("Choose a valid campus.");
  }

  return {
    type,
    institution: type === "institution" || type === "campus"
      ? new mongoose.Types.ObjectId(institution)
      : null,
    campus: type === "campus" ? new mongoose.Types.ObjectId(campus) : null,
  };
};

export const normalizeBroadcastInput = (body) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw validationError("Provide a notification title, message, category, and audience.");
  }
  if (
    typeof body.title !== "string" ||
    typeof body.message !== "string" ||
    typeof body.category !== "string" ||
    typeof body.sendEmail !== "boolean"
  ) {
    throw validationError("Provide a valid title, message, category, and email preference.");
  }
  const title = sanitizePlainText(body.title);
  const message = sanitizePlainText(body.message, { preserveNewlines: true });
  if (!title || title.length > 120 || !message || message.length > 2000) {
    throw validationError("The title must be 1–120 characters and the message 1–2000 characters.");
  }
  if (!BROADCAST_CATEGORIES.includes(body.category)) {
    throw validationError("Choose a valid notification category.");
  }

  const normalized = {
    title,
    message,
    category: body.category,
    audience: normalizeAudience(body.audience),
    sendEmail: body.sendEmail,
  };
  const requestHash = createHash("sha256")
    .update(JSON.stringify(normalized))
    .digest("hex");
  return { ...normalized, requestHash };
};

export const buildAudienceFilter = (audience, adminScope = null) => {
  const scope = adminScope
    ? {
        institution: adminScope.institution,
        campus: adminScope.campus,
      }
    : {};
  switch (audience.type) {
    case "all_users":
      return scope;
    case "students":
      return { ...scope, role: "student" };
    case "verified_students":
      return { ...scope, role: "student", isVerifiedStudent: true };
    case "institution":
      if (adminScope && String(audience.institution) !== String(adminScope.institution)) {
        throw validationError("You can only broadcast within your institution.");
      }
      return { institution: audience.institution, ...(adminScope ? { campus: adminScope.campus } : {}) };
    case "campus":
      if (
        adminScope &&
        (String(audience.institution) !== String(adminScope.institution) ||
          String(audience.campus) !== String(adminScope.campus))
      ) {
        throw validationError("You can only broadcast within your assigned campus.");
      }
      return {
        institution: audience.institution,
        campus: audience.campus,
      };
    default:
      throw validationError("Choose a valid broadcast audience.");
  }
};

const validateAudienceReference = async (audience) => {
  if (audience.type === "institution") {
    const institution = await Institution.exists({ _id: audience.institution });
    if (!institution) throw validationError("The selected institution was not found.");
  }
  if (audience.type === "campus") {
    const campus = await Institution.exists({
      _id: audience.institution,
      campuses: { $elemMatch: { _id: audience.campus } },
    });
    if (!campus) throw validationError("The selected campus was not found in that institution.");
  }
};

const consumeBroadcastRateLimit = (adminId) => {
  const now = Date.now();
  const key = String(adminId);
  const recent = (broadcastRequestsByAdmin.get(key) || [])
    .filter((timestamp) => now - timestamp < 60_000);
  if (recent.length >= MAX_BROADCASTS_PER_MINUTE) {
    broadcastRequestsByAdmin.set(key, recent);
    return false;
  }
  recent.push(now);
  broadcastRequestsByAdmin.set(key, recent);
  return true;
};

const broadcastResponse = (broadcast) => ({
  _id: broadcast._id,
  title: broadcast.title,
  message: broadcast.message,
  category: broadcast.category,
  audience: broadcast.audience,
  recipientCount: broadcast.recipientCount,
  deliveredRecipientCount: broadcast.deliveredRecipientCount,
  deliveryStatus: broadcast.deliveryStatus,
  emailRequested: broadcast.emailRequested,
  emailRecipientCount: broadcast.emailRecipientCount,
  emailSentCount: broadcast.emailSentCount,
  emailFailedCount: broadcast.emailFailedCount,
  emailStatus: broadcast.emailStatus,
  createdBy: broadcast.createdBy,
  createdAt: broadcast.createdAt,
  updatedAt: broadcast.updatedAt,
});

const runEmailWorkerSoon = (req) => {
  const processEmailQueue = req.app.get("processBroadcastEmails");
  if (typeof processEmailQueue === "function") {
    setImmediate(() => {
      processEmailQueue().catch((error) => {
        console.error("Broadcast email worker failed:", error.code || "UNKNOWN");
      });
    });
  }
};

const queueBroadcastEmails = async (broadcast, recipientIds) => {
  const operations = recipientIds.map((recipient) => ({
    updateOne: {
      filter: { broadcast: broadcast._id, recipient },
      update: {
        $setOnInsert: {
          broadcast: broadcast._id,
          recipient,
          status: "pending",
          nextAttemptAt: new Date(),
        },
      },
      upsert: true,
    },
  }));
  for (let offset = 0; offset < operations.length; offset += 500) {
    await BroadcastEmailDelivery.bulkWrite(
      operations.slice(offset, offset + 500),
      { ordered: false },
    );
  }
  await Broadcast.updateOne(
    { _id: broadcast._id },
    { $set: { emailRecipientCount: recipientIds.length } },
  );
};

const persistBroadcastNotifications = async (broadcast, io) => {
  const recipientIds = broadcast.recipientIds || [];
  for (let offset = 0; offset < recipientIds.length; offset += 500) {
    const recipients = recipientIds.slice(offset, offset + 500);
    const existing = await Notification.find({
      recipient: { $in: recipients },
      sourceId: broadcast._id,
      type: "broadcast",
    })
      .select("recipient")
      .lean();
    const existingIds = new Set(existing.map(({ recipient }) => String(recipient)));
    const operations = recipients.map((recipient) => ({
      updateOne: {
        filter: {
          recipient,
          sourceId: broadcast._id,
          type: "broadcast",
        },
        update: {
          $setOnInsert: {
            recipient,
            actor: broadcast.createdBy,
            type: "broadcast",
            category: broadcast.category,
            title: broadcast.title,
            message: broadcast.message,
            targetType: "broadcast",
            targetId: broadcast._id,
            sourceId: broadcast._id,
          },
        },
        upsert: true,
      },
    }));

    try {
      await Notification.bulkWrite(operations, { ordered: false });
    } catch (error) {
      const writeErrors = error.writeErrors || [];
      const duplicateOnly =
        error.code === 11000 ||
        (writeErrors.length > 0 &&
          writeErrors.every((writeError) => writeError.code === 11000));
      if (!duplicateOnly) throw error;
    }

    const savedNotifications = await Notification.find({
      recipient: { $in: recipients },
      sourceId: broadcast._id,
      type: "broadcast",
    })
      .populate("actor", "name username profile.avatar")
      .lean();
    for (const notification of savedNotifications) {
      if (!existingIds.has(String(notification.recipient))) {
        emitNotification(io, notification.recipient, notification);
      }
    }
  }
  return Notification.countDocuments({
    sourceId: broadcast._id,
    type: "broadcast",
  });
};

const findExistingBroadcast = (adminId, idempotencyKey) =>
  Broadcast.findOne({ createdBy: adminId, idempotencyKey })
    .select("+requestHash +recipientIds +lockExpiresAt");

const retryExistingBroadcast = async (req, res, broadcast, normalized) => {
  if (broadcast.requestHash !== normalized.requestHash) {
    return res.status(409).json({
      message: "This idempotency key was already used with different broadcast content.",
    });
  }

  if (broadcast.deliveryStatus === "delivered") {
    if (broadcast.emailRequested && broadcast.emailStatus !== "delivered") {
      try {
        await queueBroadcastEmails(broadcast, broadcast.recipientIds || []);
        runEmailWorkerSoon(req);
      } catch (error) {
        console.error("Broadcast email queue retry failed:", error.code || "UNKNOWN");
      }
      broadcast = await Broadcast.findById(broadcast._id)
        .populate("createdBy", "name")
        .lean();
    }
    return res.status(200).json({
      message: "This broadcast was already recorded; no duplicate notification was sent.",
      broadcast: broadcastResponse(broadcast),
      duplicate: true,
    });
  }

  const now = new Date();
  if (
    broadcast.deliveryStatus === "processing" &&
    broadcast.lockExpiresAt &&
    broadcast.lockExpiresAt > now
  ) {
    return res.status(202).json({
      message: "This broadcast is already being delivered.",
      broadcast: broadcastResponse(broadcast),
      duplicate: true,
    });
  }

  return null;
};

export const getBroadcastOptions = async (req, res) => {
  try {
    const institutions = await Institution.find({ _id: req.user.institution })
      .select("name campuses")
      .sort({ name: 1 })
      .lean();
    const scopedInstitutions = institutions.map((institution) => ({
      _id: institution._id,
      name: institution.name,
      campuses: institution.campuses
        .filter((campus) => String(campus._id) === String(req.user.campus))
        .map((campus) => ({
          _id: campus._id,
          name: campus.name,
        })),
    })).filter((institution) => institution.campuses.length > 0);
    return res.json({
      institutions: scopedInstitutions,
      categories: BROADCAST_CATEGORIES,
      audiences: BROADCAST_AUDIENCES.filter((audience) =>
        ["all_users", "students", "verified_students", "institution", "campus"].includes(audience)
      ),
    });
  } catch (error) {
    console.error("Broadcast options could not be loaded:", error.message);
    return res.status(500).json({ message: "We couldn't load broadcast options." });
  }
};

export const getBroadcastAudienceCount = async (req, res) => {
  try {
    const audience = normalizeAudience({
      type: req.query.type,
      institution: req.query.institution,
      campus: req.query.campus,
    });
    await validateAudienceReference(audience);
    const recipientCount = await User.countDocuments(buildAudienceFilter(audience, {
      institution: req.user.institution,
      campus: req.user.campus,
    }));
    return res.json({ recipientCount });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      message: error.statusCode
        ? error.message
        : "We couldn't count the selected audience.",
    });
  }
};

export const createBroadcast = async (req, res) => {
  let broadcast;
  let claimed = false;
  try {
    const idempotencyKey = req.get("Idempotency-Key");
    if (
      typeof idempotencyKey !== "string" ||
      !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)
    ) {
      return res.status(400).json({
        message: "A valid Idempotency-Key header is required.",
      });
    }

    const normalized = normalizeBroadcastInput(req.body);
    broadcast = await findExistingBroadcast(req.user._id, idempotencyKey);
    if (broadcast) {
      const existingResponse = await retryExistingBroadcast(
        req,
        res,
        broadcast,
        normalized,
      );
      if (existingResponse) return existingResponse;
    } else {
      if (!consumeBroadcastRateLimit(req.user._id)) {
        return res.status(429).json({
          message: "Broadcast rate limit reached. Please wait before sending another announcement.",
        });
      }
      await validateAudienceReference(normalized.audience);
      const users = await User.find(buildAudienceFilter(normalized.audience, {
        institution: req.user.institution,
        campus: req.user.campus,
      }))
        .select("_id")
        .sort({ _id: 1 })
        .limit(MAX_BROADCAST_RECIPIENTS + 1)
        .lean();
      if (users.length > MAX_BROADCAST_RECIPIENTS) {
        return res.status(413).json({
          message: `This audience exceeds the ${MAX_BROADCAST_RECIPIENTS.toLocaleString()} recipient limit.`,
        });
      }
      if (users.length === 0) {
        return res.status(400).json({
          message: "There are no users in the selected audience.",
        });
      }

      try {
        broadcast = await Broadcast.create({
          createdBy: req.user._id,
          idempotencyKey,
          requestHash: normalized.requestHash,
          title: normalized.title,
          message: normalized.message,
          category: normalized.category,
          audience: normalized.audience,
          recipientIds: users.map(({ _id }) => _id),
          recipientCount: users.length,
          emailRequested: normalized.sendEmail,
          emailStatus: normalized.sendEmail ? "queued" : "not_requested",
          emailRecipientCount: normalized.sendEmail ? users.length : 0,
        });
      } catch (error) {
        if (error.code !== 11000) throw error;
        broadcast = await findExistingBroadcast(req.user._id, idempotencyKey);
        if (!broadcast) throw error;
        const existingResponse = await retryExistingBroadcast(
          req,
          res,
          broadcast,
          normalized,
        );
        if (existingResponse) return existingResponse;
      }
    }

    const now = new Date();
    const processingBroadcast = await Broadcast.findOneAndUpdate(
      {
        _id: broadcast._id,
        $or: [
          { deliveryStatus: { $in: ["pending", "partial", "failed"] } },
          {
            deliveryStatus: "processing",
            lockExpiresAt: { $lte: now },
          },
        ],
      },
      {
        $set: {
          deliveryStatus: "processing",
          lockExpiresAt: new Date(now.getTime() + BROADCAST_LOCK_MS),
        },
      },
      { returnDocument: "after" },
    ).select("+recipientIds");
    if (!processingBroadcast) {
      const current = await Broadcast.findById(broadcast._id)
        .populate("createdBy", "name")
        .lean();
      return res.status(202).json({
        message: "This broadcast is already being delivered.",
        broadcast: broadcastResponse(current),
        duplicate: true,
      });
    }
    claimed = true;

    const io = req.app.get("io");
    const deliveredCount = await persistBroadcastNotifications(
      processingBroadcast,
      io,
    );
    const deliveryStatus = deliveredCount === processingBroadcast.recipientCount
      ? "delivered"
      : deliveredCount > 0
        ? "partial"
        : "failed";
    await Broadcast.updateOne(
      { _id: processingBroadcast._id },
      {
        $set: {
          deliveredRecipientCount: deliveredCount,
          deliveryStatus,
          lockExpiresAt: null,
        },
      },
    );

    if (processingBroadcast.emailRequested) {
      try {
        await queueBroadcastEmails(
          processingBroadcast,
          processingBroadcast.recipientIds,
        );
        runEmailWorkerSoon(req);
      } catch (error) {
        console.error("Broadcast email queue could not be saved:", error.code || "UNKNOWN");
        await Broadcast.updateOne(
          { _id: processingBroadcast._id },
          { $set: { emailStatus: "failed" } },
        );
      }
    }

    const savedBroadcast = await Broadcast.findById(processingBroadcast._id)
      .populate("createdBy", "name")
      .lean();
    if (deliveryStatus !== "delivered") {
      return res.status(503).json({
        message: "Some in-app notifications could not be delivered. Retry this request with the same Idempotency-Key.",
        broadcast: broadcastResponse(savedBroadcast),
      });
    }
    return res.status(201).json({
      message: "Broadcast notification saved for the selected audience.",
      broadcast: broadcastResponse(savedBroadcast),
    });
  } catch (error) {
    if (claimed && broadcast) {
      const deliveredCount = await Notification.countDocuments({
        sourceId: broadcast._id,
        type: "broadcast",
      }).catch(() => 0);
      await Broadcast.updateOne(
        { _id: broadcast._id },
        {
          $set: {
            deliveredRecipientCount: deliveredCount,
            deliveryStatus: deliveredCount > 0 ? "partial" : "failed",
            lockExpiresAt: null,
          },
        },
      ).catch(() => undefined);
    }
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    console.error("Broadcast delivery failed:", error.code || "UNKNOWN");
    return res.status(500).json({
      message: "We couldn't complete this broadcast. Retry with the same Idempotency-Key.",
    });
  }
};

export const getBroadcastHistory = async (req, res) => {
  try {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 50
    ) {
      return res.status(400).json({ message: "Invalid broadcast history filters." });
    }
    const historyFilter = { createdBy: req.user._id };
    const [broadcasts, total] = await Promise.all([
      Broadcast.find(historyFilter)
        .populate("createdBy", "name")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Broadcast.countDocuments(historyFilter),
    ]);
    return res.json({
      broadcasts: broadcasts.map(broadcastResponse),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Broadcast history could not be loaded:", error.message);
    return res.status(500).json({ message: "We couldn't load broadcast history." });
  }
};
