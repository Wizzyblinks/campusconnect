const PDF_MIME = "application/pdf";
const TEXT_MIME = "text/plain";
export const MAX_STUDY_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_EXTRACTED_CHARACTERS = 2_000_000;

export const validateStudyDocument = (file) => {
  if (!file?.buffer || !Buffer.isBuffer(file.buffer)) {
    return { valid: false, message: "Choose a PDF or plain-text study resource." };
  }
  if (file.buffer.length > MAX_STUDY_FILE_BYTES) {
    return { valid: false, message: "Study resources must be 15 MB or smaller." };
  }

  const fileName = String(file.originalname || "").toLowerCase();
  if (file.mimetype === PDF_MIME && fileName.endsWith(".pdf")) {
    return file.buffer.subarray(0, 5).toString("ascii") === "%PDF-"
      ? { valid: true }
      : { valid: false, message: "The selected file is not a valid PDF." };
  }
  if (file.mimetype === TEXT_MIME && fileName.endsWith(".txt")) {
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(file.buffer);
      if (text.includes("\u0000")) throw new TypeError("Binary text content is not supported");
      return { valid: true };
    } catch {
      return { valid: false, message: "Choose a valid UTF-8 plain-text file." };
    }
  }

  return {
    valid: false,
    message: "Only PDF and UTF-8 plain-text study resources are supported.",
  };
};

export const extractStudyDocumentText = async (file) => {
  const validation = validateStudyDocument(file);
  if (!validation.valid) {
    throw Object.assign(new Error(validation.message), { statusCode: 400 });
  }

  let text;
  if (file.mimetype === TEXT_MIME) {
    text = new TextDecoder("utf-8", { fatal: true }).decode(file.buffer);
  } else {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: file.buffer });
    try {
      const result = await parser.getText();
      text = result.text;
    } catch (error) {
      throw Object.assign(
        new Error("We couldn't read this PDF. Try a searchable, non-corrupt PDF."),
        { statusCode: 422, cause: error },
      );
    } finally {
      await parser.destroy();
    }
  }

  const normalized = String(text || "").replace(/\u0000/g, "").replace(/\r\n?/g, "\n").trim();
  if (normalized.length > MAX_EXTRACTED_CHARACTERS) {
    throw Object.assign(
      new Error("This document contains too much text to index safely (2 million characters maximum)."),
      { statusCode: 413 },
    );
  }
  return normalized;
};

export const splitDocumentIntoChunks = (text, chunkSize = 1800, overlap = 240) => {
  if (!text) return [];
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    chunks.push(text.slice(start, end));
    if (end === text.length) break;
    start = end - overlap;
  }
  return chunks;
};

const STOP_WORDS = new Set([
  "about", "after", "again", "also", "and", "are", "because", "been", "before",
  "being", "between", "could", "does", "from", "have", "into", "more", "most",
  "other", "should", "that", "their", "there", "these", "this", "those", "through",
  "what", "when", "where", "which", "with", "would", "your",
]);

export const retrieveRelevantDocumentText = (text, query, maxCharacters = 10000) => {
  const chunks = splitDocumentIntoChunks(text);
  if (text.length <= maxCharacters) return text;
  const terms = [...new Set(
    String(query || "")
      .toLowerCase()
      .match(/[a-z0-9]{3,}/g)
      ?.filter((term) => !STOP_WORDS.has(term)) || [],
  )];
  if (!terms.length) return chunks.slice(0, 4).join("\n\n").slice(0, maxCharacters);

  const ranked = chunks
    .map((chunk, index) => {
      const normalized = chunk.toLowerCase();
      const score = terms.reduce(
        (total, term) => total + (normalized.match(new RegExp(`\\b${term}\\b`, "g")) || []).length,
        0,
      );
      return { chunk, index, score };
    })
    .sort((left, right) => right.score - left.score || left.index - right.index);
  const candidates = ranked.some(({ score }) => score > 0)
    ? ranked.filter(({ score }) => score > 0)
    : ranked;
  const selected = [];
  let remaining = maxCharacters;
  for (const candidate of candidates) {
    const separatorLength = selected.length ? 2 : 0;
    const available = remaining - separatorLength;
    if (available <= 0) break;
    let excerpt = candidate.chunk;
    if (excerpt.length > available) {
      const positions = terms
        .map((term) => excerpt.toLowerCase().indexOf(term))
        .filter((position) => position >= 0);
      const matchPosition = positions.length ? Math.min(...positions) : 0;
      const start = Math.max(0, Math.min(matchPosition - Math.floor(available / 3), excerpt.length - available));
      excerpt = excerpt.slice(start, start + available);
    }
    selected.push({ index: candidate.index, excerpt });
    remaining -= excerpt.length + separatorLength;
  }
  return selected
    .sort((left, right) => left.index - right.index)
    .map(({ excerpt }) => excerpt)
    .join("\n\n");
};
