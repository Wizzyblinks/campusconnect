import { randomUUID } from "node:crypto";
import path from "node:path";
import mongoose from "mongoose";
import cloudinary, { isCloudinaryConfigured } from "../config/cloudinary.js";
import StudyActivity from "../models/StudyActivity.js";
import StudyConversation from "../models/StudyConversation.js";
import StudyReport from "../models/StudyReport.js";
import StudyResource from "../models/StudyResource.js";
import { extractStudyDocumentText, retrieveRelevantDocumentText, validateStudyDocument } from "../services/studyDocumentService.js";
import { uploadBufferToCloudinary } from "../services/cloudinaryUpload.js";
import { StudyAIError, createStudyAIService } from "../services/studyAiService.js";

const studyAI = createStudyAIService();
const allowedCategories = StudyResource.schema.path("category").enumValues;
const allowedReportReasons = StudyReport.schema.path("reason").enumValues;
const allowedReportStatuses = StudyReport.schema.path("status").enumValues;

const userId = (user) => String(user?._id || "");
const institutionId = (user) => user?.institution?._id || user?.institution;
const campusId = (user) => user?.campus?._id || user?.campus;
const validId = (id) => mongoose.isValidObjectId(id);
const escapedRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const STUDY_DOWNLOAD_TTL_SECONDS = 5 * 60;

export const createStudyResourceAccessUrl = (resource, attachment = false) => {
  const format = path.extname(resource?.fileName || "").slice(1).toLowerCase();
  if (!resource?.filePublicId || !format) {
    throw Object.assign(new Error("Study resource file is unavailable."), { statusCode: 503 });
  }
  return cloudinary.utils.private_download_url(resource.filePublicId, format, {
    resource_type: "raw",
    type: "authenticated",
    expires_at: Math.floor(Date.now() / 1000) + STUDY_DOWNLOAD_TTL_SECONDS,
    attachment,
  });
};

const serializeResource = (resource, currentUserId) => {
  const uploader = resource.uploader?.name
    ? resource.uploader
    : null;
  const hasUser = (list) => (list || []).some((id) => String(id?._id || id) === currentUserId);
  return {
    id: String(resource._id),
    title: resource.title,
    description: resource.description,
    fileName: resource.fileName,
    mimeType: resource.mimeType,
    fileSize: resource.fileSize,
    courseCode: resource.courseCode,
    courseTitle: resource.courseTitle,
    faculty: resource.faculty,
    department: resource.department,
    level: resource.level,
    semester: resource.semester,
    category: resource.category,
    uploader: uploader
      ? {
          id: String(uploader._id),
          name: uploader.name,
          username: uploader.username || "",
          avatar: uploader.profile?.avatar || "",
          isVerifiedStudent: Boolean(uploader.isVerifiedStudent),
        }
      : { id: String(resource.uploader), name: "Campus Connect student", username: "", avatar: "" },
    views: resource.views,
    downloads: resource.downloads,
    helpfulCount: resource.helpfulBy?.length || 0,
    isBookmarked: hasUser(resource.bookmarkedBy),
    isHelpful: hasUser(resource.helpfulBy),
    isHidden: Boolean(resource.isHidden),
    createdAt: resource.createdAt,
    updatedAt: resource.updatedAt,
  };
};

const campusScope = (req) => ({
  institution: institutionId(req.user),
  campus: campusId(req.user),
});

const adminCampusScope = (req) => {
  const scope = campusScope(req);
  return validId(scope.institution) && validId(scope.campus) ? scope : null;
};

const loadVisibleResource = (req, id, extra = {}) => {
  if (!validId(id)) return null;
  return StudyResource.findOne({
    _id: id,
    ...campusScope(req),
    isHidden: false,
    ...extra,
  });
};

