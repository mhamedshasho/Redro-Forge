# REDRO FORGE — Desktop Control Roadmap

## Target platform

Supported host target: Windows 10 and Windows 11. Initial secure local-control client target: native Android application. The existing browser/PWA remains the AI/workspace interface, not the TLS pinning security boundary. The first implementation stage uses PowerShell 5.1+ and built-in CIM/NetAdapter queries; screen capture and input control will use a separate native companion.

## Architecture decision

Keep the existing Node.js Desktop Agent for workspace files and bounded project tasks. Do not turn the HTTP agent into an unrestricted remote shell.

Add a separate, signed native Windows companion for capabilities that Node/browser APIs cannot safely provide:
- Capture the real Windows desktop with DXGI Desktop Duplication.
- Encode and stream video using hardware H.264 when available, with a software fallback.
- Establish a WebRTC peer connection; use a signaling service for session setup and ICE/STUN, with TURN only as a connectivity fallback.
- Receive touch-derived pointer/keyboard events over a dedicated WebRTC data channel.
- Inject only allowlisted mouse and keyboard events using Windows SendInput.
- Require a local confirmation on the PC before granting control, show a persistent control indicator, and provide an immediate local stop/revoke control.

The browser is the phone-side viewer/controller. It must not be presented as capable of controlling the Windows desktop by itself.

## Feature workstreams

### 1. Live screen on phone
- Low-latency WebRTC video, adaptive bitrate and resolution.
- Portrait/landscape responsive viewer, fit/fill, zoom, fullscreen and reconnect.
- Visible connection quality, frame rate, latency and direct/relayed transport status.
- No screen recording or persistence by default.

### 2. Touch and keyboard control
- Separate view permission from control permission.
- Touch tap = click; drag = pointer movement; long press/right-click; two-finger scroll.
- On-screen keyboard and modifier keys.
- Coordinate mapping must account for source resolution, display scaling and letterboxing.
- Host-side consent for every new control session; local revoke at all times.
- No hidden input, credential capture, or unattended control by default.

### 3. Desktop organization
- Inventory Desktop, Downloads, Documents and user-selected folders only.
- Propose grouping by file type, date and user-defined rules.
- Preview every move/rename plan before applying.
- Create an undo journal and support rollback.
- Never delete, overwrite, or move system folders, application data, hidden security files, or files outside approved roots.
- Duplicate detection should use hashes and report candidates; never auto-delete duplicates.

### 4. File organization and management
- Search, filter, sort, preview metadata and batch-select.
- Create folders, move and rename with explicit preview/confirmation.
- Optional backup copy before bulk changes.
- Protect Windows, Program Files, AppData, user profile secrets, .ssh, browser profiles, and application data.
- No arbitrary recursive cleanup.

### 5. Windows settings panel
Start with read-only diagnostics, then add narrow, documented actions:
- Display resolution/scaling and monitor inventory (read first; change only with confirmation and rollback timer).
- Sound output/input device selection and volume.
- Wi-Fi status and network diagnostics (no password extraction).
- Battery/power status and power-plan selection.
- Storage usage and startup-app inventory (disable only selected entries with confirmation).
- Windows Update status (view only initially).
- Theme, wallpaper and accessibility preferences.
- Each change must show current value, proposed value, impact, confirmation, result and rollback where supported.
- No registry editor, arbitrary PowerShell, security-disable controls, account/password changes, or administrator elevation in the first release.

## Delivery sequence

1. **Foundation and threat model:** native companion packaging, pairing, session grants, logs, local stop, update/signing strategy.
2. **Read-only diagnostics:** hardware/OS/display/storage/network inventory with privacy filtering.
3. **Screen streaming:** real Windows capture to Android browser over WebRTC; verify on the actual laptop and phone.
4. **Touch control:** explicit local approval, pointer mapping, keyboard, revoke and session audit.
5. **File manager:** browse/search/preview, then safe create/move/rename with undo.
6. **Desktop organizer:** dry-run proposals, user-approved batches and rollback.
7. **Settings:** individual allowlisted controls with per-setting confirmation and rollback.

## Deployment and operational requirements

