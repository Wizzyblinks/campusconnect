export const createStudyRateLimiter = ({
  windowMs = 60_000,
  maxRequests = 8,
  now = () => Date.now(),
  maxEntries = 5000,
} = {}) => {
  const requestsByUser = new Map();

  return (req, res, next) => {
    const userId = String(req.user?._id || "");
    if (!userId) {
      return res.status(401).json({ message: "Authentication required" });
    }

    const currentTime = now();
    const entry = requestsByUser.get(userId);
    if (!entry || currentTime - entry.windowStartedAt >= windowMs) {
      requestsByUser.set(userId, { windowStartedAt: currentTime, count: 1 });
    } else if (entry.count >= maxRequests) {
      const retryAfter = Math.max(1, Math.ceil((windowMs - (currentTime - entry.windowStartedAt)) / 1000));
      res.set("Retry-After", String(retryAfter));
      return res.status(429).json({
        message: "Study assistant request limit reached. Wait briefly before trying again.",
      });
    } else {
      entry.count += 1;
    }

    if (requestsByUser.size > maxEntries) {
      for (const [key, value] of requestsByUser) {
        if (currentTime - value.windowStartedAt >= windowMs) requestsByUser.delete(key);
      }
      while (requestsByUser.size > maxEntries) {
        requestsByUser.delete(requestsByUser.keys().next().value);
      }
    }
    return next();
  };
};

export default createStudyRateLimiter;
