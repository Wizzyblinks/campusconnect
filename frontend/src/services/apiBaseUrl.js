// Keep this aligned with the public API hostname. VITE_API_URL can still
// override it at build time, but the fallback must be a live production URL
// when Vercel does not provide that variable.
const PRODUCTION_API_URL = "https://api.campus-connect.com.ng";

export function getApiBaseUrl(configuredUrl, isDevelopment) {
  const fallback = isDevelopment ? "http://localhost:5000" : PRODUCTION_API_URL;
  return (configuredUrl?.trim() || fallback)
    .replace(/\/+$/, "")
    .replace(/\/api$/i, "");
}