- Keep signaling separate from media; do not send screen video through the existing in-memory desktop job queue.
- Use authenticated, short-lived pairing/session credentials and rate limits.
- Use HTTPS for the web client and authenticated outbound signaling from the host; avoid exposing an unauthenticated inbound desktop port.
- Use a persistent signaling service or shared state if the deployment scales beyond one server process.
- Treat TURN relay as a possible bandwidth/cost fallback; display whether a session is direct or relayed.
- The current Node.js Desktop Agent is not a native screen-capture or OS-control implementation. The diagnostics endpoint is read-only; screen capture, WebRTC streaming and OS input control require the native companion and real device testing.

## Research reference

Architecture pattern reviewed: https://github.com/jarethmt/asmltr/blob/8ef3857adb808dd0e0180f755a3b50778700dd5/docs/REMOTE-DESKTOP.md

The reference describes a native host agent, DXGI Desktop Duplication, WebRTC media/data channels, touch-to-pointer mapping, Windows SendInput, separate view/control grants, and explicit local consent. It is an implementation design reference, not an official Windows specification or a security audit.

## Implementation status — 2026-12-01

- [x] Read-only Windows diagnostics endpoint and model tool are present in the Node.js Desktop Agent path.
- [x] Browser UI exposes a manual diagnostics action after the local agent connects.
- [x] AI-requested diagnostics require an explicit browser confirmation before the report is sent to the managed AI service; machine name, disk volume labels and network adapter names are excluded.
- [x] Added the first visible .NET 8 Windows Forms Companion shell under companion/RedroForge.Companion; it runs asInvoker and clearly states that pairing, remote commands, capture and input are not implemented.
- [x] Added typed, separate session capabilities, a maximum 15-minute grant model, local approval prompt, and local JSONL audit logging. Approval is durably logged before activation; audit failure blocks a new grant. Revocation is fail-closed in memory. This layer is not yet connected to network transport.
- [x] Added `OneTimePairingCodeService`: eight cryptographically random digits, two-minute expiry, salted SHA-256 hash held in memory, constant-time hash comparison, five-attempt limit, single-use consumption, and explicit revoke. It is not wired to the phone, server, or approval UI.
- [ ] Wire one-time pairing to authenticated outbound signaling; add TLS-protected exchange, short-lived session credentials, replay protection, visible active-session state, and immediate local revoke.
- [ ] Implement cloud-mediated file upload/download with chunking, checksum verification, resumable transfer, user-selected destination and safe file-name/path handling.
- [ ] Add explicit Windows document-open action for user-selected files (including Microsoft Word when installed); PDF import/convert and inserting extracted PDF text into a Word document must remain distinct user-confirmed actions.
- [x] Add the initial native Android project, camera-based QR scanner, local endpoint/fingerprint/challenge/expiry validation, and automated debug APK workflow.
- [ ] Implement the Windows TLS host and QR issuer, then connect Android using scoped certificate pinning and challenge redemption. The current Android app does not yet pair or control the PC.
- [ ] Run node --check on both server entry points and perform authenticated endpoint tests on Windows 10 and Windows 11.
- [ ] Build and sign the native Windows companion. The current shell has not been built or tested on Windows.
- [ ] Add an authenticated outbound companion channel for phone-initiated power commands; do not use the phone browser's localhost connection as a remote transport.
- [ ] Keep remote power controls disabled in the phone UI until the companion channel is implemented and tested.
- [x] Add task-aware model selection and ordered fallback candidates for compatible chat-completions providers; retry on quota/rate-limit, transient server and network failures.
- [ ] Add durable task checkpoints and idempotent tool execution so a restart or model switch resumes from the last completed operation without repeating unsafe side effects.

Do not treat the diagnostics path as verified until the Windows host test passes. Do not enable power, screen, or input actions until the network channel and its local consent/revoke controls are implemented and tested.


## Additional AI product work — 2026-12-01

