# Provider Connection Matrix

This document defines the acceptance contract for connecting a user's existing consumer AI accounts to REDRO AI Studio.

## Non-negotiable account model

- The user signs in to REDRO first.
- The user then explicitly connects each AI provider account from inside the REDRO workspace.
- REDRO must not request provider passwords in its own forms.
- Provider authentication must happen on the provider's own origin using a supported sign-in flow.
- REDRO must not scrape, export, replay, or upload cookies, local-storage tokens, browser profiles, or private session material.
- Provider credentials and REDRO account credentials are different security domains.
- A provider connection is not considered usable until a capability check has succeeded.

## Initial providers

| Provider | Existing consumer account | Authentication strategy | Agent execution status |
|---|---|---|---|
| ChatGPT | User's own ChatGPT account | Provider-hosted sign-in only; validate an officially supported integration surface | Not implemented; do not claim connected |
| Claude | User's own Claude account | Provider-hosted sign-in only; validate an officially supported integration surface | Not implemented; do not claim connected |
| Gemini | User's own Google/Gemini account | Provider-hosted sign-in only; validate an officially supported integration surface | Not implemented; do not claim connected |

## Why a logged-in web page is not automatically an agent API

A user being signed into a provider website does not itself grant REDRO permission or a stable technical interface to send prompts, read responses, upload files, or automate actions. Consumer websites may block embedding, restrict automation, change markup without notice, require interactive challenges, or prohibit certain forms of scripted use.

Therefore:
- Do not use hidden/private endpoints or reverse-engineered internal APIs.
- Do not bypass CAPTCHA, MFA, rate limits, or access controls.
- Do not automate provider UI in ways disallowed by provider terms.
- Do not tell the user an account is connected merely because a web page opened.
- If only ordinary browsing is supported, label it "Open provider" rather than "Agent connected".
- Enable agent-to-agent task execution only for a provider adapter whose permitted capabilities have been tested.

## Adapter capability contract

Every provider adapter must declare and test these independent capabilities:

- `authentication`: user can authenticate directly with provider.
- `session_persistence`: provider session remains available after REDRO restart without exporting secrets.
- `send_message`: permitted, reliable way to submit a task.
- `read_response`: permitted, reliable way to retrieve the full response.
- `file_input`: permitted file attachment support, if any.
- `streaming`: reliable incremental response support, if any.
- `cancellation`: ability to stop an in-flight operation, if any.
- `terms_reviewed_at`: date and reference for current provider terms review.
- `last_verified_at`: date of the last automated and manual compatibility test.

Capabilities must default to false. A provider must never inherit capabilities from another provider adapter.

## User experience states

1. Not connected — offer a provider-hosted sign-in flow.
2. Authentication required — ask the user to sign in again.
3. Connected, browsing only — provider can be opened, but REDRO cannot dispatch agent work.
4. Connected, agent-ready — only the individually verified capabilities are enabled.
5. Temporarily unavailable — preserve project state and show a retry action.
6. Disconnected — revoke the local connection and clear its isolated local profile when the user confirms.

## Agent orchestration rules

The orchestrator may dispatch work only to agents whose adapters advertise both `send_message` and `read_response`. It must:
- Persist task assignment before dispatch.
- Give each agent a scoped task brief and acceptance criteria.
- Record the provider, adapter version, task ID, and timestamps.
- Never share another provider's session data with an agent.
- Store results as untrusted inputs until reviewed.
- Require artifact checks and review before marking a deliverable complete.
- Resume from durable checkpoints after restart.
- Respect user cancellation and provider errors.

## Implementation gate

Do not ship fake login buttons or simulated green "Connected" badges. The first production provider adapter must pass:
1. Sign-in on the provider's own domain.
2. REDRO restart and session persistence test.
3. A real permitted prompt/response round trip.
4. A provider disconnect and re-authentication test.
5. A security review proving credentials and session secrets are not sent to REDRO backend logs or database.
6. A current provider-terms review.
7. A UI test that displays the correct capability state when automation is unavailable.

Until those gates pass, provider connections remain explicitly marked as planned or browsing-only.
