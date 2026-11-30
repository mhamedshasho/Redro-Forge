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

This is a storage foundation only. It is not yet wired to chat history, projects, task checkpoints, app settings or the browser PWA. It does not currently encrypt workspace JSON; credentials and tokens must be stored separately using DPAPI or Windows Credential Manager before production use. Restore and crash-recovery tests are still required.
