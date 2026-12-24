import verifyStudentDocument from "../services/aiVerificationService.js";
import Verification from "../models/Verification.js";
import User from "../models/User.js";
import Institution from "../models/Institution.js";
import { uploadBufferToCloudinary } from "../services/cloudinaryUpload.js";
import cloudinary from "../config/cloudinary.js";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { decodeQrCode, decodeSupportedBarcode, inspectRitmanQrPayload } from "../services/qrVerificationService.js";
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

export const canResubmitVerification = (status) =>
  ["rejected", "clarification_required", "revoked"].includes(status);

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

export const submitVerification = async (req, res) => {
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

    const existingVerification = await Verification.findOne({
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
      institutionDoc = await Institution.findById(institutionId);
      if (!institutionDoc) {
        return res.status(404).json({ message: "Institution not found" });
      }
    } else if (requestedInstitutionName) {
      institutionDoc = await Institution.findOne({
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

    const duplicateFile = await Verification.findOne({
      duplicateSubmissionHash,
      _id: { $ne: existingVerification?._id },
    }).select("_id");
    if (duplicateFile) {
      return res.status(409).json({ message: "This document has already been submitted" });
    }

    if (registrationNumber) {
      const duplicateRegistration = await Verification.findOne({
        registrationNumber: String(registrationNumber).trim(),
        institution: place.institution,
        campus: place.campus,
        ...(place.institution ? {} : { institutionName: place.institutionName }),
        ...(place.campus ? {} : { campusName: place.campusName }),
        status: { $in: ["pending", "manual_review", "approved"] },
        user: { $ne: req.user._id },
      }).select("_id");
      if (duplicateRegistration) {
        return res.status(409).json({ message: "This registration number is already associated with a verification" });
      }
    }

    const uploaded = await uploadBufferToCloudinary({
      buffer: req.file.buffer,
      folder: "campus-connect/private/student-verifications",
      resourceType: "image",
      options: {
        type: "authenticated",
        access_mode: "authenticated",
        overwrite: false,
      },
    });

    const aiResult = await verifyStudentDocument(req.file, documentType);
    const decodedQr = await decodeQrCode(req.file.buffer, req.file.mimetype);
    const decodedBarcode = await decodeSupportedBarcode(req.file.buffer, req.file.mimetype);
    const qrResult = inspectRitmanQrPayload(decodedQr.data, place.institutionName);
    const extracted = aiResult.extracted && typeof aiResult.extracted === "object"
      ? aiResult.extracted
      : {};
    const submitted = {
      name: String(submittedName).trim(),
      registrationNumber: String(registrationNumber).trim(),
      institution: place.institutionName,
      programme: String(programme).trim(),
      department: String(department).trim(),
      faculty: String(faculty).trim(),
      level: String(level).trim(),
    };
    const comparison = compareVerificationFields({ submitted, extracted, institutionName: place.institutionName });
    const findings = [
      ...comparison.findings,
      ...(Array.isArray(aiResult.findings) ? aiResult.findings : []),
    ].slice(0, 30);

    const finalStatus = "manual_review";
    const reason = String(aiResult.reason || "").slice(0, 500);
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
      extractedInformation: aiResult,
      status: finalStatus,
      aiConfidence: aiResult.confidence,
      rejectionReason: "",
      documentRetainUntil: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000),
      qrPayload: decodedQr.status === "decoded" ? decodedQr.data : "",
      barcodeInspection: {
        status: decodedBarcode.status,
        format: decodedBarcode.format || "",
        payload: decodedBarcode.status === "decoded" ? decodedBarcode.data : "",
      },
      qrVerification: {
        status: decodedQr.status === "decoded" ? qrResult.status : decodedQr.status,
        officialEndpoint: qrResult.officialEndpoint || "",
        checkedAt: new Date(),
      },
      inspection: {
        ocrStatus: aiResult.extracted && Object.keys(aiResult.extracted).length
          ? "completed"
          : process.env.GEMINI_API_KEY ? "failed" : "unavailable",
        qrStatus: decodedQr.status,
        officialStatus: qrResult.status === "unavailable" ? "pending" : "not_configured",
        extracted,
        comparisons: comparison.comparisons,
        findings,
        inspectedAt: new Date(),
      },
    };

    let verification;
    if (existingVerification) {
      if (existingVerification.documentPublicId) {
        try {
          await cloudinary.uploader.destroy(existingVerification.documentPublicId, {
            resource_type: "image",
            type: "authenticated",
            invalidate: true,
          });
        } catch {
          // The replacement remains the active review record; a cleanup failure is retried by operations.
        }
      }
      const previousHistory = existingVerification.history || [];
      verificationFields.history = [
        ...previousHistory,
        {
          status: "manual_review",
          reason: "Application corrected and resubmitted.",
          reviewedBy: null,
          internalNote: "",
          at: new Date(),
        },
      ];
      verificationFields.reviewedBy = null;
      verificationFields.reviewedAt = null;
      verification = await Verification.findByIdAndUpdate(
        existingVerification._id,
        { $set: verificationFields },
        { new: true, runValidators: true },
      );
    } else {
      verificationFields.history = [{
        status: "manual_review",
        reason: reason || "Submitted for administrator review",
        at: new Date(),
      }];
      verification = await Verification.create(verificationFields);
    }

    await safelyCreateNotification({
      io: req.app.get("io"),
      recipient: req.user._id,
      type: "verification",
      category: "Platform Update",
      title: "Student verification submitted",
      message: "Your application is submitted and awaiting administrator review.",
      targetType: "verification",
      targetId: verification._id,
      sourceId: verification._id,
    });

    res.status(201).json({
      message: "Verification processed successfully",
      verification,
      ai: aiResult,
    });
  } catch (error) {
    console.error("AI verification error:", error);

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
    const allowedStatus = ["pending", "manual_review", "clarification_required", "approved", "rejected", "revoked", "all"];
    if (!allowedStatus.includes(status)) {
      return res.status(400).json({ message: "Invalid verification status filter" });
    }
    const filter = verificationAdminScope(req.user);
    if (status !== "all") {
      filter.status = status === "pending" ? { $in: ["pending", "manual_review"] } : status;
    }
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

    if (!["approved", "rejected", "manual_review", "clarification_required", "revoked"].includes(status)) {
      return res.status(400).json({
        message: "Invalid verification status",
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

    verification.status = status;
    verification.reviewedBy = req.user._id;
    verification.reviewedAt = new Date();
    if (String(internalNote || "").trim()) {
      verification.internalNotes.push({
        note: String(internalNote).trim().slice(0, 2000),
        createdBy: req.user._id,
        createdAt: new Date(),
      });
    }
    verification.history.push({
      status,
      reason: status === "rejected" ? String(rejectionReason || "Document rejected").slice(0, 500) : "",
      reviewedBy: req.user._id,
      internalNote: String(internalNote || "").slice(0, 2000),
      at: new Date(),
    });

    if (status === "rejected" || status === "revoked") {
      verification.rejectionReason = String(rejectionReason || "Document rejected").slice(0, 500);
    }
    if (status === "clarification_required") {
      verification.rejectionReason = String(rejectionReason || "A clearer document is required").slice(0, 500);
    }
    const retentionDays = status === "approved" ? 365 : status === "clarification_required" ? 90 : 180;
    verification.documentRetainUntil = new Date(Date.now() + retentionDays * 24 * 60 * 60 * 1000);
    if (["rejected", "clarification_required", "revoked"].includes(status) &&
        !String(rejectionReason || "").trim()) {
      return res.status(400).json({
        message: "Provide a reason or clarification request before changing this application.",
      });
    }

    await verification.save();

    if (status === "approved") {
      await User.findByIdAndUpdate(verification.user, {
        isVerifiedStudent: true,
      });
    }

    if (status === "rejected" || status === "revoked") {
      await User.findByIdAndUpdate(verification.user, {
        isVerifiedStudent: false,
      });
    }

    const studentMessages = {
      approved: "Your student verification has been approved.",
      rejected: `Your verification application was rejected. ${verification.rejectionReason}`,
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
      message: `Verification ${status}`,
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
