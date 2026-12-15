import assert from "node:assert/strict";
import test from "node:test";
import {
  extractStudyDocumentText,
  retrieveRelevantDocumentText,
  splitDocumentIntoChunks,
  validateStudyDocument,
} from "../src/services/studyDocumentService.js";

const createTextPdf = (text) => {
  const content = `BT /F1 14 Tf 50 700 Td (${text}) Tj ET`;
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    `5 0 obj\n<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream\nendobj\n`,
  ];
  let document = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(document));
    document += object;
  }
  const xrefOffset = Buffer.byteLength(document);
  document += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  document += offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  document += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(document, "ascii");
};

test("study uploads accept UTF-8 text and reject binary or unsupported content", () => {
  assert.deepEqual(
    validateStudyDocument({
      originalname: "notes.txt",
      mimetype: "text/plain",
      buffer: Buffer.from("Week one notes", "utf8"),
    }),
    { valid: true },
  );
  assert.equal(validateStudyDocument({
    originalname: "notes.txt",
    mimetype: "text/plain",
    buffer: Buffer.from([0xff, 0xfe]),
  }).valid, false);
  assert.equal(validateStudyDocument({
    originalname: "photo.png",
    mimetype: "image/png",
    buffer: Buffer.from("not a study document"),
  }).valid, false);
  assert.equal(validateStudyDocument({
    originalname: "notes.pdf",
    mimetype: "application/pdf",
    buffer: Buffer.from("not a PDF"),
  }).valid, false);
});

test("study document chunking preserves content and retrieval prioritizes matching passages", () => {
  const first = "A".repeat(900);
  const matching = `Important photosynthesis notes ${"B".repeat(900)}`;
  const final = `Final review ${"C".repeat(900)}`;
  const source = `${first}\n${matching}\n${final}`;
  const chunks = splitDocumentIntoChunks(source, 500, 60);
  assert.ok(chunks.length > 3);
  assert.ok(chunks.join("").includes("Important photosynthesis notes"));

  const retrieved = retrieveRelevantDocumentText(source, "photosynthesis notes", 400);
  assert.match(retrieved, /photosynthesis notes/);
  assert.ok(retrieved.length <= 400);
});

test("study document service extracts text from a valid PDF", async () => {
  const text = await extractStudyDocumentText({
    originalname: "lecture.pdf",
    mimetype: "application/pdf",
    buffer: createTextPdf("Campus Connect Study Centre"),
  });
  assert.match(text, /Campus Connect Study Centre/);
});
