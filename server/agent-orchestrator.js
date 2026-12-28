import { setTimeout as delay } from "node:timers/promises";

function requireAdapter(adapters, agent, role) {
  const adapter = adapters.get(agent.provider);
  if (!adapter || typeof adapter.run !== "function") throw new Error(`No verified ${role} adapter is available for ${agent.provider}`);
  if (agent.connectionState !== "agent_ready" || agent.capabilities.send_message !== true || agent.capabilities.read_response !== true) {
    throw new Error(`${agent.label} is not verified for autonomous task execution`);
  }
  return adapter;
}

function normalizeOutput(value, role) {
  if (typeof value === "string" && value.trim()) return { text: value.trim(), artifacts: [] };
  if (!value || typeof value !== "object" || typeof value.text !== "string" || !value.text.trim()) {
    throw new Error(`${role} adapter returned an empty or invalid response`);
  }
  return { text: value.text.trim(), artifacts: Array.isArray(value.artifacts) ? value.artifacts : [] };
}

async function runWithTimeout(adapter, input, timeoutMs) {
  const controller = new AbortController();
  let timeout;
  try {
    return await Promise.race([
      adapter.run({ ...input, signal: controller.signal }),
      new Promise((_, reject) => {
        timeout = setTimeout(() => {
          controller.abort();
          reject(new Error("Agent response timed out"));
        }, timeoutMs);
      })
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export function createAgentOrchestrator({ store, adapters, verify, maxReviewCycles = 2, timeoutMs = 120000 }) {
  if (!store || typeof store.getProject !== "function" || typeof store.getTask !== "function") throw new Error("A compatible agent-office store is required");
  if (!(adapters instanceof Map)) throw new Error("Provider adapters must be supplied as a Map");
  if (typeof verify !== "function") throw new Error("A deliverable verifier is required");
  const reviewLimit = Math.min(Math.max(Number(maxReviewCycles) || 1, 1), 5);
  const boundedTimeout = Math.min(Math.max(Number(timeoutMs) || 120000, 1000), 600000);

  return {
    async runTask({ ownerId, projectId, taskId, reviewerAgentId = null }) {
      const project = store.getProject(projectId, ownerId);
      let task = store.getTask(taskId, projectId, ownerId);
      if (task.status !== "assigned" || !task.assignedAgentId) throw new Error("Only an assigned task can be dispatched");
      const implementer = project.agents.find(agent => agent.id === task.assignedAgentId);
      if (!implementer) throw new Error("Assigned agent is not registered in this project");
      const implementerAdapter = requireAdapter(adapters, implementer, "implementation");
      let reviewer = null;
      let reviewerAdapter = null;
      if (reviewerAgentId) {
        reviewer = project.agents.find(agent => agent.id === reviewerAgentId);
        if (!reviewer || reviewer.id === implementer.id) throw new Error("A distinct reviewer from this project is required");
        reviewerAdapter = requireAdapter(adapters, reviewer, "review");
      }

      task = store.transitionTask({ ownerId, projectId, taskId, status: "running", agentId: implementer.id });
      let lastResult = null;
      try {
        for (let cycle = 1; cycle <= reviewLimit; cycle += 1) {
          const instruction = cycle === 1
            ? task.brief
            : `Revise your previous deliverable using this review feedback:\n${lastResult.review.feedback}\n\nOriginal task:\n${task.brief}`;
          store.appendAgentMessage({ ownerId, projectId, taskId, agentId: implementer.id, direction: "office_to_agent", content: instruction, metadata: { cycle, acceptanceCriteria: task.acceptanceCriteria } });
          const rawImplementation = await runWithTimeout(implementerAdapter, {
            role: "implementer", project: { id: project.id, title: project.title, goal: project.goal },
            task: { id: task.id, title: task.title, brief: task.brief, acceptanceCriteria: task.acceptanceCriteria },
            instruction, previousResult: lastResult?.implementation ?? null, cycle
          }, boundedTimeout);
          const implementation = normalizeOutput(rawImplementation, "Implementer");
          store.appendAgentMessage({ ownerId, projectId, taskId, agentId: implementer.id, direction: "agent_to_office", content: implementation.text, metadata: { cycle, artifacts: implementation.artifacts } });
          task = store.transitionTask({ ownerId, projectId, taskId, status: "review", result: { implementation, cycle }, agentId: implementer.id });

          if (!reviewerAdapter) return { status: "review", task, implementation, message: "Independent review is still required." };

          store.appendAgentMessage({ ownerId, projectId, taskId, agentId: reviewer.id, direction: "office_to_agent", content: `Review the deliverable against every acceptance criterion. Return an object with approved (boolean) and feedback (string).\n\nTask: ${task.brief}\nAcceptance criteria: ${JSON.stringify(task.acceptanceCriteria)}\nDeliverable: ${implementation.text}`, metadata: { cycle } });
          const rawReview = await runWithTimeout(reviewerAdapter, {
            role: "reviewer", project: { id: project.id, title: project.title, goal: project.goal },
            task: { id: task.id, title: task.title, brief: task.brief, acceptanceCriteria: task.acceptanceCriteria },
            instruction: "Review independently. Return { approved: boolean, feedback: string }.",
            deliverable: implementation, cycle
          }, boundedTimeout);
          const review = typeof rawReview === "object" && rawReview !== null ? rawReview : null;
          if (!review || typeof review.approved !== "boolean" || typeof review.feedback !== "string") {
            throw new Error("Reviewer must return { approved: boolean, feedback: string }");
          }
          store.appendAgentMessage({ ownerId, projectId, taskId, agentId: reviewer.id, direction: "agent_to_office", content: review.feedback || (review.approved ? "Approved." : "Changes required."), metadata: { cycle, approved: review.approved } });
          lastResult = { implementation, review };

          if (!review.approved) {
            store.appendAgentMessage({ ownerId, projectId, taskId, agentId: reviewer.id, direction: "agent_to_agent", content: review.feedback, metadata: { cycle, recipientAgentId: implementer.id } });
            if (cycle === reviewLimit) {
              task = store.transitionTask({ ownerId, projectId, taskId, status: "blocked", blocker: `Review limit reached after ${reviewLimit} cycles: ${review.feedback}`, agentId: reviewer.id });
              return { status: "blocked", task, implementation, review };
            }
            task = store.transitionTask({ ownerId, projectId, taskId, status: "running", agentId: implementer.id });
            continue;
          }

          task = store.transitionTask({ ownerId, projectId, taskId, status: "verifying", agentId: reviewer.id });
          const verification = await verify({ project, task, implementation, review, cycle });
          if (!verification || verification.passed !== true) {
            const issues = Array.isArray(verification?.issues) ? verification.issues.join("; ") : "Deliverable verification failed";
            if (cycle === reviewLimit) {
              task = store.transitionTask({ ownerId, projectId, taskId, status: "blocked", blocker: issues, agentId: reviewer.id });
              return { status: "blocked", task, implementation, review, verification };
            }
            lastResult = { implementation, review: { approved: false, feedback: issues } };
            store.appendAgentMessage({ ownerId, projectId, taskId, agentId: reviewer.id, direction: "agent_to_agent", content: issues, metadata: { cycle, source: "verifier", recipientAgentId: implementer.id } });
            task = store.transitionTask({ ownerId, projectId, taskId, status: "running", agentId: implementer.id });
            continue;
          }
          task = store.transitionTask({ ownerId, projectId, taskId, status: "completed", result: { implementation, review, verification }, agentId: reviewer.id });
          return { status: "completed", task, implementation, review, verification };
        }
        throw new Error("Orchestration ended without a terminal state");
      } catch (error) {
        const current = store.getTask(taskId, projectId, ownerId);
        if (current.status === "review") store.transitionTask({ ownerId, projectId, taskId, status: "running", agentId: implementer.id });
        const latest = store.getTask(taskId, projectId, ownerId);
        if (latest.status === "running" || latest.status === "verifying" || latest.status === "assigned") {
          store.transitionTask({ ownerId, projectId, taskId, status: "failed", result: lastResult, agentId: implementer.id });
        }
        throw error;
      }
    }
  };
}