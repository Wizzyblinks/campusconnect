export function createFeedToolbarActions({ onRefresh, onCreatePost }) {
  return [
    { id: "for-you", label: "For You", shortLabel: "For You", selected: true },
    { id: "refresh", label: "Refresh Feed", shortLabel: "Refresh", onActivate: onRefresh },
    { id: "create-post", label: "Create Post", shortLabel: "Create", onActivate: onCreatePost },
  ];
}
