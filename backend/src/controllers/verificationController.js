import Verification from "../models/Verification.js";
import User from "../models/User.js";
import Institution from "../models/Institution.js";
import { uploadBufferToCloudinary } from "../services/cloudinaryUpload.js";
import cloudinary from "../config/cloudinary.js";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { runVerificationInspections } from "../services/verificationInspection.js";
import {
  applyVerificationDecision,
  verificationReviewRequiresReason,
  verificationReviewStatuses,
} from "../services/verificationReview.js";
import { validateVerificationImage } from "../services/documentFileValidation.js";
import { safelyCreateNotification } from "../services/notificationService.js";
import {
  resolveVerificationPlace,
  VerificationPlaceError,
} from "../services/verificationPlace.js";

const normalizeComparison = (value) => String(value || "")
  .trim()
  .toLocaleLowerCase()
  .replace(/[^a-z0-9]+/gi, "");

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const verificationAdminScope = (user) => {
  const scopes = [];
  if (user.institution && user.campus) {
    scopes.push({ institution: user.institution, campus: user.campus });
  }
  if (user.institution) {
    scopes.push({
      institution: user.institution,
      campus: null,
      institutionName: { $ne: "" },
      campusName: { $ne: "" },
    });
  }
  scopes.push({
    institution: null,
    campus: null,
    institutionName: { $ne: "" },
    campusName: { $ne: "" },
  });
  return { $or: scopes };
};

export const verificationMatchesAdminScope = (verification, user) =>
  verificationAdminScope(user).$or.some((scope) =>
    Object.entries(scope).every(([field, expected]) => {
      const actual = verification[field];
      if (expected && typeof expected === "object" &&
          Object.prototype.hasOwnProperty.call(expected, "$ne")) {
        return String(actual || "") !== String(expected.$ne);
      }
      if (expected === null) return actual == null;
      return String(actual || "") === String(expected);
    }),
  );

export const buildVerificationListFilter = (status, user) => {
  const filter = verificationAdminScope(user);
  if (status === "pending") {
    filter.status = { $in: ["pending", "manual_review", "clarification_required"] };
  } else if (status !== "all") {
    filter.status = status;
  }
  return filter;
};

export const canResubmitVerification = (status) =>
  ["rejected", "clarification_required", "revoked"].includes(status);

const notifyVerificationAdmins = async ({ verification, student, io }) => {
  const admins = await User.find({
    role: "admin",
    isRestricted: { $ne: true },
  }).select("_id institution campus").lean();
  const recipients = admins.filter((admin) => verificationMatchesAdminScope(verification, admin));
  await Promise.all(recipients.map((admin) => safelyCreateNotification({
    io,
    recipient: admin._id,
    actor: student._id,
    type: "verification",
    category: "Platform Update",
    title: "New student verification application",
    message: `${verification.submittedName} submitted a student verification application for ${verification.institutionName}, ${verification.campusName}.`,
    targetType: "verification_admin",
    targetId: verification._id,
    sourceId: verification._id,
  })));
};

export const compareVerificationFields = ({ submitted, extracted, institutionName }) => {
  const comparisons = {};
  const findings = [];
  for (const field of ["name", "registrationNumber", "institution", "programme", "department", "faculty", "level"]) {
    const expected = submitted[field];
    const actual = extracted[field];
    const isPresent = Boolean(String(actual || "").trim());
    comparisons[field] = isPresent ? "match" : "missing";
    if (!isPresent) {
      findings.push(`${field === "registrationNumber" ? "Registration number" : field[0].toUpperCase() + field.slice(1)} was not extracted from the document.`);
      continue;
    }
    if (normalizeComparison(expected) && normalizeComparison(actual) !== normalizeComparison(expected)) {
      comparisons[field] = "mismatch";
      findings.push(`${field === "registrationNumber" ? "Registration number" : field} differs from the submitted information.`);
    }
  }
  if (institutionName && !normalizeComparison(extracted.institution).includes(normalizeComparison(institutionName).slice(0, 8))) {
    comparisons.institution = comparisons.institution === "missing" ? "missing" : "mismatch";
    findings.push("The institution extracted from the document does not match the selected institution.");
  }
  return { comparisons, findings };
};

