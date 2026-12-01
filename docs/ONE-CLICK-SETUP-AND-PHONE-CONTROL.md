# REDRO FORGE — One-Click PC Setup and Phone Pairing

## Product requirement

The Windows user must not need to install Node.js, open PowerShell, create tokens, configure ports, edit environment variables, or understand networking. The supported experience is:

**Install → Review and approve setup → Scan QR → Connected**

The Companion owns PC preparation. The phone owns pairing and remote interaction. The user approves setup and each privileged remote-control session.

## First-run Windows experience

1. User downloads the signed Windows x64 installer from the official Redro Forge release channel.
2. Installer installs per-user where possible and launches Companion.
3. Companion performs a read-only preflight:
   - Windows version and architecture.
   - Required runtime/components.
   - Network reachability to the configured Forge HTTPS/WSS endpoints.
   - Screen-capture and input-control capability availability.
   - Available disk space and update status.
4. Companion presents a plain-language setup summary: components to install, permissions required, network destinations, data stored locally, and features that will become available.
5. User explicitly approves setup. Any Windows elevation prompt must be the genuine OS consent prompt and only appear when a specific approved operation requires it. Never bypass UAC or retain administrator privileges.
6. Companion installs or provisions the required signed components, creates a per-install device identity, protects credentials with DPAPI/Credential Manager, and configures a visible per-user background process.
7. Companion starts an outbound authenticated TLS connection to the configured signaling service. No inbound router port or firewall exception is required.
8. Companion requests a short-lived pairing challenge and displays both a QR code and a human-readable one-time code.
9. User opens the official Forge phone app/PWA and scans the QR code or enters the code.
10. The PC shows the phone identity and requested capabilities. User approves pairing.
11. Both sides receive separate role-scoped credentials. Tokens are short-lived/rotatable, stored securely, and revocable. Pairing codes are single-use, expire quickly, and are rate-limited.
12. The phone shows the PC as connected and offers the available features. The PC displays a persistent session indicator and an immediate stop/revoke control.

## Phone experience

The phone should offer three coordinated modes:

- **AI assistant:** send natural-language tasks to the managed Forge agent; show progress, requested approvals, tool activity, and results.
- **Live desktop:** view the real Windows display over WebRTC with adaptive resolution/bitrate, reconnect, fullscreen, and quality/latency status.
- **Touch control:** map touch, drag, right-click, scroll, and virtual keyboard input to the PC. Screen viewing and input control are separate capabilities.

The user can move between AI and live desktop without pairing again. The AI must not silently take over input while a human control session is active. Conflicting control requests must be serialized and visibly indicated.

## Consent and safety model

- Setup consent is distinct from device pairing and from each remote-control session.
- Pairing does not automatically grant screen view, input control, or power actions.
- Grant each capability separately and for a limited duration.
- Show a persistent on-PC indicator while screen viewing or input control is active.
- Provide a local stop button that immediately revokes the active session.
- Never enable hidden monitoring, credential capture, arbitrary remote shell, UAC bypass, security disabling, or unattended privileged actions.
- Sensitive actions require a clear preview and explicit confirmation.
- Keep an append-only local audit trail of session starts, approvals, revocations, and action categories without recording screen contents or typed text.

## Network and service architecture

- Companion initiates outbound HTTPS/WSS only; do not require inbound port forwarding.
- Use WebRTC for low-latency screen media and input data. Use a signaling service for session setup and ICE; TURN is a relay fallback when direct peer connectivity is unavailable.
- Do not route screen video through the model/tool job queue.
- If approved endpoints are blocked or unreachable, report the exact connectivity stage and remain in local-only mode. Do not attempt censorship circumvention, domain-fronting, certificate bypass, or covert tunneling.
- Pairing/device records must be durable and transactionally consistent. An in-memory registry is not production-ready and cannot support reliable multi-instance deployment.
- Device tokens must be bound to account/device ownership, role, expiry, and revocation state. Phone and PC credentials must be distinct.
- The Companion must not trust instructions merely because they arrive over an authenticated channel; validate message schemas, sequence numbers, expiry, capability grants, and operation allowlists.

## Packaging requirement

The installer must deliver a self-contained user experience. Do not make Node.js a manual prerequisite. Preferred direction:

1. Keep the native .NET Companion as the visible app and lifecycle owner.
2. Bundle the Desktop Agent runtime or replace its required functionality with native .NET modules.
3. If a Node runtime remains necessary, ship a pinned, verified portable runtime as part of the signed installer and launch it as a managed child process. Do not download and execute arbitrary runtimes during first launch.
4. Verify hashes/signatures for every packaged component and update.
5. Provide clear repair, update, uninstall, and diagnostics flows.

## Delivery gates

### Gate A — Installer and first-run setup
- Self-contained install with no manual Node.js or terminal steps.
- Preflight and consent summary.
- Managed component installation and repair.
- Clear progress, failure recovery, and diagnostics.

### Gate B — Durable pairing
- Production database-backed pairing and device registry.
- QR and one-time code, expiry, rate limits, ownership, distinct PC/phone tokens, refresh and revoke.
- Companion UI integration and phone UI integration.
- End-to-end tests across server restart and reconnect.

### Gate C — Persistent outbound Companion connection
- WSS client integrated with secure credential storage and lifecycle.
- Heartbeats, bounded reconnect, server protocol validation, update and revoke handling.
- Visible connection status and local stop.

### Gate D — Live screen
- Windows capture and WebRTC stream to Android browser.
- Adaptive bitrate, resolution and network diagnostics.
- No recording by default.

### Gate E — Touch and AI-assisted control
- Separate screen-view and input-control grants.
- Pointer/keyboard mapping and local approval.
- AI task execution coordinated with the same capability and consent model.
- Session serialization, audit, stop/revoke, and reconnect tests.

### Release acceptance criteria

A nontechnical user can install the official package, approve a clearly explained setup, pair a phone by scanning a QR code, and reach a truthful connected state without installing Node.js or typing commands. Live screen and input control are only marked available after end-to-end tests on a real Windows PC and Android phone. Never display a simulated success state.
