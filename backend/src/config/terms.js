export const CURRENT_TERMS_VERSION = "1.0.0";

export const hasAcceptedCurrentTerms = (termsAcceptances) =>
  Array.isArray(termsAcceptances) &&
  termsAcceptances.some(
    (acceptance) =>
      acceptance?.version === CURRENT_TERMS_VERSION &&
      Boolean(acceptance.acceptedAt),
  );
