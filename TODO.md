# REDRO FORGE — Implementation Status

## Android native client foundation

- [x] Add a native Android application module and automated APK build workflow.
- [x] Add CameraX + ML Kit QR scanning.
- [x] Validate protocol version, HTTPS endpoint, private IPv4 address, SHA-256 certificate fingerprint, short-lived challenge, and expiry.
- [ ] Connect scanner to the Windows TLS pairing endpoint after the host certificate and QR issuer are implemented.
- [ ] Implement pinned TLS verification and authenticated challenge redemption; never add a trust-all certificate handler.
- [ ] Store the resulting device credential with Android Keystore.
- [ ] Add session approval, capability display, and disconnect/revoke UI before any screen or input feature.
- [ ] Verify on a physical Android device and Windows PC on the same Wi-Fi.

**Current Android limitation:** the app currently scans and validates the agreed QR payload shape only. It does not pair, send credentials, view the PC screen, or control input. The QR validator is not a substitute for certificate pinning or an authenticated TLS session.

## Local Windows TLS foundation

- [x] Add a separate HTTPS listener bound only to the explicitly selected RFC1918 IPv4 address.
- [x] Generate an in-memory self-signed server certificate with an IP subject alternative name and SHA-256 fingerprint.
- [x] Restrict the listener to TLS 1.2/1.3 and expose only a diagnostic GET endpoint; stop and dispose the listener and certificate with the Companion.
- [x] Add tests for pinned TLS diagnostics and rejection of loopback, public, and link-local addresses.
- [ ] Add QR issuance and a local authenticated pairing protocol; the TLS diagnostic endpoint does not accept pairing data.
- [ ] Add Android certificate pinning and challenge verification before enabling any pairing endpoint.

## Implemented

- Managed AI agent with server-side model credentials.
- Workspace tools for listing, reading, searching, writing, and checking files.
- Read-before-write enforcement for existing files in the managed workspace.
- Arabic RTL PWA, local project records, import/export, and PDF conversion.
- Local Desktop Agent API on the user's laptop.
- Browser Relay between the managed agent server, browser, and local Desktop Agent.
- Desktop tools for workspace listing, file reading, guarded file writing, and allowlisted npm tasks.
- Visible user confirmation before running build/test/lint tasks.
- Short-lived desktop relay session token; polling and result submission require session authentication.
- Visible confirmation before each laptop file write.
- Desktop connection panel with endpoint and local token fields.

## Desktop Agent setup

Requires Node.js 20.6+.

On Windows, in the `server` folder:

```powershell
npm install
$env:FORGE_DESKTOP_PORT="4317"
$env:FORGE_DESKTOP_TOKEN="a-random-secret-at-least-32-characters"
$env:FORGE_DESKTOP_WORKSPACE="C:\Users\YourName\Projects\MyProject"
$env:FORGE_WEB_ORIGIN="https://your-forge-site.example"
npm run desktop-agent
```

Then use the Desktop connection panel in the deployed Forge UI.

## Verification still required

The repository changes are committed, but an end-to-end browser-to-laptop test has not been run from the user's laptop. The latest relay session-token and write-confirmation changes also need a deployment smoke test. Verify:
- Desktop Agent starts on Windows and reports /health.
- Browser CORS succeeds with the exact deployed Forge origin.
- Local-network access permission is granted by the browser if requested.
- The Relay session can list and read a test file.
- A file write uses the SHA-256 returned by the read operation.
- Task confirmation appears before npm scripts execute.

Do not claim laptop integration is verified until those checks pass.
