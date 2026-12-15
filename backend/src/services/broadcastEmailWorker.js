import Broadcast from "../models/Broadcast.js";
import BroadcastEmailDelivery from "../models/BroadcastEmailDelivery.js";
import {
  getFrontendLoginUrl,
  sendBroadcastEmail,
} from "./emailService.js";

const MAX_EMAIL_ATTEMPTS = 3;
const EMAIL_WORKER_INTERVAL_MS = 10000;
const EMAIL_CLAIM_TIMEOUT_MS = 5 * 60 * 1000;

const updateBroadcastEmailSummary = async (broadcastId) => {
  const [total, sent, failed, sending, pending, retryableFailed] =
    await Promise.all([
      BroadcastEmailDelivery.countDocuments({ broadcast: broadcastId }),
      BroadcastEmailDelivery.countDocuments({ broadcast: broadcastId, status: "sent" }),
      BroadcastEmailDelivery.countDocuments({ broadcast: broadcastId, status: "failed" }),
      BroadcastEmailDelivery.countDocuments({ broadcast: broadcastId, status: "sending" }),
      BroadcastEmailDelivery.countDocuments({ broadcast: broadcastId, status: "pending" }),
      BroadcastEmailDelivery.countDocuments({
        broadcast: broadcastId,
        status: "failed",
        attempts: { $lt: MAX_EMAIL_ATTEMPTS },
      }),
    ]);

  if (!total) return;
  const emailStatus = sent === total
    ? "delivered"
    : sending > 0
      ? "sending"
      : pending > 0 || retryableFailed > 0
        ? "queued"
        : sent > 0
          ? "partial"
          : "failed";
  await Broadcast.updateOne(
    { _id: broadcastId },
    {
      $set: {
        emailStatus,
        emailRecipientCount: total,
        emailSentCount: sent,
        emailFailedCount: failed,
      },
    },
  );
};

const safeErrorCode = (error) =>
  typeof error?.code === "string" && /^[A-Z0-9_-]{1,32}$/.test(error.code)
    ? error.code
    : "UNKNOWN";

export const processBroadcastEmailBatch = async (limit = 10) => {
  const batchLimit = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 50) : 10;
  let processed = 0;
  const expiredClaims = await BroadcastEmailDelivery.find({
    status: "sending",
    attempts: { $gte: MAX_EMAIL_ATTEMPTS },
    nextAttemptAt: { $lte: new Date() },
  })
    .select("broadcast")
    .lean();
  await BroadcastEmailDelivery.updateMany(
    {
      status: "sending",
      attempts: { $gte: MAX_EMAIL_ATTEMPTS },
      nextAttemptAt: { $lte: new Date() },
    },
    { $set: { status: "failed", errorCode: "EMAIL_ATTEMPTS_EXHAUSTED" } },
  );
  for (const { broadcast } of expiredClaims) {
    await updateBroadcastEmailSummary(broadcast);
  }

  while (processed < batchLimit) {
    const now = new Date();
    const delivery = await BroadcastEmailDelivery.findOneAndUpdate(
      {
        attempts: { $lt: MAX_EMAIL_ATTEMPTS },
        $or: [
          { status: "pending", nextAttemptAt: { $lte: now } },
          { status: "failed", nextAttemptAt: { $lte: now } },
          { status: "sending", nextAttemptAt: { $lte: now } },
        ],
      },
      {
        $set: {
          status: "sending",
          nextAttemptAt: new Date(now.getTime() + EMAIL_CLAIM_TIMEOUT_MS),
          errorCode: "",
        },
        $inc: { attempts: 1 },
      },
      { sort: { createdAt: 1 }, returnDocument: "after" },
    )
      .populate("broadcast", "title message category")
      .populate("recipient", "email")
      .lean();

    if (!delivery) break;
    processed += 1;
    const recipientEmail = delivery.recipient?.email;
    const broadcast = delivery.broadcast;
    if (!recipientEmail || !broadcast) {
      await BroadcastEmailDelivery.updateOne(
        { _id: delivery._id },
        {
          $set: {
            status: "failed",
            errorCode: "EMAIL_RECIPIENT_UNAVAILABLE",
            nextAttemptAt: new Date(Date.now() + 60_000),
          },
        },
      );
      if (delivery.broadcast?._id) {
        await updateBroadcastEmailSummary(delivery.broadcast._id);
      }
      continue;
    }

    try {
      const { id } = await sendBroadcastEmail({
        to: recipientEmail,
        title: broadcast.title,
        message: broadcast.message,
        category: broadcast.category,
        loginUrl: getFrontendLoginUrl().toString(),
        idempotencyKey: `campus-broadcast-${delivery.broadcast._id}-${delivery.recipient._id}`,
      });
      await BroadcastEmailDelivery.updateOne(
        { _id: delivery._id },
        {
          $set: {
            status: "sent",
            providerMessageId: id,
            sentAt: new Date(),
            errorCode: "",
          },
        },
      );
    } catch (error) {
      const retryDelayMs = Math.min(60_000 * 2 ** (delivery.attempts - 1), 15 * 60_000);
      await BroadcastEmailDelivery.updateOne(
        { _id: delivery._id },
        {
          $set: {
            status: "failed",
            errorCode: safeErrorCode(error),
            nextAttemptAt: new Date(Date.now() + retryDelayMs),
          },
        },
      );
    }
    await updateBroadcastEmailSummary(delivery.broadcast._id);
  }

  return processed;
};

export const startBroadcastEmailWorker = () => {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await processBroadcastEmailBatch();
    } catch (error) {
      console.error("Broadcast email queue processing failed:", safeErrorCode(error));
    } finally {
      running = false;
    }
  };
  void run();
  return setInterval(run, EMAIL_WORKER_INTERVAL_MS);
};