const parsePagination = (req, res) => {
  const page = Number.parseInt(req.query.page || "1", 10);
  const limit = Number.parseInt(req.query.limit || "20", 10);
  if (!Number.isInteger(page) || page < 1 || page > 10000 || !Number.isInteger(limit) || limit < 1 || limit > 50) {
    res.status(400).json({ message: "Choose a valid page and a page size between 1 and 50." });
    return null;
  }
  return { page, limit };
};

const getListFilter = (req, mode) => {
  const filter = {
    ...campusScope(req),
    ...(mode === "mine" ? { uploader: userId(req.user) } : {}),
    ...(mode === "saved" ? { bookmarkedBy: userId(req.user) } : {}),
    ...(mode === "all" ? { isHidden: false } : {}),
  };
  if (mode !== "mine" && mode !== "saved") filter.isHidden = false;
  for (const field of ["category", "level", "semester", "faculty", "department"]) {
    const value = String(req.query[field] || "").trim();
    if (!value) continue;
    if (value.length > 120 || (field === "category" && !allowedCategories.includes(value))) {
      return { error: `Choose a valid ${field}.` };
    }
    filter[field] = field === "faculty" || field === "department"
      ? new RegExp(`^${escapedRegex(value)}$`, "i")
      : value;
  }
  const courseCode = String(req.query.courseCode || "").trim();
  if (courseCode) {
    if (courseCode.length > 32) return { error: "Course code must be 32 characters or fewer." };
    filter.courseCode = new RegExp(escapedRegex(courseCode), "i");
  }
  const query = String(req.query.q || "").trim();
  if (query) {
    if (query.length > 100) return { error: "Search terms must be 100 characters or fewer." };
    filter.$text = { $search: query };
  }
  return { filter, query };
};

const listResources = async (req, res, mode = "all") => {
  const pagination = parsePagination(req, res);
  if (!pagination) return;
  const { filter, query, error } = getListFilter(req, mode);
  if (error) return res.status(400).json({ message: error });

  const sortBy = String(req.query.sort || "recent");
  const sortOptions = {
    recent: { createdAt: -1 },
    popular: { views: -1, downloads: -1, createdAt: -1 },
    downloads: { downloads: -1, createdAt: -1 },
  };
  if (!sortOptions[sortBy]) return res.status(400).json({ message: "Choose a valid sort order." });
  const sort = query ? { score: { $meta: "textScore" }, ...sortOptions[sortBy] } : sortOptions[sortBy];
  const projection = query ? { score: { $meta: "textScore" } } : {};
  const skip = (pagination.page - 1) * pagination.limit;

  const [resources, total] = await Promise.all([
    StudyResource.find(filter, projection)
      .select("+bookmarkedBy +helpfulBy")
      .populate("uploader", "name username profile.avatar isVerifiedStudent")
      .sort(sort)
      .skip(skip)
      .limit(pagination.limit)
      .lean(),
    StudyResource.countDocuments(filter),
  ]);
  return res.json({
    resources: resources.map((resource) => serializeResource(resource, userId(req.user))),
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      pages: Math.ceil(total / pagination.limit),
    },
  });
};

export const getStudyResources = (req, res) => listResources(req, res);
export const getMyStudyResources = (req, res) => listResources(req, res, "mine");
export const getSavedStudyResources = (req, res) => listResources(req, res, "saved");

export const getRecentStudyResources = async (req, res) => {
  const activities = await StudyActivity.find({ user: userId(req.user) })
    .sort({ createdAt: -1 })
    .limit(30)
    .populate({
      path: "resource",
      match: { ...campusScope(req), isHidden: false },
      select: "+bookmarkedBy +helpfulBy",
      populate: { path: "uploader", select: "name username profile.avatar isVerifiedStudent" },
    })
    .lean();
  const seenResources = new Set();
  const resources = [];
  for (const activity of activities) {
    if (!activity.resource || seenResources.has(String(activity.resource._id))) continue;
    seenResources.add(String(activity.resource._id));
    resources.push({
      ...serializeResource(activity.resource, userId(req.user)),
      lastAction: activity.action,
      lastAccessedAt: activity.createdAt,
    });
  }
  return res.json({
    resources,
  });
};