export const submitVerification = async (req, res, services = {}) => {
  const VerificationModel = services.VerificationModel || Verification;
  const InstitutionModel = services.InstitutionModel || Institution;
  const cloudinaryClient = services.cloudinaryClient || cloudinary;
  const uploadDocument = services.uploadDocument || uploadBufferToCloudinary;
  const inspectDocument = services.inspectDocument || runVerificationInspections;
  const notifyAdmins = services.notifyAdmins || notifyVerificationAdmins;
  const notifyStudent = services.notifyStudent || safelyCreateNotification;

  try {
    const {
      documentType,
      institution,
      campus,
      institutionName,
      campusName,
      registrationNumber,
      submittedName,
      programme,
      department,
      faculty,
      level,
    } = req.body;

    if (!documentType || !req.file) {
      return res.status(400).json({
        message: "Document type and document file are required",
      });
    }

    const existingVerification = await VerificationModel.findOne({
      user: req.user._id,
    }).select("+history +documentPublicId");

    if (existingVerification &&
        !canResubmitVerification(existingVerification.status)) {
      return res.status(409).json({
        message: existingVerification.status === "approved"
          ? "Your student verification is already approved."
          : "Your verification application is already submitted.",
      });
    }

    if (![submittedName, programme, department, faculty, level, registrationNumber]
      .every((value) => String(value || "").trim())) {
      return res.status(400).json({
        message: "Name, registration number, programme, department, faculty and level are required.",
      });
    }

    const fileValidation = validateVerificationImage(req.file);
    if (!fileValidation.valid) {
      return res.status(400).json({ message: fileValidation.message });
    }

    if (!["student_id", "admission_letter", "school_fee_receipt"].includes(documentType)) {
      return res.status(400).json({ message: "Invalid document type" });
    }

    const institutionId = String(institution || "").trim();
    const campusId = String(campus || "").trim();
    const requestedInstitutionName = String(institutionName || "").trim();
    if (requestedInstitutionName.length > 160 || String(campusName || "").trim().length > 160) {
      return res.status(400).json({ message: "University and campus names must be 160 characters or fewer." });
    }
    if (institutionId && !mongoose.isValidObjectId(institutionId)) {
      return res.status(400).json({ message: "Select a listed university or enter its name." });
    }
    let institutionDoc = null;
    if (institutionId) {
      institutionDoc = await InstitutionModel.findById(institutionId);
      if (!institutionDoc) {
        return res.status(404).json({ message: "Institution not found" });
      }
    } else if (requestedInstitutionName) {
      institutionDoc = await InstitutionModel.findOne({
        name: { $regex: `^${escapeRegExp(requestedInstitutionName)}$`, $options: "i" },
      });
    }
    if (institutionDoc && !institutionDoc.active) {
      return res.status(404).json({ message: "Institution not found" });
    }

    let place;
    try {
      place = resolveVerificationPlace({
        institution: institutionDoc,
        campusId,
        institutionName: requestedInstitutionName,
        campusName,
      });
    } catch (error) {
      if (!(error instanceof VerificationPlaceError)) throw error;
      return res.status(error.statusCode).json({ message: error.message });
    }

    const duplicateSubmissionHash = crypto
      .createHash("sha256")
      .update(req.file.buffer)
      .digest("hex");

    const duplicateFile = await VerificationModel.findOne({
      duplicateSubmissionHash,
      _id: { $ne: existingVerification?._id },
    }).select("_id");
    if (duplicateFile) {
      return res.status(409).json({ message: "This document has already been submitted" });
    }

    if (registrationNumber) {
      const duplicateRegistration = await VerificationModel.findOne({
        registrationNumber: String(registrationNumber).trim(),
        institution: place.institution,
        campus: place.campus,
        ...(place.institution ? {} : { institutionName: place.institutionName }),
        ...(place.campus ? {} : { campusName: place.campusName }),
        status: { $in: ["pending", "flagged", "manual_review", "approved"] },
        user: { $ne: req.user._id },
      }).select("_id");
      if (duplicateRegistration) {
        return res.status(409).json({ message: "This registration number is already associated with a verification" });
      }
    }

    const uploaded = await uploadDocument({
      buffer: req.file.buffer,
      folder: "campus-connect/private/student-verifications",
      resourceType: "image",
      options: {
        type: "authenticated",
        access_mode: "authenticated",
        overwrite: false,
      },
    });

    const submitted = {
      name: String(submittedName).trim(),
      registrationNumber: String(registrationNumber).trim(),
      institution: place.institutionName,
      programme: String(programme).trim(),
      department: String(department).trim(),
      faculty: String(faculty).trim(),
      level: String(level).trim(),
    };
    const verificationFields = {
      user: req.user._id,
      documentType,
      documentUrl: uploaded.url,
      documentPublicId: uploaded.publicId,
      documentFormat: uploaded.format,
      ...place,
      submittedName: submitted.name,
      registrationNumber: submitted.registrationNumber,
      programme: submitted.programme,
      department: submitted.department,
      faculty: submitted.faculty,
      level: submitted.level,
      duplicateSubmissionHash,
      extractedInformation: {},
      status: "pending",
      aiConfidence: null,
      rejectionReason: "",
      documentRetainUntil: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000),
      qrPayload: "",
      barcodeInspection: {
        status: "not_found",
        format: "",
        payload: "",
      },
      qrVerification: {
        status: "not_found",
        officialEndpoint: "",
        checkedAt: null,
      },
      inspection: {
        ocrStatus: "not_run",
        qrStatus: "not_found",
        officialStatus: "not_configured",
        extracted: {},
        comparisons: {},
        findings: [],
        inspectedAt: null,
      },
    };

    let verification;
    if (existingVerification) {
      const previousHistory = existingVerification.history || [];
      verificationFields.history = [
        ...previousHistory,
        {
          status: "pending",
          reason: "Application corrected and resubmitted.",
          reviewedBy: null,
          internalNote: "",
          at: new Date(),
        },
      ];
      verificationFields.reviewedBy = null;
      verificationFields.reviewedAt = null;
      verification = await VerificationModel.findByIdAndUpdate(
        existingVerification._id,
        { $set: verificationFields },
        { new: true, runValidators: true },
      ).select("+history");
      if (!verification) throw new Error("The existing verification application could not be updated.");
      if (existingVerification.documentPublicId) {
        try {
          await cloudinaryClient.uploader.destroy(existingVerification.documentPublicId, {
            resource_type: "image",
            type: "authenticated",
            invalidate: true,
          });
        } catch {
          // The replacement remains the active review record; a cleanup failure is retried by operations.
        }
      }
    } else {
      verificationFields.history = [{
        status: "pending",
        reason: "Submitted for administrator review",
        at: new Date(),
      }];
      verification = await VerificationModel.create(verificationFields);
    }

    try {
      await notifyAdmins({
        verification,
        student: req.user,
        io: req.app.get("io"),
      });
    } catch (error) {
      console.error("Verification administrator notification failed:", error.message);
    }

    await notifyStudent({
      io: req.app.get("io"),
      recipient: req.user._id,
      type: "verification",
      category: "Platform Update",
      title: "Student verification submitted",
      message: "Your student ID was submitted successfully and is awaiting administrator review.",
      targetType: "verification",
      targetId: verification._id,
      sourceId: verification._id,
    });

    let aiResult = {
      decision: "manual_review",
      confidence: 0,
      reason: "Supporting inspection is unavailable; administrator review is required.",
      extracted: {},
      findings: ["Supporting inspection is unavailable; administrator review is required."],
    };
    try {
      const {
        aiResult: inspectedAiResult,
        decodedQr,
        decodedBarcode,
        qrResult,
        findings: inspectionFindings,
      } = await inspectDocument(req.file, documentType, place.institutionName);
      aiResult = inspectedAiResult;
      const extracted = aiResult.extracted && typeof aiResult.extracted === "object"
        ? aiResult.extracted
        : {};
      const comparison = compareVerificationFields({
        submitted,
        extracted,
        institutionName: place.institutionName,
      });
      const findings = [
        ...comparison.findings,
        ...(Array.isArray(aiResult.findings) ? aiResult.findings : []),
        ...inspectionFindings,
      ].slice(0, 30);

      verification.extractedInformation = aiResult;
      verification.aiConfidence = aiResult.confidence;
      verification.qrPayload = decodedQr.status === "decoded" ? decodedQr.data : "";
      verification.barcodeInspection = {
        status: decodedBarcode.status,
        format: decodedBarcode.format || "",
        payload: decodedBarcode.status === "decoded" ? decodedBarcode.data : "",
      };
      verification.qrVerification = {
        status: decodedQr.status === "decoded" ? qrResult.status : decodedQr.status,
        officialEndpoint: qrResult.officialEndpoint || "",
        checkedAt: new Date(),
      };
      verification.inspection = {
        ocrStatus: Object.keys(extracted).length
          ? "completed"
          : process.env.GEMINI_API_KEY ? "failed" : "unavailable",
        qrStatus: decodedQr.status,
        officialStatus: qrResult.status === "unavailable" ? "pending" : "not_configured",
        extracted,
        comparisons: comparison.comparisons,
        findings,
        inspectedAt: new Date(),
      };
      await verification.save();
    } catch (error) {
      console.error("Verification supporting inspection failed:", error.message);
      verification.inspection.findings.push(
        "Supporting inspection could not be completed; administrator review is required.",
      );
      try {
        await verification.save();
      } catch (saveError) {
        console.error("Verification inspection findings could not be saved:", saveError.message);
      }
    }

    res.status(201).json({
      message: "Verification application submitted and awaiting administrator review.",
      verification,
      ai: aiResult,
    });
  } catch (error) {
    console.error("Student verification submission failed:", error);

    res.status(500).json({
      message: "Verification processing failed",
      error: error.message,
    });
  }
};

