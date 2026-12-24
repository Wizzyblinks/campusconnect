import assert from "node:assert/strict";
import test from "node:test";
import { resolveNotificationDestination } from "./notificationNavigation.js";

test("notification destinations use the actual resource ID", () => {
  const targetId = "64b000000000000000000001";

  for (const targetType of [
    "conversation",
    "post",
    "broadcast",
    "news",
    "marketplace",
    "listing",
    "order",
    "group",
    "community",
    "verification",
    "verification_admin",
  ]) {
    assert.deepEqual(
      resolveNotificationDestination({ targetType, targetId }),
      { type: targetType, id: targetId },
    );
  }
});

test("follow notifications navigate to the requester, not the recipient", () => {
  const targetId = "64b000000000000000000001";
  const actorId = "64b000000000000000000002";

  assert.deepEqual(
    resolveNotificationDestination({
      type: "follow_request",
      targetType: "user",
      targetId,
      actor: { _id: actorId },
    }),
    { type: "user", id: actorId },
  );
  assert.equal(
    resolveNotificationDestination({
      type: "follow_request",
      targetType: "user",
      targetId,
      actor: null,
    }),
    null,
  );
});

test("invalid or unsupported notification targets are not clickable", () => {
  assert.equal(
    resolveNotificationDestination({ targetType: "post", targetId: "deleted" }),
    null,
  );
  assert.equal(
    resolveNotificationDestination({
      targetType: "unknown",
      targetId: "64b000000000000000000001",
    }),
    null,
  );
});