export const uploadStudyResource = async (req, res) => {
  const file = req.file;
  const validation = validateStudyDocument(file);
  if (!validation.valid) return res.status(400).json({ message: validation.message });

  const title = String(req.body.title || "").trim();
  if (!title || title.length > 160) {
    return res.status(400).json({ message: "Add a title between 1 and 160 characters." });
  }
  const fields = {
    description: String(req.body.description || "").trim(),
    courseCode: String(req.body.courseCode || "").trim(),
    courseTitle: String(req.body.courseTitle || "").trim(),
    faculty: String(req.body.faculty || "").trim(),
    department: String(req.body.department || "").trim(),
    level: String(req.body.level || "").trim(),
    semester: String(req.body.semester || "").trim(),
    category: String(req.body.category || ""),
  };
  if (!allowedCategories.includes(fields.category)) {
    return res.status(400).json({ message: "Choose a valid resource category." });
  }
  if (
    fields.description.length > 2000 ||
    fields.courseCode.length > 32 ||
    fields.courseTitle.length > 120 ||
    fields.faculty.length > 120 ||
    fields.department.length > 120 ||
    fields.level.length > 40 ||
    fields.semester.length > 40
  ) {
    return res.status(400).json({ message: "One or more study resource details exceed the allowed length." });
  }

  let extractedText;
  try {
    extractedText = await extractStudyDocumentText(file);
  } catch (error) {
    if (Number.isInteger(error.statusCode)) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    throw error;
  }
  if (!extractedText) return res.status(422).json({ message: "The study resource contains no readable text." });
  const extension = path.extname(file.originalname).toLowerCase();
  const uploaded = await uploadBufferToCloudinary({
    buffer: file.buffer,
    folder: "campus-connect/study-centre/resources",
    resourceType: "raw",
    options: {
      public_id: `${randomUUID()}${extension}`,
      filename_override: path.basename(file.originalname).slice(0, 255),
      type: "authenticated",
    },
  });

  try {
    const resource = await StudyResource.create({
      ...fields,
      title,
      fileName: path.basename(file.originalname).slice(0, 255),
      fileUrl: uploaded.url,
      filePublicId: uploaded.publicId,
      mimeType: file.mimetype,
      fileSize: file.size,
      extractedText,
      ...campusScope(req),
      uploader: userId(req.user),
    });
    await resource.populate("uploader", "name username profile.avatar isVerifiedStudent");
    return res.status(201).json({
      message: "Study resource uploaded.",
      resource: serializeResource(resource, userId(req.user)),
    });
  } catch (error) {
    try {
      await cloudinary.uploader.destroy(uploaded.publicId, {
        resource_type: "raw",
        type: "authenticated",
      });
    } catch (cleanupError) {
      console.error("Study resource Cloudinary cleanup failed:", cleanupError.message);
    }
    throw error;
  }
};

export const getStudyResource = async (req, res) => {
  const resourceQuery = loadVisibleResource(req, req.params.id);
  if (!resourceQuery) return res.status(400).json({ message: "Study resource not found." });
  const resource = await resourceQuery.select("+bookmarkedBy +helpfulBy +filePublicId");
  if (!resource) return res.status(validId(req.params.id) ? 404 : 400).json({ message: "Study resource not found." });
  if (!isCloudinaryConfigured()) {
    return res.status(503).json({ message: "File storage is unavailable right now." });
  }
  await Promise.all([
    StudyResource.updateOne({ _id: resource._id }, { $inc: { views: 1 } }),
    StudyActivity.create({ user: userId(req.user), resource: resource._id, action: "VIEW" }),
  ]);
  await resource.populate("uploader", "name username profile.avatar isVerifiedStudent");
  return res.json({
    resource: {
      ...serializeResource(resource, userId(req.user)),
      previewUrl: createStudyResourceAccessUrl(resource),
    },
  });
};

