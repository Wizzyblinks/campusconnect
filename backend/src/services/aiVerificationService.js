import { GoogleGenAI } from "@google/genai";

const verifyStudentDocument = async (file, documentType) => {
  if (!process.env.GEMINI_API_KEY) {
    return {
      decision: "manual_review",
      confidence: 0,
      documentTypeMatch: false,
      institutionDetected: false,
      studentNameDetected: false,
      studentIdDetected: false,
      reason: "Automated document screening is unavailable. Administrator review is required.",
      extracted: {},
      findings: ["Automated OCR is unavailable; administrator review is required."],
    };
  }
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
  });
  const base64Image = file.buffer.toString("base64");

  const response = await ai.models.generateContent({
    model: "gemini-3.5-flash-lite",
    contents: [
      {
        text: `
You are a student-document screening assistant for Campus Connect.

Analyze the supplied document image.

Document type claimed by the student: ${documentType}

Check:
1. Does the image actually appear to be the claimed document type?
2. Does it appear related to an educational institution?
3. Is it clear and readable?
4. Does it contain expected student information such as a student name, institution name, student ID or matriculation number?
5. Are there obvious visual inconsistencies or signs that the document may be altered?
6. Is there enough evidence to confidently approve it?

Do not claim that the document is legally authentic.

Return ONLY JSON:

{
  "decision": "approved" | "rejected" | "manual_review",
  "confidence": 0,
  "documentTypeMatch": true,
  "institutionDetected": true,
  "studentNameDetected": true,
  "studentIdDetected": true,
  "reason": "short explanation",
  "extracted": {
    "name": "",
    "registrationNumber": "",
    "institution": "",
    "programme": "",
    "department": "",
    "faculty": "",
    "level": "",
    "validUntil": ""
  },
  "findings": ["short factual inspection finding"]
}

Use manual_review when important information is unclear or confidence is insufficient.
`,
      },
      {
        inlineData: {
          mimeType: file.mimetype,
          data: base64Image,
        },
      },
    ],
  });

  const text = response.text
    .replace(/```json/g, "")
    .replace(/```/g, "")
    .trim();

  try {
    const parsed = JSON.parse(text);
    return {
      decision: ["approved", "rejected", "manual_review"].includes(parsed.decision) ? parsed.decision : "manual_review",
      confidence: Number.isFinite(Number(parsed.confidence)) ? Math.max(0, Math.min(100, Number(parsed.confidence))) : 0,
      documentTypeMatch: parsed.documentTypeMatch === true,
      institutionDetected: parsed.institutionDetected === true,
      studentNameDetected: parsed.studentNameDetected === true,
      studentIdDetected: parsed.studentIdDetected === true,
      reason: String(parsed.reason || "Administrator review required").slice(0, 500),
      extracted: parsed.extracted && typeof parsed.extracted === "object" ? parsed.extracted : {},
      findings: Array.isArray(parsed.findings)
        ? parsed.findings.map((finding) => String(finding).slice(0, 500)).filter(Boolean).slice(0, 20)
        : [],
    };
  } catch {
    return {
      decision: "manual_review",
      confidence: 0,
      documentTypeMatch: false,
      institutionDetected: false,
      studentNameDetected: false,
      studentIdDetected: false,
      reason: "The document could not be inspected reliably.",
      extracted: {},
      findings: ["OCR returned no reliable structured fields."],
    };
  }
};

export default verifyStudentDocument;
