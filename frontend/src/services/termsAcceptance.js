export function hasAcceptedCurrentTerms(user) {
  const acceptances = Array.isArray(user?.termsAcceptances)
    ? user.termsAcceptances
    : [];
  return Boolean(
    user?.requiredTermsVersion &&
      acceptances.some(
        (acceptance) =>
          acceptance?.version === user.requiredTermsVersion &&
          acceptance.acceptedAt,
      ),
  );
}
