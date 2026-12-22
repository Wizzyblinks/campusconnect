export const messageId = (message) =>
  String(message?._id || message?.clientMessageId || "");

export function filterConversations(conversations, userId, search) {
  const query = String(search || "").trim().toLocaleLowerCase();
  if (!query) return conversations;

  return conversations.filter((conversation) => {
    const other = conversation.participants?.find(
      (participant) =>
        String(participant?._id || participant) !== String(userId),
    );
    const searchableText = [
      other?.name,
      other?.username,
      conversation.lastMessage?.message,
    ].filter(Boolean).join(" ").toLocaleLowerCase();
    return searchableText.includes(query);
  });
}

export function mergeChronologicalMessages(...collections) {
  const byId = new Map();
  for (const message of collections.flat()) {
    const id = messageId(message);
    if (id) byId.set(id, message);
  }
  return [...byId.values()].sort((first, second) => {
    const firstTime = new Date(first.createdAt || 0).getTime();
    const secondTime = new Date(second.createdAt || 0).getTime();
    return firstTime - secondTime;
  });
}
