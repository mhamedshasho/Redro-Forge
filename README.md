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
- Installable PWA manifest and service worker application-shell cache.
- Local project creation, listing, opening, and deletion.
- Project brief/requirements editor saved per project.
- Export one project or all projects as JSON.
- Import project files or a complete JSON backup.
- Project data persists in the current browser using localStorage.
- Chat composer connects to the local multi-provider AI bridge when configured.
- Offline file converter for PNG/JPG/WebP images and TXT/MD/JSON/CSV/TSV/HTML text formats; files are processed in the browser.

## Local multi-provider AI bridge

A dependency-free Node.js bridge is available in the server folder. It can coordinate Gemini, Groq, OpenRouter, Cerebras, and an optional local Ollama model. Configured providers answer in parallel, and a lead provider synthesizes successful answers. Hosted adapters are pinned to no-cost routes: Gemini 2.5 Flash free tier, Groq developer free tier, OpenRouter free-model routing, and Cerebras developer free tier; Ollama is local. No paid model selector is included. These plans are not unlimited or guaranteed forever. Free quotas, model eligibility, signup rules, and availability can change. Configure provider accounts with billing disabled if you require a hard no-charge boundary; this app cannot override third-party billing settings.

The bridge runs on the user's own computer, binds to 127.0.0.1 by default, and keeps provider keys in a local server/.env file. The PWA connects using a session-only local access token. No Cloudflare, Supabase, hosted database, or paid backend is used.

See [Local AI setup](./server/README.md) and [AI orchestration design](./docs/AI-ORCHESTRATION.md).

## Important limitations

- The local AI bridge source is committed, but it is not running on GitHub Pages. It must be installed and configured on the user’s own computer before chat can work.
- No cloud build, APK generation, account system, project password protection, or cross-device sync is implemented yet. The local AI bridge is a development foundation, not a finished autonomous code-builder.
- Project metadata and requirements are stored in this browser only. They are not encrypted and are unsuitable for secrets or sensitive data.
- JSON backups are manual; keep copies somewhere safe.
- File conversion currently supports common image and text/data formats only. PDF, DOCX, XLSX, PPTX, and archive conversion are not yet implemented.
- The service worker caches the application shell; it does not provide cloud backup.
- GitHub Pages has not been enabled or deployed by this commit.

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
