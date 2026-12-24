const attempts = new Map();

export const createVerificationUploadRateLimit = ({
  windowMs = 15 * 60 * 1000,
  maxAttempts = 5,
} = {}) => (req, res, next) => {
  const now = Date.now();
  const key = req.user?._id?.toString();
  if (!key) return res.status(401).json({ message: "Authentication required" });

  const recent = (attempts.get(key) || []).filter((timestamp) => now - timestamp < windowMs);
  if (recent.length >= maxAttempts) {
    return res.status(429).json({
      message: "Too many verification submissions. Please wait before trying again.",
    });
  }
  recent.push(now);
  attempts.set(key, recent);
  return next();
};

export default createVerificationUploadRateLimit();
