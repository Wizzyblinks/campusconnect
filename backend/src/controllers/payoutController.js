import mongoose from "mongoose";
import User from "../models/User.js";
import Payout from "../models/Payout.js";
import Order from "../models/Order.js";
import { listNigerianBanks, saveSellerPayoutAccount } from "../services/payoutService.js";

export const getBanks = async (req, res) => {
  try { res.json({ banks: await listNigerianBanks() }); } catch (error) { res.status(error.statusCode || 502).json({ message: error.message }); }
};

export const savePayoutAccount = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    const payoutAccount = await saveSellerPayoutAccount(user, req.body);
    res.json({ message: "Payout account verified and saved", payoutAccount });
  } catch (error) { res.status(error.statusCode || 400).json({ message: error.message }); }
};

export const getMyPayouts = async (req, res) => {
  const payouts = await Payout.find({ seller: req.user._id }).populate("order", "totalAmount sellerPayoutAmount status").sort({ createdAt: -1 });
  res.json({ payouts });
};

export const completeManualPayout = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "Invalid payout ID." });
  }
  const institution = req.user?.institution?._id || req.user?.institution;
  const campus = req.user?.campus?._id || req.user?.campus;
  if (!mongoose.isValidObjectId(institution) || !mongoose.isValidObjectId(campus)) {
    return res.status(403).json({ message: "Campus-scoped administrator access is required." });
  }
  const externalTransferReference = typeof req.body?.externalTransferReference === "string"
    ? req.body.externalTransferReference.trim()
    : "";
  if (!externalTransferReference || externalTransferReference.length > 160) {
    return res.status(400).json({ message: "Enter the completed bank transfer reference (up to 160 characters)." });
  }

  try {
    const payout = await Payout.findOne({
      _id: req.params.id,
      provider: "MANUAL",
      status: "PENDING_MANUAL",
    });
    if (!payout) return res.status(404).json({ message: "Pending manual payout not found." });

    const sellerInScope = await User.exists({
      _id: payout.seller,
      institution,
      campus,
    });
    if (!sellerInScope) return res.status(404).json({ message: "Pending manual payout not found." });

    const order = await Order.findOne({
      _id: payout.order,
      seller: payout.seller,
      status: "COMPLETED",
      sellerPayoutStatus: "ELIGIBLE",
    });
    if (!order) return res.status(409).json({ message: "The order is not eligible for payout." });

    const completedAt = new Date();
    const updatedPayout = await Payout.findOneAndUpdate(
      {
        _id: payout._id,
        seller: payout.seller,
        status: "PENDING_MANUAL",
        provider: "MANUAL",
      },
      {
        $set: {
          status: "SUCCESS",
          externalTransferReference,
          processedBy: req.user._id,
          processedAt: completedAt,
          failureReason: "",
        },
      },
      { new: true },
    );
    if (!updatedPayout) return res.status(409).json({ message: "This payout has already been processed." });

    const updatedOrder = await Order.findOneAndUpdate(
      {
        _id: order._id,
        seller: payout.seller,
        sellerPayoutStatus: "ELIGIBLE",
        status: "COMPLETED",
      },
      { $set: { sellerPayoutStatus: "RELEASED" } },
      { new: true },
    );
    if (!updatedOrder) {
      return res.json({
        message: "The transfer was recorded, but the order payout state changed and requires administrative review.",
        payout: updatedPayout,
      });
    }

    return res.json({ message: "Manual payout recorded.", payout: updatedPayout, order: updatedOrder });
  } catch (error) {
    console.error("Manual payout completion failed:", error.message);
    return res.status(500).json({ message: "Failed to record manual payout." });
  }
};
