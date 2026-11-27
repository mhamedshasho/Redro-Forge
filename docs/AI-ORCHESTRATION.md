# REDRO FORGE AI Orchestration

## Goal

One personal AI workspace that can coordinate multiple free-tier hosted APIs and an optional local model. No Cloudflare, Supabase, hosted database, or paid infrastructure is part of this design.

## Execution model

1. The user submits one task to REDRO FORGE.
2. The local bridge prioritizes Ollama when enabled, then queries a small batch of available providers in parallel.
3. The router targets two successful answers; it only tries additional providers if the first batch does not return enough usable results.
4. Failed or rate-limited providers are isolated; successful answers remain available. Providers reporting exhausted quotas are temporarily cooled down.
5. A selected successful provider acts as lead reviewer and synthesizes the independent responses. Ollama is preferred for synthesis to conserve hosted API quota.
5. If synthesis fails, the interface can still present the independent responses.
7. If all providers are temporarily unavailable, the PWA retains the prompt locally and retries after the cooldown; it resumes on the next app launch.\n8. No provider is treated as authoritative. The result should be checked and tested.

## Initial provider adapters

- Google Gemini API
- Groq API
- OpenRouter API
- Cerebras API
- Ollama local runtime

Hosted adapters are pinned to the provider free-tier routes; Ollama is local. No paid model selection is implemented. Free-tier quotas, account eligibility, and model availability may change. The app cannot control billing settings on a third-party account; configure each provider account to prevent paid usage.

## Why the local bridge exists

A static PWA cannot safely protect third-party API keys. The local Node.js bridge keeps provider credentials in a local .env file and makes provider requests from the user's own machine. It binds to loopback by default and exposes only a small authenticated API to the PWA.

## Explicit non-goals

- No Cloudflare Workers.
- No Supabase database or authentication.
- No paid hosted backend.
- No public multi-user service.
- No hidden storage of prompts or responses.
- No promise of unlimited free AI usage.

## Next engineering steps

- Connect the PWA composer to the local bridge and show provider status.
- Add a session-only access-token field.
- Add task routing profiles (coding, debugging, planning, review) without silently sending sensitive content.
- Add structured project file operations with explicit user approval for destructive changes.
- Add test execution in an isolated local workspace.
- Add optional local Ollama model discovery and health checks.