export const getVerificationStatus = async (req, res) => {
  try {
    const verification = await Verification.findOne({
      user: req.user._id,
    })
      .populate("institution", "name shortName campuses")
      .populate("reviewedBy", "name username")
      .select("-documentUrl -documentPublicId -duplicateSubmissionHash -qrPayload -barcodeInspection.payload -internalNotes");

    res.json({
      verification,
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch verification status",
      error: error.message,
    });
  }
};

export const getPendingVerifications = async (req, res) => {
  try {
    const status = String(req.query.status || "pending").trim();
    const allowedStatus = ["pending", "flagged", "manual_review", "clarification_required", "approved", "rejected", "revoked", "all"];
    if (!allowedStatus.includes(status)) {
      return res.status(400).json({ message: "Invalid verification status filter" });
    }
    const filter = buildVerificationListFilter(status, req.user);
    const verifications = await Verification.find(filter)
      .populate("user", "name username email institution campus")
      .populate("institution", "name shortName")
      .populate("reviewedBy", "name username")
      .select("+duplicateSubmissionHash +registrationNumber +history +internalNotes")
      .sort({ createdAt: -1 });

    res.json({
      verifications,
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch pending verifications",
      error: error.message,
    });
  }
};

export const reviewVerification = async (req, res) => {
  try {
    const { status, rejectionReason, internalNote } = req.body;

    if (!verificationReviewStatuses.includes(status)) {
      return res.status(400).json({
        message: "Invalid verification status",
      });
    }

    const reason = String(rejectionReason || "").trim().slice(0, 500);
    if (verificationReviewRequiresReason(status) && !reason) {
      return res.status(400).json({
        message: "Provide a reason before flagging or rejecting this application.",
      });
    }

    const verification = await Verification.findOne({
      _id: req.params.id,
      ...verificationAdminScope(req.user),
    }).select("+history +internalNotes");

    if (!verification) {
      return res.status(404).json({
        message: "Verification not found",
      });
    }

    const userUpdate = applyVerificationDecision({
      verification,
      status,
      reason,
      internalNote,
      reviewedBy: req.user._id,
    });

    await verification.save();
    if (userUpdate) await User.findByIdAndUpdate(verification.user, userUpdate);

    const studentMessages = {
      approved: "Your student verification has been approved.",
      rejected: `Your verification application was rejected. ${verification.rejectionReason}`,
      flagged: `Your verification application requires further review. ${verification.rejectionReason}`,
      clarification_required: `More information is required: ${verification.rejectionReason}`,
      revoked: `Your student verification was revoked. ${verification.rejectionReason}`,
      manual_review: "Your student verification application is under administrator review.",
    };
    await safelyCreateNotification({
      io: req.app.get("io"),
      recipient: verification.user,
      type: "verification",
      category: "Platform Update",
      title: status === "approved"
        ? "Student verification approved"
        : status === "flagged"
          ? "Student verification needs further review"
        : status === "rejected"
          ? "Student verification rejected"
          : status === "clarification_required"
            ? "Clarification required"
            : status === "revoked"
              ? "Student verification revoked"
              : "Student verification review update",
      message: studentMessages[status] || "Your verification status has changed.",
      targetType: "verification",
      targetId: verification._id,
      sourceId: verification._id,
    });

    res.json({
      message: status === "flagged"
        ? "Verification flagged for further administrator review."
        : `Verification ${status}`,
      verification,
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to review verification",
      error: error.message,
    });
  }
};

