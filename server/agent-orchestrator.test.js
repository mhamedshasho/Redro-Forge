import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createAgentOfficeStore } from "./agent-office-store.js";
import { createAgentOrchestrator } from "./agent-orchestrator.js";

function setup(t, { maxReviewCycles = 2 } = {}) {
  const directory = mkdtempSync(path.join(os.tmpdir(), "redro-orchestrator-"));
  const store = createAgentOfficeStore({ databasePath: path.join(directory, "office.sqlite") });
  t.after(() => { store.close(); rmSync(directory, { recursive: true, force: true }); });
  const ownerId = "user_00000001";
  const project = store.createProject(ownerId, "Build a site", "Create a responsive business website");
  const implementer = store.registerAgent({
    ownerId, projectId: project.id, provider: "chatgpt", label: "Builder",
    connectionState: "agent_ready", capabilities: { send_message: true, read_response: true }
  });
  const reviewer = store.registerAgent({
    ownerId, projectId: project.id, provider: "claude", label: "Reviewer",
    connectionState: "agent_ready", capabilities: { send_message: true, read_response: true }
  });
  const task = store.createTask({
    ownerId, projectId: project.id, title: "Implement homepage", brief: "Build the homepage with accessible keyboard navigation.",
    acceptanceCriteria: ["Responsive layout", "Visible keyboard focus"], assignedAgentId: implementer.id
  });
  const adapters = new Map();
  const orchestrator = createAgentOrchestrator({
    store, adapters, maxReviewCycles, timeoutMs: 5000,
    verify: async ({ implementation }) => ({ passed: implementation.text.includes("focus-visible"), issues: ["Missing focus-visible styles"] })
  });
  return { store, ownerId, project, implementer, reviewer, task, adapters, orchestrator };
}

test("implementer and reviewer exchange feedback until verified completion", async (t) => {
  const state = setup(t);
  let buildCount = 0;
  state.adapters.set("chatgpt", {
    async run({ instruction }) {
      buildCount += 1;
      return { text: buildCount === 1 ? "Homepage markup is ready." : "Homepage includes focus-visible keyboard styles.", artifacts: [{ name: "index.html" }] };
    }
  });
  state.adapters.set("claude", {
    async run({ deliverable }) {
      return deliverable.text.includes("focus-visible")
        ? { approved: true, feedback: "Acceptance criteria satisfied." }
        : { approved: false, feedback: "Add visible keyboard focus styles and revise." };
    }
  });
  const result = await state.orchestrator.runTask({
    ownerId: state.ownerId, projectId: state.project.id, taskId: state.task.id, reviewerAgentId: state.reviewer.id
  });
  assert.equal(result.status, "completed");
  assert.equal(buildCount, 2);
  assert.equal(result.verification.passed, true);
  assert.equal(result.task.status, "completed");
  const events = state.store.listEvents({ ownerId: state.ownerId, projectId: state.project.id });
  assert.ok(events.some(event => event.type === "agent.message" && event.payload.direction === "agent_to_agent"));
});

test("review cycle limit blocks instead of claiming completion", async (t) => {
  const state = setup(t, { maxReviewCycles: 1 });
  state.adapters.set("chatgpt", { async run() { return { text: "Incomplete work." }; } });
  state.adapters.set("claude", { async run() { return { approved: false, feedback: "Still missing requirements." }; } });
  const result = await state.orchestrator.runTask({
    ownerId: state.ownerId, projectId: state.project.id, taskId: state.task.id, reviewerAgentId: state.reviewer.id
  });
  assert.equal(result.status, "blocked");
  assert.equal(result.task.status, "blocked");
  assert.match(result.task.blocker, /Review limit reached/);
});

test("missing real provider adapter fails closed without marking task complete", async (t) => {
  const state = setup(t);
  await assert.rejects(state.orchestrator.runTask({
    ownerId: state.ownerId, projectId: state.project.id, taskId: state.task.id, reviewerAgentId: state.reviewer.id
  }), /No verified implementation adapter/);
  assert.equal(state.store.getTask(state.task.id, state.project.id, state.ownerId).status, "assigned");
});

test("verifier failure triggers a bounded revision cycle", async (t) => {
  const state = setup(t);
  let count = 0;
  state.adapters.set("chatgpt", { async run() { count += 1; return { text: count === 1 ? "No focus state" : "Now includes focus-visible." }; } });
  state.adapters.set("claude", { async run() { return { approved: true, feedback: "Looks good." }; } });
  const result = await state.orchestrator.runTask({
    ownerId: state.ownerId, projectId: state.project.id, taskId: state.task.id, reviewerAgentId: state.reviewer.id
  });
  assert.equal(count, 2);
  assert.equal(result.status, "completed");
});