export const getStudyResourceDownload = async (req, res) => {
  const resourceQuery = loadVisibleResource(req, req.params.id);
  if (!resourceQuery) return res.status(400).json({ message: "Study resource not found." });
  const resource = await resourceQuery.select("+filePublicId");
  if (!resource) return res.status(validId(req.params.id) ? 404 : 400).json({ message: "Study resource not found." });
  if (!isCloudinaryConfigured()) {
    return res.status(503).json({ message: "File storage is unavailable right now." });
  }
  await Promise.all([
    StudyResource.updateOne({ _id: resource._id }, { $inc: { downloads: 1 } }),
    StudyActivity.create({ user: userId(req.user), resource: resource._id, action: "DOWNLOAD" }),
  ]);
  return res.json({
    fileUrl: createStudyResourceAccessUrl(resource, true),
    fileName: resource.fileName,
  });
};

const toggleUserVote = async (req, res, field, responseKey) => {
  const resource = await loadVisibleResource(req, req.params.id);
  if (!resource) return res.status(validId(req.params.id) ? 404 : 400).json({ message: "Study resource not found." });
  const selectedField = `+${field}`;
  const current = await StudyResource.findById(resource._id).select(selectedField);
  const existing = (current[field] || []).some((id) => String(id) === userId(req.user));
  await StudyResource.updateOne(
    { _id: resource._id },
    existing
      ? { $pull: { [field]: userId(req.user) } }
      : { $addToSet: { [field]: userId(req.user) } },
  );
  const updated = await StudyResource.findById(resource._id).select(selectedField);
  return res.json({
    [responseKey]: !existing,
    ...(field === "helpfulBy" ? { helpfulCount: updated.helpfulBy.length } : {}),
  });
};

export const toggleStudyBookmark = (req, res) => toggleUserVote(req, res, "bookmarkedBy", "isBookmarked");
export const toggleStudyHelpful = (req, res) => toggleUserVote(req, res, "helpfulBy", "isHelpful");

export const reportStudyResource = async (req, res) => {
  const resource = await loadVisibleResource(req, req.params.id);
  if (!resource) return res.status(validId(req.params.id) ? 404 : 400).json({ message: "Study resource not found." });
  const reason = String(req.body.reason || "");
  const details = String(req.body.details || "").trim();
  if (!allowedReportReasons.includes(reason) || details.length > 1000) {
    return res.status(400).json({ message: "Choose a valid report reason and provide no more than 1000 detail characters." });
  }
  const pending = await StudyReport.exists({
    resource: resource._id,
    reporter: userId(req.user),
    status: "pending",
  });
  if (pending) return res.status(409).json({ message: "You already have a pending report for this resource." });
  await StudyReport.create({
    resource: resource._id,
    reporter: userId(req.user),
    reason,
    details,
  });
  return res.status(201).json({ message: "Report submitted for review." });
};

export const deleteStudyResource = async (req, res) => {
  const filter = { _id: req.params.id, ...campusScope(req) };
  if (req.user.role !== "admin") filter.uploader = userId(req.user);
  const resource = await StudyResource.findOne(filter).select("+filePublicId");
  if (!resource) return res.status(validId(req.params.id) ? 404 : 400).json({ message: "Study resource not found." });
  if (!isCloudinaryConfigured()) {
    return res.status(503).json({ message: "File storage is unavailable; the resource was not deleted." });
  }
  const result = await cloudinary.uploader.destroy(resource.filePublicId, {
    resource_type: "raw",
    type: "authenticated",
  });
  if (result?.result !== "ok" && result?.result !== "not found") {
    return res.status(502).json({ message: "The stored study file could not be deleted; the resource was not removed." });
  }
  await Promise.all([
    StudyActivity.deleteMany({ resource: resource._id }),
    StudyReport.deleteMany({ resource: resource._id }),
    resource.deleteOne(),
  ]);
  return res.json({ message: "Study resource deleted." });
};

