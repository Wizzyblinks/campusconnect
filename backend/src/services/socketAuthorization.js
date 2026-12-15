export const getSocketAuthorizationError = ({
  tokenExpiresAt,
  currentTime = Date.now(),
  currentUser,
  tokenVersion,
}) => {
  if (!Number.isFinite(tokenExpiresAt) || currentTime >= tokenExpiresAt) {
    return "Authentication token expired";
  }
  if (
    !currentUser ||
    (currentUser.tokenVersion || 0) !== tokenVersion ||
    currentUser.emailVerified === false ||
    currentUser.isRestricted
  ) {
    return "Socket authorization is no longer valid";
  }
  return null;
};
