import assert from "node:assert/strict";
import test from "node:test";
import { createFeedToolbarActions } from "../feedToolbarActions.js";

test("feed toolbar exposes the selected For You state and existing refresh/post actions", () => {
  let refreshed = 0;
  let postComposerOpened = 0;
  const actions = createFeedToolbarActions({
    onRefresh: () => { refreshed += 1; },
    onCreatePost: () => { postComposerOpened += 1; },
  });

  assert.deepEqual(actions.map(({ id }) => id), ["for-you", "refresh", "create-post"]);
  assert.equal(actions[0].selected, true);
  assert.equal(actions[1].label, "Refresh Feed");
  assert.equal(actions[2].label, "Create Post");
  actions.find(({ id }) => id === "refresh").onActivate();
  actions.find(({ id }) => id === "create-post").onActivate();
  assert.equal(refreshed, 1);
  assert.equal(postComposerOpened, 1);
});
