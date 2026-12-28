import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createAgentOfficeStore } from "./agent-office-store.js";

function fixture(t) {
  const directory = mkdtempSync(path.join(os.tmpdir(), "redro-agent-office-"));
  const store = createAgentOfficeStore({ databasePath: path.join(directory, "office.sqlite") });
  t.after(() => {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const project = store.createProject("user_00000001", "Website project", "Build a complete business website");
  return { store, project, ownerId: "user_00000001" };
}

test("project data is isolated by owner", (t) => {
  const { store, project } = fixture(t);
  assert.equal(store.getProject(project.id, "user_00000001").goal, "Build a complete business website");
  assert.throws(() => store.getProject(project.id, "user_00000002"), /Project not found/);
  assert.deepEqual(store.listProjects("user_00000002"), []);
});

test("agents, task assignment, collaboration events and completion persist after restart", (t) => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "redro-agent-office-restart-"));
  const databasePath = path.join(directory, "office.sqlite");
  let store = createAgentOfficeStore({ databasePath });
  const ownerId = "user_00000001";
  const project = store.createProject(ownerId, "Research and build", "Deliver a verified website");
  const planner = store.registerAgent({
    ownerId, projectId: project.id, provider: "chatgpt", label: "Planner",
    capabilities: { send_message: true, read_response: true }, connectionState: "agent_ready"
  });
  const reviewer = store.registerAgent({
    ownerId, projectId: project.id, provider: "claude", label: "Reviewer",
    capabilities: { send_message: false, read_response: false }, connectionState: "browsing_only"
  });
  const task = store.createTask({
    ownerId, projectId: project.id, title: "Create landing page", brief: "Build the homepage and document decisions",
    acceptanceCriteria: ["Responsive layout", "No console errors"], assignedAgentId: planner.id
  });
  assert.equal(task.status, "assigned");
  store.transitionTask({ ownerId, projectId: project.id, taskId: task.id, status: "running", agentId: planner.id });
  store.appendAgentMessage({
    ownerId, projectId: project.id, taskId: task.id, agentId: planner.id,
    direction: "agent_to_office", content: "Initial implementation is ready."
  });
  store.appendAgentMessage({
    ownerId, projectId: project.id, taskId: task.id, agentId: reviewer.id,
    direction: "agent_to_agent", content: "Please add keyboard focus states."
  });
  store.transitionTask({ ownerId, projectId: project.id, taskId: task.id, status: "review", agentId: planner.id });
  store.transitionTask({ ownerId, projectId: project.id, taskId: task.id, status: "running", agentId: planner.id });
  store.transitionTask({ ownerId, projectId: project.id, taskId: task.id, status: "verifying", agentId: planner.id });
  store.transitionTask({
    ownerId, projectId: project.id, taskId: task.id, status: "completed",
    result: { artifact: "index.html", verified: true }, agentId: reviewer.id
  });
  store.close();

  store = createAgentOfficeStore({ databasePath });
  t.after(() => { store.close(); rmSync(directory, { recursive: true, force: true }); });
  const restored = store.getProject(project.id, ownerId);
  assert.equal(restored.agents.length, 2);
  assert.equal(restored.tasks[0].status, "completed");
  assert.deepEqual(restored.tasks[0].result, { artifact: "index.html", verified: true });
  const events = store.listEvents({ ownerId, projectId: project.id });
  assert.equal(events.filter(event => event.type === "agent.message").length, 2);
  assert.equal(events.at(-1).payload.to, "completed");
});

test("task state machine rejects skipped and terminal transitions", (t) => {
  const { store, project, ownerId } = fixture(t);
  const task = store.createTask({ ownerId, projectId: project.id, title: "Research", brief: "Find reliable sources" });
  assert.throws(() => store.transitionTask({ ownerId, projectId: project.id, taskId: task.id, status: "completed" }), /Invalid task transition/);
  store.transitionTask({ ownerId, projectId: project.id, taskId: task.id, status: "cancelled" });
  assert.throws(() => store.transitionTask({ ownerId, projectId: project.id, taskId: task.id, status: "queued" }), /Invalid task transition/);
});

test("agent and parent task references cannot cross project boundaries", (t) => {
  const { store, project, ownerId } = fixture(t);
  const other = store.createProject(ownerId, "Other", "Separate project");
  const foreignAgent = store.registerAgent({ ownerId, projectId: other.id, provider: "gemini", label: "Foreign" });
  const foreignTask = store.createTask({ ownerId, projectId: other.id, title: "Foreign task", brief: "Not shared" });
  assert.throws(() => store.createTask({
    ownerId, projectId: project.id, title: "Invalid child", brief: "Cross-project parent",
    parentTaskId: foreignTask.id
  }), /Parent task not found/);
  assert.throws(() => store.createTask({
    ownerId, projectId: project.id, title: "Invalid assignment", brief: "Cross-project agent",
    assignedAgentId: foreignAgent.id
  }), /Agent not found/);
});

test("blocked tasks require a reason and can be resumed", (t) => {
  const { store, project, ownerId } = fixture(t);
  const task = store.createTask({ ownerId, projectId: project.id, title: "Deploy", brief: "Deploy site" });
  const agent = store.registerAgent({ ownerId, projectId: project.id, provider: "chatgpt", label: "Builder", capabilities: { send_message: true, read_response: true }, connectionState: "agent_ready" });
  store.assignTask({ ownerId, projectId: project.id, taskId: task.id, agentId: agent.id });
  store.transitionTask({ ownerId, projectId: project.id, taskId: task.id, status: "running", agentId: agent.id });
  assert.throws(() => store.transitionTask({ ownerId, projectId: project.id, taskId: task.id, status: "blocked" }), /blocker is required/);
  store.transitionTask({ ownerId, projectId: project.id, taskId: task.id, status: "blocked", blocker: "Waiting for approval", agentId: agent.id });
  const resumed = store.assignTask({ ownerId, projectId: project.id, taskId: task.id, agentId: agent.id });
  assert.equal(resumed.status, "assigned");
  assert.equal(resumed.blocker, null);
});

test("browsing-only providers cannot receive autonomous tasks", (t) => {
  const { store, project, ownerId } = fixture(t);
  const browserOnly = store.registerAgent({
    ownerId, projectId: project.id, provider: "claude", label: "Browser only",
    capabilities: { send_message: false, read_response: false }, connectionState: "browsing_only"
  });
  assert.throws(() => store.assignTask({
    ownerId, projectId: project.id,
    taskId: store.createTask({ ownerId, projectId: project.id, title: "Prepare", brief: "Prepare a task" }).id,
    agentId: browserOnly.id
  }), /not verified for task execution/);
});
