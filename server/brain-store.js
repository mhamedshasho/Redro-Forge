import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

const MAX_TEXT = 20000;

function text(value, field) {
  const result = String(value ?? "").trim();
  if (!result) throw new Error(`${field} cannot be empty`);
  if (result.length > MAX_TEXT) throw new Error(`${field} is too long`);
  return result;
}

function limit(value, fallback = 20, max = 100) {
  return Math.min(Math.max(Number(value) || fallback, 1), max);
}

export function createBrainStore({ databasePath, clock = () => Date.now() }) {
  if (!databasePath) throw new Error("A brain database path is required");
  const resolvedPath = path.resolve(databasePath);
  mkdirSync(path.dirname(resolvedPath), { recursive: true });
  const db = new DatabaseSync(resolvedPath);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS forge_memories (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, content TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'user', confidence REAL NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS forge_lessons (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, lesson TEXT NOT NULL,
      trigger_text TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')),
      created_at INTEGER NOT NULL, reviewed_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS forge_skills (
      name TEXT PRIMARY KEY, instructions TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL CHECK(status IN ('draft','active','disabled')),
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS forge_failures (
      id TEXT PRIMARY KEY, task TEXT NOT NULL, error TEXT NOT NULL,
      solution TEXT, resolved INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS forge_memories_updated_idx ON forge_memories(updated_at DESC);
    CREATE INDEX IF NOT EXISTS forge_lessons_status_idx ON forge_lessons(status, created_at DESC);
  `);
  const statements = {
    addMemory: db.prepare("INSERT INTO forge_memories (id, kind, content, source, confidence, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"),
    searchMemory: db.prepare("SELECT id, kind, content, source, confidence, created_at AS createdAt, updated_at AS updatedAt FROM forge_memories WHERE content LIKE ? OR kind LIKE ? ORDER BY updated_at DESC LIMIT ?"),
    addLesson: db.prepare("INSERT INTO forge_lessons (id, title, lesson, trigger_text, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)"),
    listLessons: db.prepare("SELECT id, title, lesson, trigger_text AS triggerText, status, created_at AS createdAt, reviewed_at AS reviewedAt FROM forge_lessons WHERE status = ? ORDER BY created_at DESC LIMIT ?"),
    reviewLesson: db.prepare("UPDATE forge_lessons SET status = ?, reviewed_at = ? WHERE id = ?"),
    upsertSkill: db.prepare("INSERT INTO forge_skills (name, instructions, version, status, updated_at) VALUES (?, ?, 1, ?, ?) ON CONFLICT(name) DO UPDATE SET instructions=excluded.instructions, version=forge_skills.version+1, status=excluded.status, updated_at=excluded.updated_at"),
    listSkills: db.prepare("SELECT name, instructions, version, status, updated_at AS updatedAt FROM forge_skills WHERE status = ? ORDER BY name"),
    addFailure: db.prepare("INSERT INTO forge_failures (id, task, error, solution, resolved, created_at) VALUES (?, ?, ?, ?, 0, ?)"),
    resolveFailure: db.prepare("UPDATE forge_failures SET solution = ?, resolved = 1 WHERE id = ?")
  };
  return {
    storage: "sqlite",
    databasePath: resolvedPath,
    remember(kind, content, source = "user", confidence = 1) {
      const now = clock(); const id = randomUUID();
      statements.addMemory.run(id, text(kind, "kind").slice(0, 80), text(content, "content"), text(source, "source").slice(0, 120), Math.min(Math.max(Number(confidence) || 0, 0), 1), now, now);
      return { ok: true, id, kind, content };
    },
    search(query, count = 12) {
      const q = text(query, "query").slice(0, 200);
      return statements.searchMemory.all(`%${q}%`, `%${q}%`, limit(count, 12, 50));
    },
    addLesson(title, lesson, triggerText) {
      const id = randomUUID(); const now = clock();
      statements.addLesson.run(id, text(title, "title").slice(0, 200), text(lesson, "lesson"), text(triggerText, "triggerText").slice(0, 500), now);
      return { ok: true, id, status: "pending" };
    },
    pendingLessons(count = 20) { return statements.listLessons.all("pending", limit(count)); },
    reviewLesson(id, status) {
      if (!["approved", "rejected"].includes(status)) throw new Error("Invalid lesson status");
      const result = statements.reviewLesson.run(status, clock(), text(id, "id"));
      if (!Number(result.changes)) throw Object.assign(new Error("الدرس غير موجود"), { status: 404 });
      return { ok: true, id, status };
    },
    saveSkill(name, instructions, status = "draft") {
      if (!["draft", "active", "disabled"].includes(status)) throw new Error("Invalid skill status");
      const safeName = text(name, "name").slice(0, 120); const now = clock();
      statements.upsertSkill.run(safeName, text(instructions, "instructions"), status, now);
      return { ok: true, name: safeName, status };
    },
    skills(status = "active") {
      if (!["draft", "active", "disabled"].includes(status)) throw new Error("Invalid skill status");
      return statements.listSkills.all(status);
    },
    activeSkills() { return statements.listSkills.all("active"); },
    recordFailure(task, error, solution = null) {
      const id = randomUUID(); const now = clock();
      statements.addFailure.run(id, text(task, "task").slice(0, 500), text(error, "error").slice(0, 4000), solution ? String(solution).slice(0, 4000) : null, now);
      return { ok: true, id };
    },
    contextFor(query) {
      const memories = this.search(query, 6);
      const skills = this.activeSkills();
      if (!memories.length && !skills.length) return "";
      return [
        "ذاكرة Forge Brain المحلية (لا تعتبرها حقيقة إلا إذا دعمها السياق):",
        ...memories.map((item) => `- ${item.kind}: ${item.content}`),
        "مهارات محلية نشطة:",
        ...skills.map((item) => `- ${item.name}: ${item.instructions}`)
      ].join("\n");
    },
    close() { db.close(); }
  };
}
