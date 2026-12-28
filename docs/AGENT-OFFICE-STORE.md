# Agent Office Store

server/agent-office-store.js is the first durable backend foundation for the REDRO multi-agent office.

## What it provides
- Owner-scoped projects. Every project read or mutation requires the owning REDRO user ID.
- Project-scoped provider agent registrations and declared capabilities.
- Durable task records with parent-task references, assignment, acceptance criteria, result, blocker, and timestamps.
- A constrained task state machine: queued, assigned, running, review, verifying, completed, blocked, failed, and cancelled.
- An append-only project event log for project creation, agent registration, task creation, assignment, state changes, and agent messages.
- SQLite persistence with WAL, full synchronous writes, foreign keys, and a busy timeout.
- Restart persistence and owner/project isolation tests.

## Dispatch safety
Registering a provider account is not the same as having an agent-ready integration. A task can only be assigned to an agent when its connection state is agent_ready and its adapter declares send_message=true and read_response=true.

A browsing-only session cannot be assigned autonomous work. Provider capability flags must only be set after the corresponding integration passes the provider acceptance gates in PROVIDER-CONNECTION-MATRIX.md.

## API sketch

    const office = createAgentOfficeStore({ databasePath: '/path/to/agent-office.sqlite' });
    const project = office.createProject(ownerId, 'Website', 'Build a verified business website');
    const planner = office.registerAgent({
      ownerId, projectId: project.id, provider: 'chatgpt', label: 'Planner',
      connectionState: 'agent_ready',
      capabilities: { send_message: true, read_response: true }
    });
    const task = office.createTask({
      ownerId, projectId: project.id, title: 'Build homepage',
      brief: 'Implement the homepage and meet the acceptance criteria.',
      acceptanceCriteria: ['Responsive', 'Accessible'], assignedAgentId: planner.id
    });
    office.transitionTask({ ownerId, projectId: project.id, taskId: task.id, status: 'running', agentId: planner.id });
    office.close();

## Explicitly not implemented by this module
This is a persistence and coordination data layer, not a provider connector or a running autonomous orchestrator. It does not authenticate REDRO users, sign into ChatGPT/Claude/Gemini, automate consumer AI websites, dispatch provider prompts, run a worker queue, execute project files, or prove task correctness.

Those components must be integrated behind authenticated server routes and verified adapters. Do not expose this store directly to unauthenticated network clients.