### Implemented in managed Node service
- [x] Add a bounded exact-response cache for safe direct text answers only; bypass tool messages, tool calls and likely time-sensitive requests.
- [x] Add per-task output-token ceilings and a global fallback ceiling.
- [x] Add optional Langfuse usage/latency/cache telemetry without recording prompts, completions, file contents or tool arguments.
- [x] Allow the managed OpenAI-compatible upstream to be configured with `FORGE_LLM_BASE_URL`, enabling a separately deployed LiteLLM gateway without exposing provider credentials in the client.
- [ ] Deploy and load-test LiteLLM as the managed gateway; configure model aliases, provider credentials, budgets and fallback policy on the server.
- [ ] Add GPTCache semantic caching only after isolation, privacy, freshness and false-hit evaluation; exact cache is the only active cache today.
- [ ] Package and benchmark a Microsoft LLMLingua compression worker; preserve system policy, latest user message, tool schemas, code and exact tool outputs.
- [ ] Run Langfuse ingestion integration tests against the selected deployment and verify usage field compatibility across providers.
- [ ] Add per-task cost/quality evaluations and regression thresholds before automatically changing model routing.

### Expressive avatar
- [ ] Select or create a licensed VRM character asset suitable for Redro branding.
- [ ] Integrate Three.js and `@pixiv/three-vrm` with lazy loading and a static fallback.
- [ ] Connect avatar states to listening, thinking, tool execution, success, clarification and correction events.
- [ ] Add speech lip-sync only when audio playback is active; pause rendering when hidden and honor reduced-motion settings.
- [ ] Test battery, memory and frame rate on representative Android devices before enabling 3D by default.

### Product onboarding / zero-configuration target
- [ ] Replace end-user provider/API configuration with a managed account and server-side provider configuration.
- [ ] First-run Windows setup: install Companion, sign in, pair once, review permissions; subsequent use should require no terminal commands or API key entry.
- [ ] Keep provider secrets, Langfuse credentials, LiteLLM configuration and model routing exclusively in managed deployment secrets.
- [ ] Add health checks and a clear service state for AI availability, PC connectivity and model fallback; never imply unlimited quota.


## Local-first workstation and application management — 2026-12-01

### Product decision
The Windows PC is the source of truth for work data and execution. The phone is a remote console and should not become the primary data store. Cloud services may provide AI inference and authenticated relay only; they must not be the only copy of user projects, conversations, settings, task history or backups.

### Local persistence foundation
- [x] Add Storage/LocalWorkspaceStore.cs to the Windows Companion foundation.
- [x] Store data under the user's LocalAppData Redro/Forge directory, independent of browser cache.
- [x] Write through a temporary file and atomic replacement.
- [x] Keep up to 20 rolling local backup snapshots and validate the backup envelope before restore.
- [ ] Connect conversations, projects, task checkpoints, app settings, file-operation journal and AI memory to the local store.
- [ ] Add UI for backup status, browse/restore, scheduled backup and export to a user-selected external drive.
- [ ] Encrypt sensitive tokens and credentials with Windows DPAPI/Credential Manager; do not put secrets in ordinary JSON.
- [ ] Add schema migrations, corruption recovery and automated restore tests.
- [ ] Keep optional cloud sync off by default; local data must remain usable without it.

### Local task execution and creative applications
- [ ] Add a host-side task runner with typed, allowlisted capabilities rather than unrestricted shell access.
- [ ] Detect installed applications, versions, file associations and supported automation interfaces.
- [ ] Add CorelDRAW integration as a dedicated capability: detect installation, open user-selected CDR/SVG/PDF/EPS assets, create/export supported documents, and automate only through documented CorelDRAW SDK/VBA/COM interfaces available in the installed edition.
- [ ] For unsupported CorelDRAW actions, explain the limitation and open the relevant document/UI rather than pretending the operation completed.
- [ ] Route image creation to an installed local image model/runtime when available; otherwise disclose that a cloud inference call is required. Check GPU, VRAM, RAM and disk requirements before offering local generation.
- [ ] Keep source assets, prompts, intermediate files and final exports on the PC by default. Never upload user artwork without a clear action and disclosure.
- [ ] Add app-specific adapters only when a reliable documented interface exists; do not automate arbitrary UI coordinates as the default integration.

