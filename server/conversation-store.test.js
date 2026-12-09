import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createConversationStore } from "./conversation-store.js";

test("conversations and messages survive store restart in SQLite", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "redro-memory-"));
  const databasePath = path.join(directory, "memory.sqlite");
  try {
    const first = createConversationStore({ databasePath });
    const conversation = first.createConversation("مسألة رياضية");
    first.appendMessage(conversation.id, "user", "احسب 2 + 2");
    first.appendMessage(conversation.id, "assistant", "النتيجة 4");
    const task = first.createTask(conversation.id, "احسب 2 + 2");
    first.finishTask(task.id, { answer: "4", verified: true });
    first.close();

    const second = createConversationStore({ databasePath });
    const restored = second.getConversation(conversation.id);
    assert.equal(restored.messages.length, 2);
    assert.deepEqual(restored.messages.map((message) => [message.sequence, message.role, message.content]), [
      [1, "user", "احسب 2 + 2"],
      [2, "assistant", "النتيجة 4"]
    ]);
    assert.equal(second.getTask(task.id).status, "completed");
    assert.deepEqual(second.getTask(task.id).result, { answer: "4", verified: true });
    second.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("conversation ids isolate messages and reject invalid ids", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "redro-memory-"));
  try {
    const store = createConversationStore({ databasePath: path.join(directory, "memory.sqlite") });
    const first = store.createConversation("الأولى");
    const second = store.createConversation("الثانية");
    store.appendMessage(first.id, "user", "رسالة خاصة");
    assert.deepEqual(store.getConversation(second.id).messages, []);
    assert.throws(() => store.getConversation("bad"), /conversationId is invalid/);
    store.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("failed tasks are persisted with an error", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "redro-memory-"));
  try {
    const store = createConversationStore({ databasePath: path.join(directory, "memory.sqlite") });
    const conversation = store.createConversation();
    const task = store.createTask(conversation.id, "مهمة تفشل");
    const failed = store.finishTask(task.id, null, "فشل الاختبار");
    assert.equal(failed.status, "failed");
    assert.equal(failed.error, "فشل الاختبار");
    assert.throws(() => store.finishTask(task.id, { retry: true }), /منتهية/);
    store.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
