# REDRO FORGE

**Personal AI software engineering workspace by Redro.**

> Proprietary project — all rights reserved. No license is granted to third parties.

REDRO FORGE is a personal-first application-building assistant. The repository is intentionally **public** as requested; its source is visible, but the proprietary notice does not grant reuse rights.

## Product direction

- PWA-first experience, with an Android APK as a later delivery target.
- Chat-first interface with a focused, minimal workflow.
- AI-assisted application development from natural-language requirements.
- Project-aware tooling that selects suitable frameworks and tools.
- Device-aware planning and build configuration.
- Automated test, diagnose, repair, and retest workflow.
- Hybrid local/cloud AI architecture, selected per task.
- Cloud builds for distributable application artifacts.
- Deliverables planned as runnable builds and source archives.
- Separate project workspaces and independent project protection.
- Each conversation starts independently; project files remain stored separately.

## Current MVP foundation

- Responsive Arabic-first dark interface with Redro red accents.
- Installable PWA manifest and service worker application-shell cache, with a one-tap install action when the browser supports it.
- Local project creation, listing, opening, and deletion.
- Project brief/requirements editor saved per project, with automatic save while typing.
- Export one project or all projects as JSON.
- Import project files or a complete JSON backup.
- Project data persists in the current browser using localStorage.
- Built-in offline project planner: accepts a project idea, creates a structured Arabic project brief, and saves it without a computer, API key, account, or server.
- Project-type-aware standalone HTML prototype generation for inventory, booking, finance, shop, tasks, education, chat/contact lists, portfolio pages, and generic apps.
- Generated prototypes include structured type-specific fields, workflow-specific statuses, local records, create/edit/delete, search, JSON export/import, and legacy local-data migration.
- Unified AI orchestration for OpenAI, Anthropic, Gemini, Groq, OpenRouter, Cerebras, Mistral, DeepSeek, Together, Fireworks, SambaNova, NVIDIA NIM, Hugging Face, xAI, Perplexity, Cohere, Ollama, and custom OpenAI-compatible endpoints. Configured providers are queried in bounded parallel batches and their answers are synthesized.
- AI application build pipeline: one lead model generates a structured multi-file project, the other configured models review it, and the lead model attempts a repair pass before packaging source files into a ZIP.
- In-app provider manager to save API keys to the local server's ignored .env file and test each connection. API keys are never sent to the PWA or committed to GitHub.
- Syrian Arabic response style, browser speech-to-text, spoken answers, voice-output toggle, and immediate stop control.
- Prompts are kept locally while provider quotas are exhausted and automatically retried; they resume when the PWA is reopened.
- Offline image/text conversion plus local PDF-to-editable-DOCX/TXT conversion with text extraction and Arabic/English OCR for scanned pages. PDF conversion uses the local Node service and does not require a license, access token, API key, or .env configuration. OCR language data is fetched automatically on first use.

## Local multi-provider AI bridge

A local Node.js bridge is available in the server folder. It coordinates Gemini, Groq, OpenRouter, Cerebras, and an optional local Ollama model. It prioritizes Ollama when enabled, queries providers in small parallel batches, aims for two successful independent answers, and uses Ollama for synthesis when available to conserve hosted API quota. Provider quota failures trigger cooldowns and saved prompts are retried automatically; pending prompts are resumed when the PWA is reopened. Hosted adapters are pinned to no-cost routes: Gemini 2.5 Flash free tier, Groq developer free tier, OpenRouter free-model routing, and Cerebras developer free tier; Ollama is local. No paid model selector is included. These plans are not unlimited or guaranteed forever. Free quotas, model eligibility, signup rules, and availability can change. Configure provider accounts with billing disabled if you require a hard no-charge boundary; this app cannot override third-party billing settings.

The bridge runs on the user's own computer, binds to 127.0.0.1 by default, and keeps provider keys in a local server/.env file. The PWA connects using a session-only local access token. No Cloudflare, Supabase, hosted database, or paid backend is used.

See [Local AI setup](./server/README.md) and [AI orchestration design](./docs/AI-ORCHESTRATION.md).

## Signed license system

The repository remains public by design. A local Ed25519 license issuer creates signed license files for the owner and invited licensees. The private signing key is generated and retained on the owner’s computer; the public key is configured in the local server. The optional local AI chat, provider configuration, and application build endpoints verify the signed Forge license server-side. PDF conversion is not licensed and does not use the AI access token. This is a practical access-control layer, not a guarantee against source-code copying or deliberate client modification while the repository is public.

Run `npm run bootstrap` in the `server` folder for the owner setup. Licensees use `npm run setup:licensee -- --public-key=...` with the owner’s public key. See [license and PDF setup](./server/README.md).

## Important limitations

- The offline planner and downloadable single-file prototype generator run directly in the browser without a computer, API key, account, or local server. Generated prototypes use browser localStorage on the device where they are opened.
- AI-assisted multi-file source generation and multi-model code review are implemented through the local bridge and require at least one configured provider API key or a running Ollama model. The pipeline returns a ZIP of generated source files. Automated execution of generated projects, APK builds, and cross-device sync are not implemented. The offline template generator remains available without AI.
- The optional multi-provider AI bridge still runs at `http://127.0.0.1:8787` and requires a separately configured computer. PDF conversion uses the same local service but does not require AI credentials or licensing. The local license system protects only the AI chat endpoint; it is not DRM that can prevent someone from modifying publicly visible client source.
- Project metadata and requirements are stored in this browser only. They are not encrypted and are unsuitable for secrets or sensitive data.
- Offline licenses cannot be remotely revoked after distribution. To invalidate previously issued licenses, the owner must rotate the signing key and issue new licenses.
- JSON backups are manual; keep copies somewhere safe.
- PDF conversion currently supports PDF to DOCX/TXT only. DOCX/XLSX/PPTX input conversion and archive conversion are not implemented. The local Node service must be running; scanned PDFs need an internet connection for the first automatic OCR-language download.
- The service worker caches the application shell; it does not provide cloud backup.
- GitHub Pages has not been enabled or deployed by this commit. The static PWA can be hosted on Pages; the local AI bridge still needs to run on the user’s computer.

## Development principles

- Build a working MVP before expanding.
- Prefer sensible technical defaults; ask only about decisions that materially affect goals, privacy, data, or cost.
- Never claim a build, test, deployment, or fix succeeded unless it was actually verified.
- Never delete project data or important files without explicit approval.
- Never expose provider credentials or secrets in client-side code.
- Do not enable paid infrastructure or public deployment without explicit approval.

## Ownership

Copyright (c) 2026 Muhammad Shasho. All rights reserved.

See [LICENSE](./LICENSE). Repository visibility is public by choice; access does not grant permission to copy, modify, use, or redistribute the project.