### Windows setup and software manager
- [ ] Deliver a signed Windows installer/bootstrapper that installs the Companion and required runtime prerequisites without terminal commands.
- [ ] First-run wizard detects Windows version, architecture, RAM, free disk space, GPU and required runtimes.
- [ ] Use trusted vendor installers and Windows Package Manager (winget) sources where applicable; verify publisher, package identity, signature and download hash when available.
- [ ] Provide install, update, repair, uninstall and dependency status in one visible dashboard.
- [ ] Download packages in the background only after the user chooses the requested software; show source, publisher, size and required permissions.
- [ ] Request elevation only for the specific installer action that requires it, through standard Windows UAC. Never suppress UAC or elevate the entire Companion.
- [ ] Support licensed software such as CorelDRAW only through official installer/account/licensing flows. Do not bypass activation, license checks or vendor protections; the user may need to sign in or approve a license.
- [ ] Create restore points or app-specific rollback plans where supported; record every change and provide uninstall/rollback options.
- [ ] No unattended installation of unknown packages, drivers, cracked software, security tools or system components.

### Local-first guarantees and boundaries
- Work files and backups stay on the PC by default.
- Phone access uses encrypted authenticated outbound connection; remote tasks execute on the PC.
- Cloud AI inference can receive only the context required for a task, with user-visible disclosure and local-only mode when a compatible local model is installed.
- "Do everything automatically" means orchestrating supported, trusted, reversible tasks. It does not mean bypassing Windows UAC, license activation, account sign-in, vendor terms or explicit security approvals.


## First-install automatic pairing and network compatibility — 2026-12-01

### User requirement
The first Windows installation must prepare the PC-to-Forge connection after explicit user approval. The normal setup must not require a VPN, router port-forwarding, terminal commands, manual API keys, or manual network configuration.

### Installer and elevation model
- [ ] Ship one signed Windows installer/bootstrapper for Windows 10 and 11.
- [ ] Detect OS edition/build, architecture, .NET runtime, disk space and network reachability before changing the system.
- [ ] Install the Companion and required runtime prerequisites from verified vendor sources.
- [ ] Register a visible Windows background service or scheduled startup component with least privilege; keep the interactive tray/UI separate from the service.
- [ ] Use standard Windows UAC only for specific machine-wide installation/service-registration tasks. Explain the requested permission and publisher before elevation.
- [ ] Never disable UAC, Windows Defender, Firewall, certificate validation or other security controls.
- [ ] Keep the service outbound-only. Do not create router port forwards or expose an unauthenticated inbound listener.
- [ ] Store device identity and refresh credentials with Windows DPAPI/Credential Manager, not plaintext configuration files.
- [ ] Show the service state, connected account/device, last successful contact, and a one-click disconnect/unpair control.

### VPN-free connection design
- [ ] Prefer ordinary outbound HTTPS/WSS over TCP 443 with valid publicly trusted TLS certificates.
- [ ] Do not require VPN, private network membership, inbound firewall rules, static IP addresses or router configuration.
- [ ] Add a first-run connectivity test to the actual managed API and signaling endpoints; a generic internet check is not sufficient.
- [ ] Support documented, policy-compliant regional endpoints and failover endpoints operated by Redro or its approved providers.
- [ ] Use bounded exponential backoff with jitter and clear offline status; queue only safe, idempotent work locally.
- [ ] For remote desktop media, attempt WebRTC direct connectivity and use an authenticated TURN relay only when required and reachable; keep signaling and media health visible.
- [ ] Do not use domain-fronting, deceptive traffic masquerading, untrusted proxy chains, certificate bypass, or other techniques intended to disguise traffic or evade network controls.
- [ ] If the ISP or national network blocks all approved service endpoints, report that the service is unreachable and preserve local-only operation. No software can guarantee connectivity through a network that blocks every available route.

### First-run experience
1. User downloads and launches the signed installer.
2. Installer verifies publisher/signature and performs a compatibility/connectivity check.
3. User approves the clearly described UAC request where required.
4. Installer installs and starts the Companion service.
5. Companion displays a one-time pairing code and the user confirms the phone pairing.
6. Phone and PC establish an authenticated device relationship; tokens are stored securely and can be revoked.
7. A final health check confirms AI service, PC channel and optional media relay independently.

No API key, terminal command, VPN, router setting or manual firewall exception should be requested from the end user in the normal supported setup. If a network restriction prevents the approved HTTPS endpoints from being reached, show a clear diagnostic instead of silently attempting to bypass the restriction.
