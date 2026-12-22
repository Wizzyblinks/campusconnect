import assert from "node:assert/strict";
import test from "node:test";
import Notification from "../src/models/Notification.js";
import { notificationOwnerFilter } from "../src/services/notificationService.js";

test("notification targets support existing and resource-specific destinations", () => {
  const targets = Notification.schema.path("targetType").enumValues;
  for (const target of [
    "post",
    "conversation",
    "user",
    "broadcast",
    "news",
    "marketplace",
    "listing",
    "order",
    "group",
    "community",
  ]) {
    assert.ok(targets.includes(target), `missing target type: ${target}`);
  }
});

test("notification lookups are scoped to both notification and recipient", () => {
  const notificationId = "notification-1";
  const recipientId = "user-1";

  assert.deepEqual(notificationOwnerFilter(recipientId, notificationId), {
    _id: notificationId,
    recipient: recipientId,
  });
  assert.notDeepEqual(
    notificationOwnerFilter("user-2", notificationId),
    notificationOwnerFilter(recipientId, notificationId),
  );
});
