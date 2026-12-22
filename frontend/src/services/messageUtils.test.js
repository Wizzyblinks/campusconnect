import assert from "node:assert/strict";
import test from "node:test";
import {
  filterConversations,
  mergeChronologicalMessages,
} from "./messageUtils.js";

test("deduplicates message events and keeps history chronological", () => {
  const first = { _id: "first", createdAt: "2026-10-27T10:00:00.000Z" };
  const second = { _id: "second", createdAt: "2026-10-27T10:02:00.000Z" };
  const duplicate = { ...second, message: "same persisted message" };
  const result = mergeChronologicalMessages([second, first], [duplicate]);
  assert.deepEqual(result.map((message) => message._id), ["first", "second"]);
  assert.equal(result[1].message, "same persisted message");
});

test("conversation search matches the other student and recent message", () => {
  const conversations = [
    {
      participants: [
        { _id: "current-user", name: "Current User" },
        { _id: "student-one", name: "Ada Lovelace", username: "ada" },
      ],
      lastMessage: { message: "See you at the library" },
    },
    {
      participants: [
        { _id: "current-user", name: "Current User" },
        { _id: "student-two", name: "Grace Hopper", username: "grace" },
      ],
      lastMessage: { message: "Project notes" },
    },
  ];

  assert.deepEqual(
    filterConversations(conversations, "current-user", "  ADA "),
    [conversations[0]],
  );
  assert.deepEqual(
    filterConversations(conversations, "current-user", "library"),
    [conversations[0]],
  );
  assert.equal(filterConversations(conversations, "current-user", "").length, 2);
});
