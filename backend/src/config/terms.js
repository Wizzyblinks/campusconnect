export const CURRENT_TERMS_VERSION = "1.0.0";
export const CURRENT_TERMS_LAST_UPDATED = "2026-12-22";

export const hasAcceptedCurrentTerms = (termsAcceptances) =>
  Array.isArray(termsAcceptances) &&
  termsAcceptances.some(
    (acceptance) =>
      acceptance?.version === CURRENT_TERMS_VERSION &&
      Boolean(acceptance.acceptedAt),
  );
