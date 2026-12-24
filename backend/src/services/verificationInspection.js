import verifyStudentDocument from "./aiVerificationService.js";
import {
  decodeQrCode,
  decodeSupportedBarcode,
  inspectRitmanQrPayload,
} from "./qrVerificationService.js";

const failedAiInspection = {
  decision: "manual_review",
  confidence: 0,
  documentTypeMatch: false,
  institutionDetected: false,
  studentNameDetected: false,
  studentIdDetected: false,
  reason: "Automated document inspection failed. Administrator review is required.",
  extracted: {},
  findings: ["Automated document inspection failed; administrator review is required."],
};

export const runVerificationInspections = async (
  file,
  documentType,
  institutionName,
  services = {},
) => {
  const findings = [];
  let aiResult;
  try {
    aiResult = await (services.verifyStudentDocument || verifyStudentDocument)(file, documentType);
    if (!aiResult || typeof aiResult !== "object") {
      throw new TypeError("AI inspection returned no result");
    }
  } catch {
    aiResult = failedAiInspection;
  }

  let decodedQr;
  try {
    decodedQr = await (services.decodeQrCode || decodeQrCode)(file.buffer, file.mimetype);
    if (!decodedQr || typeof decodedQr !== "object") {
      throw new TypeError("QR decoder returned no result");
    }
  } catch {
    decodedQr = { status: "failed", data: "", format: "" };
    findings.push("QR code decoding failed; administrator review is required.");
  }

  let decodedBarcode;
  try {
    decodedBarcode = await (services.decodeSupportedBarcode || decodeSupportedBarcode)(file.buffer, file.mimetype);
    if (!decodedBarcode || typeof decodedBarcode !== "object") {
      throw new TypeError("Barcode decoder returned no result");
    }
  } catch {
    decodedBarcode = { status: "failed", data: "", format: "" };
    findings.push("Barcode decoding failed; administrator review is required.");
  }

  let qrResult;
  try {
    qrResult = (services.inspectRitmanQrPayload || inspectRitmanQrPayload)(
      decodedQr.data,
      institutionName,
    );
    if (!qrResult || typeof qrResult !== "object") {
      throw new TypeError("QR payload inspection returned no result");
    }
  } catch {
    qrResult = {
      status: "failed",
      officialEndpoint: "",
      reason: "QR payload inspection failed; administrator review is required.",
    };
    findings.push("QR payload inspection failed; administrator review is required.");
  }

  return { aiResult, decodedQr, decodedBarcode, qrResult, findings };
};
