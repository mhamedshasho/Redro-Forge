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
7. If all providers are temporarily unavailable, the PWA retains the prompt locally and retries after the cooldown; it resumes on the next app launch.
8. No provider is treated as authoritative. The result should be checked and tested.

## Provider adapters

The provider catalog supports OpenAI, Anthropic, Google Gemini, Groq, OpenRouter, Cerebras, Mistral, DeepSeek, Together AI, Fireworks AI, SambaNova, NVIDIA NIM, Hugging Face, xAI, Perplexity, Cohere, Ollama, and custom OpenAI-compatible endpoints. Provider model names can be overridden. The in-app provider manager saves credentials only on the local server and supports a live connection test.

No claim is made that every provider is free. Some APIs require billing, have trial quotas, or change model availability. The router never bypasses provider quotas or billing limits.

## Collaborative build pipeline

1. A build request is sent to the lead configured model, with Ollama preferred when enabled.
2. The lead model returns a structured multi-file source project, not a prose plan.
3. Every other configured provider reviews the generated files in bounded parallel batches.
4. Review findings are consolidated and sent back to the lead model for one repair pass.
5. The final source files are validated for safe relative paths, file count, and size, then packaged into a ZIP download.
6. Generated projects are not automatically executed. Users must review and test them before production use.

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
