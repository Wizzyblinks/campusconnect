const objectIdPattern = /^[a-f\d]{24}$/i;

const referenceId = (value) => {
  if (typeof value === "string") return value;
  return value?._id || value?.id || "";
};

export function resolveNotificationDestination(notification) {
  const targetId = referenceId(notification?.targetId);
  if (!objectIdPattern.test(String(targetId))) return null;

  switch (notification?.targetType) {
    case "conversation":
    case "post":
    case "broadcast":
    case "news":
    case "marketplace":
    case "listing":
    case "order":
    case "group":
    case "community":
    case "verification":
    case "verification_admin":
      return { type: notification.targetType, id: String(targetId) };
    case "user": {
      if (notification.type === "follow_request") {
        const actorId = referenceId(notification.actor);
        return objectIdPattern.test(String(actorId))
          ? { type: "user", id: String(actorId) }
          : null;
      }
      return { type: "user", id: String(targetId) };
    }
    default:
      return null;
  }
}
