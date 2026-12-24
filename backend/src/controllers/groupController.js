import Group from "../models/Group.js";
import User from "../models/User.js";
import GroupMessage from "../models/GroupMessage.js";
import cloudinary from "../config/cloudinary.js";
import {
  createPrivateImageAccessUrl,
  uploadImageBuffer,
} from "../services/cloudinaryImageUpload.js";
import {
  canAccessGroup,
  groupVisibilityFilter,
  isGroupMember,
} from "../services/groupAccess.js";
import { PUBLIC_PROFILE_FIELDS } from "../services/publicProfileProjection.js";

export const createGroup = async (req, res) => {
  let uploadedImage;
  try {
    const { name, description, image, isPrivate } = req.body;

    if (!name) {
      return res.status(400).json({
        message: "Group name is required",
      });
    }

    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    if (!user.institution || !user.campus) {
      return res.status(400).json({
        message: "Your account is not linked to an institution and campus",
      });
    }

    if (req.file) {
      uploadedImage = await uploadImageBuffer(req.file, "campus-connect/groups");
    }

    let group;
    try {
      group = await Group.create({
        name,
        description: description || "",
        image: uploadedImage?.url || image || "",
        ...(uploadedImage ? { imagePublicId: uploadedImage.publicId } : {}),
        institution: user.institution,
        campus: user.campus,
        creator: user._id,
        isPrivate: isPrivate === true || isPrivate === "true",
        members: [{ user: user._id, role: "OWNER" }],
      });
    } catch (error) {
      if (uploadedImage?.publicId) {
        await cloudinary.uploader.destroy(uploadedImage.publicId, { resource_type: "image" });
      }
      throw error;
    }

    res.status(201).json({
      message: "Group created successfully",
      group,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    console.error("Create group error:", error.message);
    res.status(500).json({
      message: "Failed to create group",
    });
  }
};

export const getGroups = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    if (!user.institution || !user.campus) {
      return res.status(400).json({
        message: "Your account is not linked to an institution and campus",
      });
    }

    const groups = await Group.find(groupVisibilityFilter(user))
      .populate("creator", PUBLIC_PROFILE_FIELDS)
      .populate("members.user", PUBLIC_PROFILE_FIELDS)
      .sort({ createdAt: -1 });

    res.json({
      count: groups.length,
      groups,
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch groups",
      error: error.message,
    });
  }
};

export const getGroupById = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    if (!user.institution || !user.campus) {
      return res.status(400).json({
        message: "Your account is not linked to an institution and campus",
      });
    }

    const group = await Group.findById(req.params.id)
      .populate("creator", PUBLIC_PROFILE_FIELDS)
      .populate("members.user", PUBLIC_PROFILE_FIELDS);

    if (!group) {
      return res.status(404).json({
        message: "Group not found",
      });
    }

    if (!canAccessGroup(group, user)) {
      return res.status(403).json({
        message: "You cannot access this group",
      });
    }

    res.json({
      group,
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch group",
      error: error.message,
    });
  }
};

export const joinGroup = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    const group = await Group.findById(req.params.id);

    if (!group) {
      return res.status(404).json({
        message: "Group not found",
      });
    }

    if (
      group.institution.toString() !== user.institution.toString() ||
      group.campus.toString() !== user.campus.toString()
    ) {
      return res.status(403).json({
        message: "You cannot join a group from another campus",
      });
    }

    if (group.status !== "ACTIVE") {
      return res.status(403).json({
        message: "This group is currently suspended",
      });
    }

    const alreadyMember = isGroupMember(group, user._id);

    if (alreadyMember) {
      return res.status(400).json({
        message: "You are already a member of this group",
      });
    }

    if (group.isPrivate) {
      return res.status(403).json({
        message: "Private groups require an invitation from a group member.",
      });
    }

    group.members.push({
      user: user._id,
      role: "MEMBER",
    });

    await group.save();

    res.json({
      message: "Joined group successfully",
      groupId: group._id,
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to join group",
      error: error.message,
    });
  }
};

export const leaveGroup = async (req, res) => {
  try {
    const group = await Group.findById(req.params.id);

    if (!group) {
      return res.status(404).json({
        message: "Group not found",
      });
    }

    const member = group.members.find(
      (member) => member.user.toString() === req.user._id.toString(),
    );

    if (!member) {
      return res.status(400).json({
        message: "You are not a member of this group",
      });
    }

    if (member.role === "OWNER") {
      return res.status(400).json({
        message: "Owner cannot leave the group. Transfer ownership first.",
      });
    }

    group.members = group.members.filter(
      (member) => member.user.toString() !== req.user._id.toString(),
    );

    await group.save();

    res.json({
      message: "Left group successfully",
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to leave group",
      error: error.message,
    });
  }
};

