const parseDate = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const getTermsAcceptance = (acceptances, version) => {
  if (!Array.isArray(acceptances) || !version) return null;
  return acceptances.find((acceptance) =>
    acceptance?.version === version && parseDate(acceptance.acceptedAt)) || null;
};

export const formatTermsLastUpdated = (isoDate) => {
  if (typeof isoDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return "";
  }
  const date = parseDate(`${isoDate}T00:00:00.000Z`);
  if (!date) return "";
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
    year: "numeric",
  }).format(date);
};

export const formatTermsAcceptanceDate = (acceptedAt, timeZone) => {
  const date = parseDate(acceptedAt);
  if (!date) return "";
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    month: "long",
    ...(timeZone ? { timeZone } : {}),
    timeZoneName: "short",
    year: "numeric",
  }).format(date);
};
