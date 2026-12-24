export const canRequestTrending = (user, verificationGateLoaded) =>
  Boolean(
    user &&
    verificationGateLoaded &&
    (user.role === "admin" || user.isVerifiedStudent === true),
  );
