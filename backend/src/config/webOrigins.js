const normalizeWebOrigin = (value) => {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      return "";
    }
    return url.origin;
  } catch {
    return "";
  }
};

export const getConfiguredWebOrigins = () =>
  String(process.env.CORS_ORIGIN || process.env.FRONTEND_URL || "")
    .split(",")
    .map((origin) => normalizeWebOrigin(origin.trim()))
    .filter(Boolean);

export const isAllowedWebOrigin = (
  origin,
  allowedOrigins = getConfiguredWebOrigins(),
  isProduction = process.env.NODE_ENV === "production",
) =>
  !origin || !isProduction || allowedOrigins.includes(normalizeWebOrigin(origin));
