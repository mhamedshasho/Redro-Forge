# REDRO FORGE — Local AI Bridge

This is a personal local backend. It is not a hosted service and does not use Cloudflare, Supabase, or a database.

## Requirements

- Node.js 20.6 or newer
- At least one configured provider: Gemini API, Groq API, OpenRouter API, Cerebras API, or Ollama running locally.

The hosted adapters are pinned in code to the free-tier model routes: Gemini 2.5 Flash free tier, Groq developer free tier model, OpenRouter free router, and Cerebras developer free tier model. Ollama runs locally. No paid model selector or paid provider is included. Free quotas, account eligibility, and model availability can change. There is no way for a client application to guarantee that a third-party account will never charge if the account has billing enabled; use provider accounts without paid billing and monitor their usage pages. The bridge never attempts to bypass quotas.

## Setup

1. Copy .env.example to .env.
2. Add only the provider keys you have chosen to use.
3. Set FORGE_ACCESS_TOKEN to a long random secret.
4. Keep .env private and never commit it.
5. Run npm start from this directory.

The server binds to 127.0.0.1 by default and accepts only configured browser origins. Do not change the host to 0.0.0.0 unless you understand and intentionally configure LAN exposure.

## Multi-provider workflow

- All configured providers are queried in parallel, up to FORGE_MAX_PARALLEL.
- Successful independent answers are passed to one configured synthesis provider.
- If synthesis fails, the bridge returns the successful provider answers separately.
- A provider error does not cancel successful responses from other providers.
- The server does not store prompts or model responses.

## Security and privacy

- Provider API keys stay in the local .env file and are sent only from this local server to the selected provider.
- The browser talks to 127.0.0.1; provider keys are never sent to the browser.
- /api/chat requires FORGE_ACCESS_TOKEN.
- The local server has a request-size limit, a timeout, an origin allowlist, and a basic per-minute request limit.
- Prompts are sent to every enabled provider. Do not include passwords, private keys, or sensitive personal information.
- Free API providers are third parties. Their own privacy and retention policies apply.
- No local AI model is downloaded automatically. Ollama must be installed separately and the configured model must already be available.

## API

- GET /api/health — provider availability metadata, no keys.
- POST /api/chat — authenticated JSON body: { "prompt": "..." }.

This bridge is an early development component. Review the code and provider terms before using it with private project material.
