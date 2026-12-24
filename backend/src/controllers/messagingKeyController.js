import mongoose from "mongoose";
import MessagingDevice from "../models/MessagingDevice.js";
import Conversation from "../models/Conversation.js";

const publicKeyPattern = /^[A-Za-z0-9+/]{43}=$/;

export const registerMessagingDevice = async (req, res) => {
  try {
    const { deviceId, publicKey } = req.body || {};
    if (typeof deviceId !== "string" ||
        !/^[A-Za-z0-9._-]{8,100}$/.test(deviceId)) {
      return res.status(400).json({ message: "A valid device identifier is required." });
    }
    if (typeof publicKey !== "string" || !publicKeyPattern.test(publicKey)) {
      return res.status(400).json({ message: "A valid X25519 public key is required." });
    }

    const existing = await MessagingDevice.findOne({ user: req.user._id, deviceId });
    if (existing) {
      if (existing.publicKey !== publicKey) {
        return res.status(409).json({
          message: "This device key changed. Register a new device and verify its fingerprint; existing keys were not replaced.",
          keyChanged: true,
        });
      }
      if (!existing.active) {
        return res.status(409).json({
          message: "This device was revoked. Register a new device to continue.",
        });
      }
      existing.lastSeenAt = new Date();
      await existing.save();
      return res.status(200).json({
        device: {
          id: String(existing._id),
          deviceId: existing.deviceId,
          publicKey: existing.publicKey,
          active: existing.active,
          createdAt: existing.createdAt,
          lastSeenAt: existing.lastSeenAt,
        },
      });
    }

    let device;
    try {
      device = await MessagingDevice.create({
        user: req.user._id,
        deviceId,
        publicKey,
        active: true,
        lastSeenAt: new Date(),
      });
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({ message: "This messaging device is already registered." });
      }
      throw error;
    }

    return res.status(200).json({
      device: {
        id: String(device._id),
        deviceId: device.deviceId,
        publicKey: device.publicKey,
        active: device.active,
        createdAt: device.createdAt,
        lastSeenAt: device.lastSeenAt,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "This messaging device is already registered." });
    }
    return res.status(500).json({ message: "Could not register this messaging device." });
  }
};

export const getMyMessagingDevices = async (req, res) => {
  try {
    const devices = await MessagingDevice.find({ user: req.user._id })
      .select("deviceId publicKey active createdAt lastSeenAt")
      .sort({ createdAt: -1 })
      .lean();
    return res.json({
      devices: devices.map((device) => ({
        deviceId: device.deviceId,
        publicKey: device.publicKey,
        active: device.active,
        createdAt: device.createdAt,
        lastSeenAt: device.lastSeenAt,
      })),
    });
  } catch {
    return res.status(500).json({ message: "Could not load messaging devices." });
  }
};

export const revokeMessagingDevice = async (req, res) => {
  try {
    const device = await MessagingDevice.findOneAndUpdate(
      { user: req.user._id, deviceId: req.params.deviceId },
      { $set: { active: false, lastSeenAt: new Date() } },
      { new: true },
    );
    if (!device) return res.status(404).json({ message: "Messaging device not found." });
    return res.json({ message: "Messaging device revoked." });
  } catch {
    return res.status(500).json({ message: "Could not revoke this messaging device." });
  }
};

export const getConversationMessagingKeys = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.conversationId)) {
      return res.status(400).json({ message: "Invalid conversation identifier." });
    }
    const conversation = await Conversation.findById(req.params.conversationId);
    if (!conversation ||
        !conversation.participants.some((participant) =>
          participant.toString() === req.user._id.toString())) {
      return res.status(403).json({ message: "Messaging keys are unavailable for this conversation." });
    }

    const devices = await MessagingDevice.find({
      user: { $in: conversation.participants },
      active: true,
    })
      .select("user deviceId publicKey createdAt lastSeenAt")
      .lean();

    if (devices.length) {
      await Conversation.findByIdAndUpdate(conversation._id, {
        $set: {
          encryptionMode: "E2EE",
          e2eeEnabledAt: conversation.e2eeEnabledAt || new Date(),
        },
      });
    }

    return res.json({
      conversationId: String(conversation._id),
      devices: devices.map((device) => ({
        userId: String(device.user),
        deviceId: device.deviceId,
        publicKey: device.publicKey,
        registeredAt: device.createdAt,
      })),
    });
  } catch {
    return res.status(500).json({ message: "Could not load messaging keys." });
  }
};