export const appointAdmin = async (req, res) => {
  try {
    const { userId } = req.body;

    const group = await Group.findById(req.params.id);

    if (!group) {
      return res.status(404).json({
        message: "Group not found",
      });
    }

    const owner = group.members.find(
      (member) => member.user.toString() === req.user._id.toString(),
    );

    if (!owner || owner.role !== "OWNER") {
      return res.status(403).json({
        message: "Only the owner can appoint admins",
      });
    }

    const member = group.members.find(
      (member) => member.user.toString() === userId,
    );

    if (!member) {
      return res.status(404).json({
        message: "User is not a member of this group",
      });
    }

    if (member.role === "OWNER") {
      return res.status(400).json({
        message: "Owner is already the highest role",
      });
    }

    member.role = "ADMIN";

    await group.save();

    res.json({
      message: "Admin appointed successfully",
      group,
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to appoint admin",
      error: error.message,
    });
  }
};

export const removeAdmin = async (req, res) => {
  try {
    const { userId } = req.body;

    const group = await Group.findById(req.params.id);

    if (!group) {
      return res.status(404).json({
        message: "Group not found",
      });
    }

    const owner = group.members.find(
      (member) => member.user.toString() === req.user._id.toString(),
    );

    if (!owner || owner.role !== "OWNER") {
      return res.status(403).json({
        message: "Only the owner can remove admins",
      });
    }

    const member = group.members.find(
      (member) => member.user.toString() === userId,
    );

    if (!member) {
      return res.status(404).json({
        message: "User is not a member of this group",
      });
    }

    if (member.role !== "ADMIN") {
      return res.status(400).json({
        message: "This user is not an admin",
      });
    }

    member.role = "MEMBER";

    await group.save();

    res.json({
      message: "Admin role removed successfully",
      group,
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to remove admin",
      error: error.message,
    });
  }
};

export const removeMember = async (req, res) => {
  try {
    const { userId } = req.body;

    const group = await Group.findById(req.params.id);

    if (!group) {
      return res.status(404).json({
        message: "Group not found",
      });
    }

    const requester = group.members.find(
      (member) => member.user.toString() === req.user._id.toString(),
    );

    if (!requester || !["OWNER", "ADMIN", "MODERATOR"].includes(requester.role)) {
      return res.status(403).json({
        message: "Only owners and admins can remove members",
      });
    }

    const target = group.members.find(
      (member) => member.user.toString() === userId,
    );

    if (!target) {
      return res.status(404).json({
        message: "User is not a member of this group",
      });
    }

    if (target.role === "OWNER") {
      return res.status(400).json({
        message: "The owner cannot be removed",
      });
    }

    if (target.role === "ADMIN" && requester.role !== "OWNER") {
      return res.status(403).json({
        message: "Only the owner can remove an admin",
      });
    }

    group.members = group.members.filter(
      (member) => member.user.toString() !== userId,
    );

    await group.save();

    res.json({
      message: "Member removed successfully",
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to remove member",
      error: error.message,
    });
  }
};

export const transferOwnership = async (req, res) => {
  try {
    const { newOwnerId } = req.body;

    if (!newOwnerId) {
      return res.status(400).json({
        message: "New owner ID is required",
      });
    }

    const group = await Group.findById(req.params.id);

    if (!group) {
      return res.status(404).json({
        message: "Group not found",
      });
    }

    const currentOwner = group.members.find(
      (member) => member.user.toString() === req.user._id.toString(),
    );

    if (!currentOwner || currentOwner.role !== "OWNER") {
      return res.status(403).json({
        message: "Only the current owner can transfer ownership",
      });
    }

    const newOwner = group.members.find(
      (member) => member.user.toString() === newOwnerId,
    );

    if (!newOwner) {
      return res.status(404).json({
        message: "New owner must already be a group member",
      });
    }

    if (newOwner.user.toString() === req.user._id.toString()) {
      return res.status(400).json({
        message: "You are already the owner",
      });
    }

    currentOwner.role = "MEMBER";
    newOwner.role = "OWNER";

    group.creator = newOwner.user;

    await group.save();

    res.json({
      message: "Group ownership transferred successfully",
      group,
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to transfer ownership",
      error: error.message,
    });
  }
};