export const getStudyReports = async (req, res) => {
  const status = String(req.query.status || "pending");
  if (!allowedReportStatuses.includes(status)) return res.status(400).json({ message: "Choose a valid report status." });
  const scope = adminCampusScope(req);
  if (!scope) return res.status(403).json({ message: "Campus-scoped administrator access is required." });
  const resourceIds = await StudyResource.distinct("_id", scope);
  const reports = await StudyReport.find({ status, resource: { $in: resourceIds } })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate("resource", "title fileName uploader")
    .populate("reporter", "name username");
  return res.json({ reports });
};

export const reviewStudyReport = async (req, res) => {
  if (!validId(req.params.reportId)) return res.status(400).json({ message: "Report not found." });
  const status = String(req.body.status || "");
  if (!["reviewed", "dismissed"].includes(status)) {
    return res.status(400).json({ message: "Choose reviewed or dismissed as the report status." });
  }
  const scope = adminCampusScope(req);
  if (!scope) return res.status(403).json({ message: "Campus-scoped administrator access is required." });
  const resourceIds = await StudyResource.distinct("_id", scope);
  const report = await StudyReport.findOneAndUpdate(
    { _id: req.params.reportId, resource: { $in: resourceIds } },
    { status, reviewedBy: userId(req.user), reviewedAt: new Date() },
    { new: true, runValidators: true },
  ).populate("resource", "title fileName uploader");
  if (!report) return res.status(404).json({ message: "Report not found." });
  return res.json({ report });
};

export const setStudyResourceVisibility = async (req, res) => {
  if (!validId(req.params.id) || typeof req.body.isHidden !== "boolean") {
    return res.status(400).json({ message: "Choose a resource and a valid visibility value." });
  }
  const scope = adminCampusScope(req);
  if (!scope) return res.status(403).json({ message: "Campus-scoped administrator access is required." });
  const resource = await StudyResource.findOneAndUpdate(
    { _id: req.params.id, ...scope },
    { isHidden: req.body.isHidden },
    { new: true, runValidators: true },
  );
  if (!resource) return res.status(404).json({ message: "Study resource not found." });
  return res.json({ resource: serializeResource(resource, userId(req.user)) });
};

export const listStudyConversations = async (req, res) => {
  const conversations = await StudyConversation.find({ user: userId(req.user) })
    .select("title lastActivityAt messages.createdAt")
    .sort({ lastActivityAt: -1 })
    .limit(50)
    .lean();
  return res.json({
    conversations: conversations.map((conversation) => ({
      id: String(conversation._id),
      title: conversation.title,
      lastActivityAt: conversation.lastActivityAt,
      messageCount: conversation.messages?.length || 0,
    })),
  });
};

export const createStudyConversation = async (req, res) => {
  const title = String(req.body.title || "New study session").trim().slice(0, 120) || "New study session";
  const conversation = await StudyConversation.create({
    user: userId(req.user),
    title,
  });
  return res.status(201).json({
    conversation: { id: String(conversation._id), title: conversation.title, messages: [] },
  });
};

export const getStudyConversation = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: "Conversation not found." });
  const conversation = await StudyConversation.findOne({
    _id: req.params.id,
    user: userId(req.user),
  }).populate("messages.resource", "title");
  if (!conversation) return res.status(404).json({ message: "Conversation not found." });
  return res.json({
    conversation: {
      id: String(conversation._id),
      title: conversation.title,
      messages: conversation.messages,
      lastActivityAt: conversation.lastActivityAt,
    },
  });
};

export const deleteStudyConversation = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: "Conversation not found." });
  const result = await StudyConversation.deleteOne({ _id: req.params.id, user: userId(req.user) });
  if (!result.deletedCount) return res.status(404).json({ message: "Conversation not found." });
  return res.json({ message: "Study session deleted." });
};

