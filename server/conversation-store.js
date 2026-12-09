import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

const MAX_CONTENT_LENGTH = 120000;

function safeText(value, field) {
  if (typeof value !== "string") throw new Error(`${field} must be text`);
  if (!value.trim()) throw new Error(`${field} cannot be empty`);
  if (value.length > MAX_CONTENT_LENGTH) throw new Error(`${field} is too long`);
  return value;
}

function safeId(value, field = "id") {
  const id = String(value || "").trim();
  if (!/^[a-zA-Z0-9_-]{8,160}$/.test(id)) throw new Error(`${field} is invalid`);
  return id;
}

export function createConversationStore({ databasePath, clock = () => Date.now() }) {
  if (!databasePath || typeof databasePath !== "string") throw new Error("A persistent conversation database path is required");
  const resolvedPath = path.resolve(databasePath);
  mkdirSync(path.dirname(resolvedPath), { recursive: true });
  const db = new DatabaseSync(resolvedPath);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS forge_conversations (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      archived_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS forge_messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES forge_conversations(id) ON DELETE CASCADE,
      sequence INTEGER NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('system', 'user', 'assistant', 'tool')),
      content TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL,
      UNIQUE (conversation_id, sequence)
    );
    CREATE INDEX IF NOT EXISTS forge_messages_conversation_idx ON forge_messages(conversation_id, sequence);
    CREATE TABLE IF NOT EXISTS forge_tasks (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES forge_conversations(id) ON DELETE CASCADE,
      prompt TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
      result_json TEXT,
      error TEXT,
      created_at INTEGER NOT NULL,
      completed_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS forge_tasks_conversation_idx ON forge_tasks(conversation_id, created_at);
  `);

  const statements = {
    insertConversation: db.prepare("INSERT INTO forge_conversations (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)"),
    getConversation: db.prepare("SELECT id, title, created_at AS createdAt, updated_at AS updatedAt, archived_at AS archivedAt FROM forge_conversations WHERE id = ? AND archived_at IS NULL"),
    listConversations: db.prepare("SELECT id, title, created_at AS createdAt, updated_at AS updatedAt, archived_at AS archivedAt FROM forge_conversations WHERE archived_at IS NULL ORDER BY updated_at DESC LIMIT ? OFFSET ?"),
    nextSequence: db.prepare("SELECT COALESCE(MAX(sequence), 0) + 1 AS nextSequence FROM forge_messages WHERE conversation_id = ?"),
    insertMessage: db.prepare("INSERT INTO forge_messages (id, conversation_id, sequence, role, content, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"),
    listMessages: db.prepare("SELECT id, sequence, role, content, metadata_json AS metadataJson, created_at AS createdAt FROM forge_messages WHERE conversation_id = ? ORDER BY sequence ASC LIMIT ?"),
    touchConversation: db.prepare("UPDATE forge_conversations SET updated_at = ? WHERE id = ?"),
    insertTask: db.prepare("INSERT INTO forge_tasks (id, conversation_id, prompt, status, created_at) VALUES (?, ?, ?, 'running', ?)"),
    finishTask: db.prepare("UPDATE forge_tasks SET status = ?, result_json = ?, error = ?, completed_at = ? WHERE id = ? AND status = 'running'"),
    getTask: db.prepare("SELECT id, conversation_id AS conversationId, prompt, status, result_json AS resultJson, error, created_at AS createdAt, completed_at AS completedAt FROM forge_tasks WHERE id = ?")
  };

  function requireConversation(id) {
    const conversationId = safeId(id, "conversationId");
    const conversation = statements.getConversation.get(conversationId);
    if (!conversation) throw Object.assign(new Error("المحادثة غير موجودة"), { status: 404 });
    return conversation;
  }

  function addMessage(conversationId, role, content, metadata = {}) {
    requireConversation(conversationId);
    if (!["system", "user", "assistant", "tool"].includes(role)) throw new Error("Unsupported message role");
    const text = safeText(content, "content");
    const now = clock();
    const sequence = Number(statements.nextSequence.get(conversationId).nextSequence);
    const id = randomUUID();
    statements.insertMessage.run(id, conversationId, sequence, role, text, JSON.stringify(metadata && typeof metadata === "object" ? metadata : {}), now);
    statements.touchConversation.run(now, conversationId);
    return { id, conversationId, sequence, role, content: text, metadata, createdAt: now };
  }

  return {
    storage: "sqlite",
    databasePath: resolvedPath,
    createConversation(title = "محادثة جديدة") {
      const now = clock();
      const id = randomUUID();
      const safeTitle = String(title || "محادثة جديدة").trim().slice(0, 160) || "محادثة جديدة";
      statements.insertConversation.run(id, safeTitle, now, now);
      return { id, title: safeTitle, createdAt: now, updatedAt: now, archivedAt: null };
    },
    getConversation(id) {
      const conversation = requireConversation(id);
      const rows = statements.listMessages.all(conversation.id, 500);
      return { ...conversation, messages: rows.map((row) => ({ ...row, metadata: JSON.parse(row.metadataJson || "{}") })) };
    },
    listConversations(limit = 50, offset = 0) {
      const boundedLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
      const boundedOffset = Math.max(Number(offset) || 0, 0);
      return statements.listConversations.all(boundedLimit, boundedOffset);
    },
    appendMessage(conversationId, role, content, metadata) {
      return addMessage(conversationId, role, content, metadata);
    },
    createTask(conversationId, prompt) {
      requireConversation(conversationId);
      const taskId = randomUUID();
      const now = clock();
      const safePrompt = safeText(prompt, "prompt");
      statements.insertTask.run(taskId, conversationId, safePrompt, now);
      return { id: taskId, conversationId, prompt: safePrompt, status: "running", createdAt: now };
    },
    finishTask(taskId, result, error = null) {
      const id = safeId(taskId, "taskId");
      const status = error ? "failed" : "completed";
      const now = clock();
      const resultJson = result === undefined ? null : JSON.stringify(result);
      const updated = statements.finishTask.run(status, resultJson, error ? String(error).slice(0, 2000) : null, now, id);
      if (Number(updated.changes) !== 1) throw Object.assign(new Error("المهمة غير موجودة أو منتهية"), { status: 404 });
      return this.getTask(id);
    },
    getTask(taskId) {
      const row = statements.getTask.get(safeId(taskId, "taskId"));
      if (!row) throw Object.assign(new Error("المهمة غير موجودة"), { status: 404 });
      return { ...row, result: row.resultJson ? JSON.parse(row.resultJson) : null };
    },
    close() { db.close(); }
  };
}
