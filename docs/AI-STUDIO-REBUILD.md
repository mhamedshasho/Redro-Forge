# REDRO AI Studio — Rebuild Specification

## Product definition

REDRO AI Studio is a signed-in workspace where a user connects existing AI assistant accounts (initial targets: ChatGPT, Claude, and Gemini), assigns one outcome to a team of agents, and follows their collaboration until the deliverable is verified or a real blocker requires the user's decision.

This is not a model/API-key dashboard, local-model launcher, or single-chat wrapper.

## Repository audit (2026-12-28)

The current `main` branch is a public PWA plus a Node.js managed-agent server and a .NET 8 Windows Companion.

Observed mismatches:
- The current UI identifies itself as a personal engineering workspace and has no REDRO account sign-in flow.
- The documented orchestration is one managed agent using a server-side OpenAI-compatible endpoint, not multiple logged-in consumer assistants.
- The launcher defaults to Ollama, may install Node.js/Ollama, may download a local model, and starts several background services.
- The Windows Companion is a separate WinForms helper for local pairing/desktop services; it is not the primary AI Studio desktop shell.
- The Inno Setup installer registers both a Companion shortcut and a local AI launcher, then offers to launch the local AI setup after installation.
- Existing CI workflows publish a self-contained win-x64 Companion binary and an installer, but CI success does not establish that the complete end-user experience launches and works on a clean Windows machine.
- The repository already contains useful foundations: local project storage, conversation/task persistence, guarded workspace tools, desktop relay, Windows Companion security components, and automated Windows tests.

## Product requirements

1. REDRO sign-in is the first screen. Keep the signed-in user's workspace isolated.
2. Users connect their own existing assistant accounts. Never ask for provider API keys as the default path.
3. Initial assistant targets: ChatGPT, Claude, Gemini. Keep provider integrations modular.
4. Each provider connection has its own persistent, user-controlled sign-in session and explicit connection status.
5. Never extract, export, or transmit browser cookies, passwords, or private session tokens to REDRO servers. Use provider-supported sign-in and only supported/allowed integration surfaces.
6. A project has one user goal, a task plan, assigned agent roles, messages, artifacts, checkpoints, and a verifiable completion state.
7. Agents exchange task briefs, findings, files, review feedback, and decisions through a shared project event log.
8. The orchestrator handles delegation, dependencies, retries, timeouts, duplicate prevention, and recovery after restart.
9. A task is not marked complete merely because an agent says it is complete. Require output/artifact checks and, where appropriate, independent review.
10. Ask the user only for consequential approvals, missing credentials, blocked provider access, or ambiguous decisions.
11. The Windows application must install and launch without requiring the user to install Node.js, Ollama, Python, or a local model.
12. Local project data and provider sign-in sessions must be stored separately and protected using Windows-supported secure storage.
13. Provide clear pause, stop, revoke-connection, and delete-local-data controls.

## Critical integration constraint

A user's consumer login to ChatGPT, Claude, or Gemini is not automatically a supported third-party agent interface. Embedded pages may block framing, and UI automation may be restricted or unstable. Each provider adapter must be validated against the provider's current terms and technical restrictions before it is enabled.

Do not implement cookie scraping, password capture, private endpoint reverse engineering, CAPTCHA bypass, or authentication circumvention. If a provider does not permit automated task execution through its consumer UI, REDRO must show that limitation and offer an approved connection method rather than pretending the account is connected.

## Target architecture

- **Windows desktop shell:** Electron-based app with a signed installer and auto-update strategy. Keep the app UI independent from provider page rendering.
- **REDRO identity:** account registration/sign-in, secure session handling, workspace ownership, and sign-out.
- **Provider session manager:** separate persistent browser profiles per provider; users authenticate directly with the provider. Store no raw passwords or cookies in REDRO's own database.
- **Provider adapters:** capability-based adapters for supported authentication and interaction. Report capabilities and restrictions per provider.
- **Orchestrator:** durable task graph and event-driven coordinator. Supports planner, researcher, implementer, reviewer, and verifier roles; roles can be assigned to different connected assistants.
- **Shared project context:** scoped files, instructions, task summaries, artifact references, and message history. Apply per-project access boundaries.
- **Local execution service:** optional Windows Companion for explicitly approved local file/system tasks, isolated from provider login sessions.
- **Storage:** local SQLite for projects, tasks, events, and metadata; OS-protected secret storage for app credentials; encrypted backup/export.
- **Observability:** visible agent timeline, task status, retries, errors, token/cost disclosure only when a provider exposes it, and a final verification report.

