import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

const TEXT_LIMIT = 120000;
const STATUSES = new Set(["queued", "assigned", "running", "review", "verifying", "blocked", "completed", "failed", "cancelled"]);
const TRANSITIONS = {
  queued: new Set(["assigned", "cancelled"]),
  assigned: new Set(["queued", "running", "blocked", "failed", "cancelled"]),
  running: new Set(["review", "verifying", "blocked", "failed", "cancelled"]),
  review: new Set(["running", "verifying", "blocked", "cancelled"]),
  verifying: new Set(["completed", "running", "blocked", "failed", "cancelled"]),
  blocked: new Set(["queued", "assigned", "cancelled"]),
  completed: new Set(),
  failed: new Set(["queued", "cancelled"]),
  cancelled: new Set()
};

function requiredText(value, field, max = TEXT_LIMIT) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${field} is required`);
  const result = value.trim();
  if (result.length > max) throw new Error(`${field} is too long`);
  return result;
}

function requiredId(value, field) {
  const id = String(value || "").trim();
  if (!/^[a-zA-Z0-9_-]{8,160}$/.test(id)) throw new Error(`${field} is invalid`);
  return id;
}

function parseJson(value, fallback = {}) {
  try { return JSON.parse(value); } catch { return fallback; }
}

export function createAgentOfficeStore({ databasePath, clock = () => Date.now() }) {
  if (typeof databasePath !== "string" || !databasePath.trim()) throw new Error("A persistent agent-office database path is required");
  const resolvedPath = path.resolve(databasePath);
  mkdirSync(path.dirname(resolvedPath), { recursive: true });
  const db = new DatabaseSync(resolvedPath);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS office_projects (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      title TEXT NOT NULL,
      goal TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('active','completed','archived')),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS office_projects_owner_idx ON office_projects(owner_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS office_agents (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES office_projects(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      label TEXT NOT NULL,
      capabilities_json TEXT NOT NULL,
      connection_state TEXT NOT NULL CHECK(connection_state IN ('planned','browsing_only','connected','agent_ready','unavailable','disconnected')),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      UNIQUE(project_id, provider, label)
    );
    CREATE INDEX IF NOT EXISTS office_agents_project_idx ON office_agents(project_id);

    CREATE TABLE IF NOT EXISTS office_tasks (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES office_projects(id) ON DELETE CASCADE,
      parent_task_id TEXT REFERENCES office_tasks(id) ON DELETE SET NULL,
      assigned_agent_id TEXT REFERENCES office_agents(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      brief TEXT NOT NULL,
      acceptance_criteria_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('queued','assigned','running','review','verifying','blocked','completed','failed','cancelled')),
      result_json TEXT,
      blocker TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      completed_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS office_tasks_project_idx ON office_tasks(project_id, created_at);
    CREATE INDEX IF NOT EXISTS office_tasks_agent_idx ON office_tasks(assigned_agent_id, status);

    CREATE TABLE IF NOT EXISTS office_events (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES office_projects(id) ON DELETE CASCADE,
      task_id TEXT REFERENCES office_tasks(id) ON DELETE SET NULL,
      agent_id TEXT REFERENCES office_agents(id) ON DELETE SET NULL,
      event_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS office_events_project_idx ON office_events(project_id, created_at, id);
  `);

  const projectRow = db.prepare("SELECT id, owner_id AS ownerId, title, goal, status, created_at AS createdAt, updated_at AS updatedAt FROM office_projects WHERE id = ? AND owner_id = ?");
  const taskRow = db.prepare("SELECT id, project_id AS projectId, parent_task_id AS parentTaskId, assigned_agent_id AS assignedAgentId, title, brief, acceptance_criteria_json AS acceptanceCriteriaJson, status, result_json AS resultJson, blocker, created_at AS createdAt, updated_at AS updatedAt, completed_at AS completedAt FROM office_tasks WHERE id = ? AND project_id = ?");
  const agentRow = db.prepare("SELECT id, project_id AS projectId, provider, label, capabilities_json AS capabilitiesJson, connection_state AS connectionState, created_at AS createdAt, updated_at AS updatedAt FROM office_agents WHERE id = ? AND project_id = ?");

  function requireProject(projectId, ownerId) {
    const row = projectRow.get(requiredId(projectId, "projectId"), requiredId(ownerId, "ownerId"));
    if (!row) throw Object.assign(new Error("Project not found"), { status: 404 });
    return row;
  }

  function requireAgent(projectId, agentId) {
    const row = agentRow.get(requiredId(agentId, "agentId"), requiredId(projectId, "projectId"));
    if (!row) throw Object.assign(new Error("Agent not found in this project"), { status: 404 });
    return { ...row, capabilities: parseJson(row.capabilitiesJson) };
  }

  function requireDispatchableAgent(projectId, agentId) {
    const agent = requireAgent(projectId, agentId);
    if (agent.connectionState !== "agent_ready" || agent.capabilities.send_message !== true || agent.capabilities.read_response !== true) {
      throw new Error("Agent is not verified for task execution");
    }
    return agent;
  }

  function event(projectId, type, payload, taskId = null, agentId = null) {
    const id = randomUUID();
    const now = clock();
    db.prepare("INSERT INTO office_events (id, project_id, task_id, agent_id, event_type, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(id, projectId, taskId, agentId, requiredText(type, "eventType", 80), JSON.stringify(payload ?? {}), now);
    db.prepare("UPDATE office_projects SET updated_at = ? WHERE id = ?").run(now, projectId);
    return { id, projectId, taskId, agentId, type, payload: payload ?? {}, createdAt: now };
  }

  return {
    storage: "sqlite",
    databasePath: resolvedPath,

    createProject(ownerId, title, goal) {
      const owner = requiredId(ownerId, "ownerId");
      const safeTitle = requiredText(title, "title", 160);
      const safeGoal = requiredText(goal, "goal");
      const id = randomUUID();
      const now = clock();
      db.prepare("INSERT INTO office_projects (id, owner_id, title, goal, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?)")
        .run(id, owner, safeTitle, safeGoal, now, now);
      event(id, "project.created", { title: safeTitle });
      return projectRow.get(id, owner);
    },

    getProject(projectId, ownerId) {
      const project = requireProject(projectId, ownerId);
      const agents = db.prepare("SELECT id, provider, label, capabilities_json AS capabilitiesJson, connection_state AS connectionState, created_at AS createdAt, updated_at AS updatedAt FROM office_agents WHERE project_id = ? ORDER BY created_at").all(project.id)
        .map(row => ({ ...row, capabilities: parseJson(row.capabilitiesJson) }));
      const tasks = db.prepare("SELECT id, parent_task_id AS parentTaskId, assigned_agent_id AS assignedAgentId, title, brief, acceptance_criteria_json AS acceptanceCriteriaJson, status, result_json AS resultJson, blocker, created_at AS createdAt, updated_at AS updatedAt, completed_at AS completedAt FROM office_tasks WHERE project_id = ? ORDER BY created_at").all(project.id)
        .map(row => ({ ...row, acceptanceCriteria: parseJson(row.acceptanceCriteriaJson, []), result: row.resultJson ? parseJson(row.resultJson, null) : null }));
      return { ...project, agents, tasks };
    },

    listProjects(ownerId) {
      const owner = requiredId(ownerId, "ownerId");
      return db.prepare("SELECT id, title, goal, status, created_at AS createdAt, updated_at AS updatedAt FROM office_projects WHERE owner_id = ? ORDER BY updated_at DESC").all(owner);
    },

    registerAgent({ ownerId, projectId, provider, label, capabilities = {}, connectionState = "planned" }) {
      const project = requireProject(projectId, ownerId);
      const safeProvider = requiredText(provider, "provider", 60).toLowerCase();
      const safeLabel = requiredText(label, "label", 100);
      const allowed = new Set(["planned", "browsing_only", "connected", "agent_ready", "unavailable", "disconnected"]);
      if (!allowed.has(connectionState)) throw new Error("Invalid connectionState");
      if (!capabilities || typeof capabilities !== "object" || Array.isArray(capabilities)) throw new Error("capabilities must be an object");
      const id = randomUUID();
      const now = clock();
      db.prepare("INSERT INTO office_agents (id, project_id, provider, label, capabilities_json, connection_state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(id, project.id, safeProvider, safeLabel, JSON.stringify(capabilities), connectionState, now, now);
      event(project.id, "agent.registered", { provider: safeProvider, label: safeLabel, connectionState }, null, id);
      return { ...agentRow.get(id, project.id), capabilities };
    },

    createTask({ ownerId, projectId, title, brief, acceptanceCriteria = [], parentTaskId = null, assignedAgentId = null }) {
      const project = requireProject(projectId, ownerId);
      const safeTitle = requiredText(title, "title", 180);
      const safeBrief = requiredText(brief, "brief");
      if (!Array.isArray(acceptanceCriteria) || acceptanceCriteria.length > 40) throw new Error("acceptanceCriteria must be an array of at most 40 items");
      const criteria = acceptanceCriteria.map((item, index) => requiredText(item, `acceptanceCriteria[${index}]`, 1000));
      if (parentTaskId) {
        const parent = taskRow.get(requiredId(parentTaskId, "parentTaskId"), project.id);
        if (!parent) throw Object.assign(new Error("Parent task not found in this project"), { status: 404 });
      }
      if (assignedAgentId) requireDispatchableAgent(project.id, assignedAgentId);
      const id = randomUUID();
      const now = clock();
      const status = assignedAgentId ? "assigned" : "queued";
      db.prepare("INSERT INTO office_tasks (id, project_id, parent_task_id, assigned_agent_id, title, brief, acceptance_criteria_json, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(id, project.id, parentTaskId, assignedAgentId, safeTitle, safeBrief, JSON.stringify(criteria), status, now, now);
      event(project.id, "task.created", { title: safeTitle, status }, id, assignedAgentId);
      return this.getTask(id, project.id, ownerId);
    },

    getTask(taskId, projectId, ownerId) {
      const project = requireProject(projectId, ownerId);
      const row = taskRow.get(requiredId(taskId, "taskId"), project.id);
      if (!row) throw Object.assign(new Error("Task not found"), { status: 404 });
      return { ...row, acceptanceCriteria: parseJson(row.acceptanceCriteriaJson, []), result: row.resultJson ? parseJson(row.resultJson, null) : null };
    },

    assignTask({ ownerId, projectId, taskId, agentId }) {
      const project = requireProject(projectId, ownerId);
      const task = taskRow.get(requiredId(taskId, "taskId"), project.id);
      if (!task) throw Object.assign(new Error("Task not found"), { status: 404 });
      requireDispatchableAgent(project.id, agentId);
      if (!["queued", "blocked", "failed"].includes(task.status)) throw new Error(`Cannot assign a task in ${task.status} state`);
      const now = clock();
      const updated = db.prepare("UPDATE office_tasks SET assigned_agent_id = ?, status = 'assigned', blocker = NULL, updated_at = ? WHERE id = ? AND status = ?")
        .run(agentId, now, task.id, task.status);
      if (Number(updated.changes) !== 1) throw new Error("Task changed concurrently; reload before retrying");
      event(project.id, "task.assigned", { from: task.assignedAgentId, to: agentId }, task.id, agentId);
      return this.getTask(task.id, project.id, ownerId);
    },

    transitionTask({ ownerId, projectId, taskId, status, result, blocker, agentId = null }) {
      const project = requireProject(projectId, ownerId);
      const task = taskRow.get(requiredId(taskId, "taskId"), project.id);
      if (!task) throw Object.assign(new Error("Task not found"), { status: 404 });
      if (!STATUSES.has(status) || !TRANSITIONS[task.status].has(status)) throw new Error(`Invalid task transition: ${task.status} -> ${status}`);
      if (agentId) requireAgent(project.id, agentId);
      const now = clock();
      const resultJson = result === undefined ? task.resultJson : JSON.stringify(result);
      const safeBlocker = status === "blocked" ? requiredText(blocker, "blocker", 2000) : null;
      const updated = db.prepare("UPDATE office_tasks SET status = ?, result_json = ?, blocker = ?, updated_at = ?, completed_at = ? WHERE id = ? AND status = ?")
        .run(status, resultJson, safeBlocker, now, status === "completed" ? now : null, task.id, task.status);
      if (Number(updated.changes) !== 1) throw new Error("Task changed concurrently; reload before retrying");
      event(project.id, "task.status_changed", { from: task.status, to: status, blocker: safeBlocker }, task.id, agentId);
      return this.getTask(task.id, project.id, ownerId);
    },

    appendAgentMessage({ ownerId, projectId, taskId, agentId, direction, content, metadata = {} }) {
      const project = requireProject(projectId, ownerId);
      const task = taskRow.get(requiredId(taskId, "taskId"), project.id);
      if (!task) throw Object.assign(new Error("Task not found"), { status: 404 });
      requireAgent(project.id, agentId);
      if (!["agent_to_office", "office_to_agent", "agent_to_agent"].includes(direction)) throw new Error("Invalid message direction");
      const message = requiredText(content, "content");
      return event(project.id, "agent.message", { direction, content: message, metadata: metadata && typeof metadata === "object" ? metadata : {} }, task.id, agentId);
    },

    listEvents({ ownerId, projectId, after = 0, limit = 100 }) {
      const project = requireProject(projectId, ownerId);
      const boundedAfter = Math.max(Number(after) || 0, 0);
      const boundedLimit = Math.min(Math.max(Number(limit) || 100, 1), 250);
      return db.prepare("SELECT e.id, e.project_id AS projectId, e.task_id AS taskId, e.agent_id AS agentId, e.event_type AS type, e.payload_json AS payloadJson, e.created_at AS createdAt FROM office_events e WHERE e.project_id = ? AND e.created_at >= ? ORDER BY e.created_at, e.rowid LIMIT ?")
        .all(project.id, boundedAfter, boundedLimit)
        .map(row => ({ ...row, payload: parseJson(row.payloadJson) }));
    },

    close() { db.close(); }
  };
}
