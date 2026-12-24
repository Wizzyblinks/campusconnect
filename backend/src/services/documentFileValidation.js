export const getImageSignature = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
};

export const validateVerificationImage = (file) => {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    return { valid: false, message: "Choose a student identity document image." };
  }
  if (file.size !== undefined && file.size > 5 * 1024 * 1024) {
    return { valid: false, message: "The student identity document must be 5 MB or smaller." };
  }
  const signature = getImageSignature(file.buffer);
  if (!signature) {
    return { valid: false, message: "The uploaded file is not a valid JPEG, PNG, or WebP image." };
  }
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
    return { valid: false, message: "Choose a JPEG, PNG, or WebP student identity card." };
  }
  if (file.mimetype !== signature) {
    return { valid: false, message: "The file type does not match its image signature." };
  }
  return { valid: true, signature };
};