export const sendStudyMessage = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: "Conversation not found." });
  const message = String(req.body.message || "").trim();
  const mode = String(req.body.mode || "ask");
  const resourceId = req.body.resourceId ? String(req.body.resourceId) : "";
  if (!message || message.length > 4000) {
    return res.status(400).json({ message: "Write a message between 1 and 4000 characters." });
  }
  if (!["ask", "explain", "summarize", "notes", "practice", "quiz", "answer", "plan", "flashcards", "document"].includes(mode)) {
    return res.status(400).json({ message: "Choose a supported study assistant mode." });
  }
  if (resourceId && !validId(resourceId)) {
    return res.status(400).json({ message: "Choose a valid study resource." });
  }

  const conversation = await StudyConversation.findOne({
    _id: req.params.id,
    user: userId(req.user),
  });
  if (!conversation) return res.status(404).json({ message: "Conversation not found." });
  if (conversation.messages.length >= 100) {
    return res.status(409).json({ message: "This study session is full. Start a new session to continue." });
  }

  let documentContext = "";
  let attachedResource = null;
  if (resourceId) {
    attachedResource = await StudyResource.findOne({
      _id: resourceId,
      ...campusScope(req),
      isHidden: false,
    }).select("+extractedText");
    if (!attachedResource) return res.status(404).json({ message: "Study resource not found." });
    documentContext = retrieveRelevantDocumentText(attachedResource.extractedText, message);
  }
  if (mode === "document" && !attachedResource) {
    return res.status(400).json({ message: "Select a study resource for document mode." });
  }

  const userMessage = {
    role: "user",
    content: message,
    mode,
    resource: attachedResource?._id || null,
    status: "complete",
  };
  if (conversation.messages.length === 0) {
    conversation.title = message.replace(/\s+/g, " ").slice(0, 80);
  }
  conversation.messages.push(userMessage);
  conversation.lastActivityAt = new Date();
  await conversation.save();

  const previousMessages = conversation.messages
    .slice(0, -1)
    .filter((item) => item.status !== "failed")
    .map((item) => ({ role: item.role, content: item.content }));
  const assistantMessageId = new mongoose.Types.ObjectId();
  const userMessageId = String(conversation.messages.at(-1)._id);
  const abortController = new AbortController();
  const closeResponse = () => {
    if (!res.writableEnded) abortController.abort();
  };
  res.on("close", closeResponse);
  res.status(200);
  res.set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  const sendEvent = (event, data) => {
    if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  let assistantText = "";
  let generationError = null;
  try {
    for await (const delta of studyAI.stream({
      message,
      mode,
      history: previousMessages,
      documentContext,
      signal: abortController.signal,
    })) {
      assistantText += delta;
      sendEvent("delta", { text: delta });
    }
  } catch (error) {
    generationError = error instanceof StudyAIError
      ? error
      : new StudyAIError(502, "The AI provider could not complete this request. Please try again.");
  }

  try {
    if (abortController.signal.aborted) {
      conversation.messages.push({
        _id: assistantMessageId,
        role: "assistant",
        content: "Response stopped because the connection was interrupted.",
        mode,
        resource: attachedResource?._id || null,
        status: "failed",
      });
      conversation.lastActivityAt = new Date();
      await conversation.save();
      return;
    }

    if (generationError) {
      const safeError = generationError;
      conversation.messages.push({
        _id: assistantMessageId,
        role: "assistant",
        content: safeError.message,
        mode,
        resource: attachedResource?._id || null,
        status: "failed",
      });
      conversation.lastActivityAt = new Date();
      await conversation.save();
      sendEvent("error", { message: safeError.message, statusCode: safeError.statusCode });
      return res.end();
    }

    conversation.messages.push({
      _id: assistantMessageId,
      role: "assistant",
      content: assistantText,
      mode,
      resource: attachedResource?._id || null,
      status: "complete",
    });
    conversation.lastActivityAt = new Date();
    await conversation.save();
    sendEvent("done", {
      conversationId: String(conversation._id),
      userMessageId,
      assistantMessageId: String(assistantMessageId),
      title: conversation.title,
    });
    return res.end();
  } finally {
    res.off("close", closeResponse);
  }
};
