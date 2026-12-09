# REDRO FORGE Windows Companion

This directory contains the first native Windows application shell for Windows 10 and Windows 11.

## Current status

The app is a visible .NET 8 Windows Forms foundation. It does not pair with a phone, open a network listener, connect to a signaling server, execute remote power actions, capture the desktop, or inject input.

The security layer defines separate ViewScreen, ControlInput, and PowerActions capabilities, time-limited grants (maximum 15 minutes), a local Yes/No approval prompt, and a local JSONL audit trail under %LOCALAPPDATA%\\Redro\\Forge\\Logs. Closing the app revokes in-memory grants. `Security/OneTimePairingCodeService.cs` generates an eight-digit code with a cryptographically secure random generator, stores only a salted SHA-256 hash in memory, expires after two minutes, allows at most five failed attempts, compares hashes in constant time, and consumes the code on successful validation. The code service is not connected to a phone, UI, or signaling server; it does not establish a remote session or authorize any operation.

## Build

Requirements: Windows 10/11 and the .NET 8 SDK with the Windows Desktop workload.

From the repository root:

```powershell
dotnet build .\companion\RedroForge.Companion\RedroForge.Companion.csproj
```

The application runs as the current user (asInvoker) and does not request administrator privileges.

## Security gates before remote features

1. Connect the one-time pairing-code primitive to authenticated outbound transport with TLS, short-lived session credentials, and replay protection.
2. Connect incoming pairing requests to the local approval prompt.
3. Keep a persistent visible session indicator and an immediate local stop/revoke control.
4. Keep power, screen-view, and input-control grants separate.
5. Add transport-level rate limits and expiry, then test revoke and reconnect behavior.
6. Do not add a general-purpose shell, hidden operation, or unattended control.


## Local data foundation

The Companion now includes a local workspace persistence primitive at Storage/LocalWorkspaceStore.cs.

- Data root: %LOCALAPPDATA%\Redro\Forge
- Main file: workspace.json
- Rolling snapshots: Backups\workspace-*.json (up to 20)
- Writes use a temporary file followed by atomic replacement.
- Restore validates the Redro Forge backup format/version before replacing the current workspace file.

The Companion UI now reads the local workspace store at startup, displays the backup count, and provides a button to open the data directory. Restoring a backup first creates a safety copy of the current workspace, validates the backup envelope and data field, then replaces the active file through a temporary file. This is still not wired to browser chat history, projects, task checkpoints, app settings or the PWA. Workspace JSON is not encrypted; credentials and tokens must remain separately protected with DPAPI or Windows Credential Manager. Automated restore and crash-recovery tests are still required.


## Secure outbound control channel foundation

The Companion now includes `Networking/OutboundControlChannel.cs`, a .NET WebSocket client foundation with these constraints:

- Accepts only a `wss://` endpoint; it does not open an inbound listener or require router port forwarding.
- Obtains a short-lived bearer credential from an injected credential provider; it does not ask the user to paste API keys.
- Reconnects with bounded exponential backoff and jitter.
- Enforces a 64 KiB maximum text control frame and responds to the minimal `ping` health frame.
- Does not execute received messages, invoke shell commands, capture the screen, or control input.

### Integration status and important limitation

The channel is now wired into `MainForm`: when `FORGE_CONTROL_URL` is a valid `wss://` URL, the Companion loads the DPAPI-protected device credential, starts the outbound channel, displays connection state, requests local approval for `session_request`, and routes allowlisted commands through the guarded executor. Without a valid URL or credential it remains in local-only mode. A WSS client alone cannot defeat ISP or national-network blocking; if the approved endpoint is unreachable, the Companion remains local-only and reports the failure clearly.


## Per-user credential protection and Windows build pipeline

- `Security/SecureCredentialStore.cs` stores the device ID, access token and expiry as a DPAPI-protected blob using `DataProtectionScope.CurrentUser`. The credential is therefore tied to the Windows user profile that protected it.
- Expired or unreadable credentials are rejected and deleted. The credential store does not issue, refresh, or revoke server tokens; those lifecycle operations still need a managed pairing service.
- The Companion project references `System.Security.Cryptography.ProtectedData` 8.0.0.
- `.github/workflows/companion-build.yml` builds and publishes a self-contained Windows x64 artifact on relevant pushes or manual workflow dispatch.

### Current boundaries
There is still no production WSS endpoint, account authentication, token refresh/revocation endpoint, Windows service installer, code-signing certificate, screen streaming, or input-control implementation. The workflow builds and tests the Companion, but the endpoint and phone protocol still need an end-to-end deployment test. Do not distribute an unsigned build as a trusted installer.


## Windows installer

The Companion workflow now also compiles a per-user Windows installer using Inno Setup.

- Installer artifact: `RedroForge-Setup-win-x64`
- Portable artifact: `RedroForge-Companion-win-x64`
- The installer targets Windows x64 and installs under the current user's `%LOCALAPPDATA%\Programs` directory.
- It uses `PrivilegesRequired=lowest`; it does not request administrator elevation or register a Windows service.
- A Start Menu shortcut is created. A desktop shortcut is optional and unchecked by default.
- The installer offers to launch the Companion after installation.
- It does not configure automatic startup or establish a phone connection.

The installer is not code-signed yet. Windows SmartScreen may show an unknown-publisher warning. Verify that the download comes from this repository's Actions artifact before running it. The installer only packages the current Companion foundation; remote phone pairing/control is not implemented.

### External workspace backup controls

The Windows Companion UI now provides explicit JSON backup export and restore actions.

- Export writes a copy of the current Companion workspace.json to a user-selected location.
- Restore validates the Redro Forge envelope (format, version, and non-null data) before replacing the active workspace.
- Restore asks for confirmation and creates a safety copy of the current workspace first.
- These controls apply only to the Companion local workspace file. They do not yet import/export PWA browser projects, chat transcripts, or browser storage.