export const getVerificationDocument = async (req, res) => {
  try {
    const verification = await Verification.findOne({
      _id: req.params.id,
      ...verificationAdminScope(req.user),
    }).select("+documentPublicId");

    if (!verification?.documentPublicId) {
      return res.status(404).json({ message: "Verification document not found" });
    }

    const signedUrl = cloudinary.url(verification.documentPublicId, {
      type: "authenticated",
      sign_url: true,
      secure: true,
      resource_type: "image",
      format: verification.documentFormat || undefined,
      expires_at: Math.floor(Date.now() / 1000) + 300,
    });

    return res.json({
      url: signedUrl,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to create secure document access",
    });
  }
};

export const getAdminVerificationDetail = async (req, res) => {
  try {
    const verification = await Verification.findOne({
      _id: req.params.id,
      ...verificationAdminScope(req.user),
    })
      .populate("user", "name username email institution campus profile department profile.department profile.level isVerifiedStudent")
      .populate("institution", "name shortName campuses")
      .populate("reviewedBy", "name username")
      .populate("history.reviewedBy", "name username")
      .populate("internalNotes.createdBy", "name username")
      .select("+duplicateSubmissionHash +registrationNumber +history +internalNotes");

    if (!verification) {
      return res.status(404).json({ message: "Verification application not found" });
    }
    return res.json({ verification });
  } catch (error) {
    return res.status(500).json({ message: "Failed to load verification application" });
  }
};