export const getGroupMessages = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    const group = await Group.findById(req.params.id);

    if (!group) {
      return res.status(404).json({
        message: "Group not found",
      });
    }

    if (!canAccessGroup(group, user) || !isGroupMember(group, user._id)) {
      return res.status(403).json({
        message: "You cannot access this group's messages",
      });
    }

    const page = Math.max(parseInt(req.query.page) || 1, 1);

    const limit = Math.min(Math.max(parseInt(req.query.limit) || 30, 1), 100);

    const skip = (page - 1) * limit;

    const messages = await GroupMessage.find({
      group: group._id,
    })
      .select("group sender message messageType imagePublicId imageFormat imageDeliveryType createdAt")
      .populate("sender", PUBLIC_PROFILE_FIELDS)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const total = await GroupMessage.countDocuments({
      group: group._id,
    });

    res.json({
      groupId: group._id,
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
      messages: messages.map((message) => {
        const safeMessage = { ...message };
        safeMessage.message = message.messageType === "IMAGE" &&
          message.imageDeliveryType === "authenticated" && message.imagePublicId
          ? createPrivateImageAccessUrl(message.imagePublicId, message.imageFormat)
          : message.message;
        delete safeMessage.imagePublicId;
        delete safeMessage.imageFormat;
        delete safeMessage.imageDeliveryType;
        return safeMessage;
      }),
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch group messages",
    });
  }
};

export const deleteGroupMessage = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    const message = await GroupMessage.findById(req.params.messageId);

    if (!message) {
      return res.status(404).json({
        message: "Message not found",
      });
    }

    const group = await Group.findById(message.group);

    if (!group) {
      return res.status(404).json({
        message: "Group not found",
      });
    }

    if (!canAccessGroup(group, user)) {
      return res.status(403).json({ message: "You cannot access this group" });
    }

    const member = group.members.find(
      (item) => String(item.user?._id || item.user) === String(user._id),
    );

    if (!member) {
      return res.status(403).json({
        message: "You are not a member of this group",
      });
    }

    const isOwnerOrAdmin = member.role === "OWNER" || member.role === "ADMIN";

    const isMessageOwner = message.sender.toString() === user._id.toString();

    if (!isMessageOwner && !isOwnerOrAdmin) {
      return res.status(403).json({
        message: "You can only delete your own messages",
      });
    }

    await GroupMessage.findByIdAndDelete(message._id);

    const io = req.app.get("io");

    io.to(`group:${group._id}`).emit("group:message-deleted", {
      messageId: message._id,
      groupId: group._id,
    });

    res.json({
      message: "Group message deleted successfully",
      messageId: message._id,
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to delete group message",
      error: error.message,
    });
  }
};

export const sendGroupImage = async (req, res) => {
  let uploadedImage;
  let persisted = false;
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    const group = await Group.findById(req.params.id);

    if (!group) {
      return res.status(404).json({
        message: "Group not found",
      });
    }

    if (!canAccessGroup(group, user) || !isGroupMember(group, user._id)) {
      return res.status(403).json({
        message: "You cannot access this group's messages",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        message: "Please upload an image",
      });
    }

    uploadedImage = await uploadImageBuffer(
      req.file,
      "campus-connect/group-messages",
      { privateAsset: true },
    );

    const newMessage = await GroupMessage.create({
      group: group._id,
      sender: user._id,
      message: uploadedImage.url,
      messageType: "IMAGE",
      imagePublicId: uploadedImage.publicId,
      imageFormat: uploadedImage.format,
      imageDeliveryType: "authenticated",
    });
    persisted = true;

    const populatedMessage = await GroupMessage.findById(
      newMessage._id,
    )
      .select("+imagePublicId +imageFormat +imageDeliveryType")
      .populate("sender", PUBLIC_PROFILE_FIELDS);
    const responseMessage = populatedMessage.toObject();
    responseMessage.message = responseMessage.imageDeliveryType === "authenticated"
      ? createPrivateImageAccessUrl(responseMessage.imagePublicId, responseMessage.imageFormat)
      : "";
    delete responseMessage.imagePublicId;
    delete responseMessage.imageFormat;
    delete responseMessage.imageDeliveryType;

    const io = req.app.get("io");

    io.to(`group:${group._id}`).emit("group:message", {
      message: responseMessage,
    });

    res.status(201).json({
      message: "Image sent successfully",
      groupMessage: responseMessage,
    });
  } catch (error) {
    if (uploadedImage?.publicId && !persisted) {
      await cloudinary.uploader.destroy(uploadedImage.publicId, { resource_type: "image" });
    }
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    console.error("Send group image error:", error.message);
    res.status(500).json({
      message: "Failed to send image",
    });
  }
};
