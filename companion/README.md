# REDRO FORGE Windows Companion

This directory contains the first native Windows application shell for Windows 10 and Windows 11.

## Current status

This is a UI foundation only. It does not pair with a phone, open a network listener, connect to a signaling server, execute power actions, capture the desktop, or inject input. The UI states these limitations explicitly.

## Build

Requirements: Windows 10/11 and the .NET 8 SDK with the Windows Desktop workload.

From this directory:

```powershell
dotnet build .\RedroForge.Companion\RedroForge.Companion.csproj
```

The application runs as the current user (`asInvoker`) and does not request administrator privileges.

## Security gates before remote features

1. Implement authenticated outbound transport with short-lived credentials and replay protection.
2. Add explicit pairing and a local approval dialog for each control session.
3. Keep a persistent visible session indicator and an immediate local stop/revoke control.
4. Add an append-only local audit trail without recording screen content or typed text.
5. Keep power, screen-view, and input-control grants separate.
6. Do not add a general-purpose shell, hidden operation, or unattended control.