## Agent collaboration lifecycle

1. User signs into REDRO and creates a project.
2. User connects one or more supported provider accounts.
3. Planner decomposes the goal into small tasks with acceptance criteria.
4. Orchestrator assigns tasks based on connected agents and their verified capabilities.
5. Agents receive only the project context needed for their task.
6. Results and artifacts are added to the shared event log.
7. Reviewer checks work and can request revisions with specific findings.
8. Orchestrator retries bounded tasks and resumes from checkpoints after interruption.
9. Verifier checks acceptance criteria and artifact integrity.
10. REDRO presents the deliverable, verification results, unresolved issues, and asks for user approval where needed.

## Rebuild phases and acceptance gates

### Phase 0 — Baseline and safety
- Preserve `main`; work only on `ai-studio-rebuild` until review.
- Inventory all launch paths, installer files, environment requirements, and workflows.
- Capture current CI results and reproduce the Windows launch issue in a clean Windows environment.
- Decide which existing modules are reusable, rewritten, or retired.

### Phase 1 — Desktop shell and launch reliability
- Build a self-contained Windows installer with no external runtime prerequisites.
- Remove Ollama/model download behavior from the default first-launch path.
- Add startup diagnostics and useful logs.
- Acceptance: clean Windows 10/11 VM installs and launches the app without manual runtime setup; uninstall removes app binaries but preserves user data unless explicitly requested.

### Phase 2 — REDRO account and workspace
- Implement registration, sign-in, sign-out, session expiry, and workspace isolation.
- Define account recovery and local/offline behavior.
- Acceptance: two test accounts cannot read each other's projects, sessions revoke correctly, and secrets are not logged.

### Phase 3 — Provider connections
- Validate ChatGPT, Claude, and Gemini connection options individually.
- Implement persistent, isolated provider sessions only through permitted surfaces.
- Acceptance: connection state survives app restart, user can disconnect/re-authenticate, and unsupported automation is clearly reported.

### Phase 4 — Multi-agent orchestration
- Add durable task graph, shared event log, agent assignment, review loops, bounded retries, checkpoints, cancellation, and verification.
- Acceptance: a deterministic test scenario demonstrates agents exchanging results, one agent revising work after review, recovery after app restart, and a verified final artifact.

### Phase 5 — Production quality
- Redesign the UI around Projects, Agent Office, Connections, Activity, Files, and Settings.
- Add accessibility, responsive layouts, telemetry controls, crash reporting opt-in, installer signing, and release automation.
- Acceptance: automated UI tests, clean-install test, upgrade test, uninstall test, and end-to-end agent collaboration test all pass.

## Current implementation status

Implemented on the isolated rebuild branch:
- Initial repository audit and product architecture specification.
- Provider connection/capability contract for ChatGPT, Claude, and Gemini.
- Owner-scoped SQLite project, agent, task, and event persistence in server/agent-office-store.js.
- Bounded implementer/reviewer revision cycle and independent verifier gate in server/agent-orchestrator.js.
- Automated tests for project isolation, persistence, task state transitions, provider capability gating, collaboration events, review/revision, and verification.
- Windows installer no longer launches the legacy Node/Ollama bootstrap automatically after installation.
- Windows build workflow now publishes the self-contained executable on pull requests and performs a startup smoke test.

Still not implemented:
- REDRO account registration, sign-in, session lifecycle, and hosted identity.
- Real consumer-account integrations for ChatGPT, Claude, or Gemini.
- A new primary Windows AI Studio desktop shell and redesigned workspace.
- Real provider-backed agent-to-agent execution and end-to-end acceptance testing.

The orchestration engine currently uses injected adapters; CI tests use mock adapters only. No external AI provider connection or complete REDRO AI Studio application is claimed as finished.

## UI preview milestone (2026-12-28)

Added `studio/index.html` as a standalone RTL Agent Office interface preview. It demonstrates the intended workspace hierarchy: overview, projects, agent office, connections, activity, project tasks, agent role cards, and a task composer. The task composer only adds local demo entries in the current page; it does not call the server or any AI provider. The UI displays a persistent preview notice and explicitly marks all sample agents as disconnected. Navigation is a visual preview and does not claim that the underlying sections or account workflows are implemented.

This file is a design/interaction preview, not the primary Windows desktop shell and not a production application. It must not be presented as a working account or provider integration. The remaining Phase 1–5 acceptance gates above are unchanged.
