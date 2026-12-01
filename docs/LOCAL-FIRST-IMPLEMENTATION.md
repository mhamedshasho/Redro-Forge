# Redro Forge — Local-first connection plan

## Current decision

The current development target is **same-Wi-Fi local operation**. A VPS, public relay, cloud pairing database, router port forwarding, and public inbound endpoint are not required for this stage.

The existing cloud pairing API is not the local transport. It remains a separate future option and must not be presented as the local connection path.

## Current implementation facts

- The Windows Companion pairing client currently rejects anything except HTTPS and calls the managed `/api/device/pair/*` endpoints.
- The phone pairing page currently requires an HTTPS server URL and calls the same managed API.
- The current WSS outbound channel is only a connection foundation; it is not integrated with pairing or a local control protocol.
- The current Companion does not host a LAN pairing service.
- Screen capture, WebRTC media, phone-side input, and end-to-end control sessions are not implemented.
- Therefore, local phone-to-PC pairing and control are **not available yet**.

## Local architecture target

1. Windows Companion starts a clearly visible local connection host only after the user enables local access.
2. The host binds only to the active private LAN interface(s), never to a public interface by default, and reports its LAN address and listening state in the Companion UI.
3. The phone discovers the PC by scanning a QR code or entering a short local address.
4. Pairing uses a one-time code with a short expiry, attempt limits, single-use redemption, and independent phone/PC credentials.
5. The phone and PC authenticate directly to one another over the local network. No external signaling server or SQLite cloud database is part of this flow.
6. The Companion remains the authority for local approval, capability grants, session expiry, audit events, and immediate revocation.
7. Screen viewing and input control are separate capabilities. Neither is granted merely because devices are paired.
8. The PC displays a persistent active-session indicator and a prominent stop control.

## Transport and browser security decision

Do not ship bearer tokens or reusable credentials over plain HTTP, even on Wi-Fi. A local IP address does not make an HTTP connection confidential or authenticated.

A browser PWA cannot safely implement arbitrary certificate pinning for a self-signed local HTTPS endpoint. Do not solve this by disabling certificate validation, asking users to ignore browser warnings, or silently trusting an unknown certificate.

For the first secure local-control release, evaluate a native Android client (or a trusted native shell with a documented certificate-pinning implementation) paired with a Windows Companion TLS endpoint. If the PWA remains the client, use a browser-supported, publicly trusted TLS design and document its actual network requirements; do not claim that a self-signed certificate is transparently trusted.

### Phase L2 — selected TLS architecture

The local-control phone client will be a **native Android application**. The existing PWA can remain the AI/workspace interface, but it will not be used as the security boundary for a self-signed LAN endpoint: browser JavaScript cannot provide the required per-device certificate pinning safely.

- Windows Companion will create a per-install ECDSA P-256 TLS server certificate with a Subject Alternative Name for the explicitly selected private LAN IP. The private key remains on Windows and is protected by the Windows user certificate store/DPAPI.
- The Android app will establish TLS using a narrowly scoped trust decision anchored to the certificate/public-key fingerprint shown in the Companion's QR code. It must validate certificate validity and the selected endpoint identity; it must not disable normal certificate checks globally or accept arbitrary certificates.
- The QR payload may contain only a protocol version, HTTPS endpoint, certificate/public-key fingerprint, and a cryptographically random short-lived pairing challenge with an expiry. It must never contain a bearer token, refresh token, password, or reusable credential.
- Pairing redemption and subsequent authenticated sessions use HTTPS and WSS only. There is no HTTP fallback for pairing or control.
- The existing `OneTimePairingCodeService` is a building block: it currently creates an eight-digit code, expires it after two minutes, allows five failed attempts, hashes it with a per-code salt, compares hashes in constant time, and supports revocation. It is not connected to a network endpoint yet; L2 must add endpoint-level/IP rate limits, challenge binding, replay prevention, and device identity binding before exposure.
- After approval, Windows credentials remain DPAPI-protected and Android credentials are stored in Android Keystore. Viewing, input control, and power actions remain independent capability grants.

**Status:** this is the selected design, not an implemented TLS pairing feature. The current HTTP `/health` listener remains diagnostic-only and must not carry the QR challenge, codes, credentials, or session messages.

## Network restrictions

- No router port forwarding.
- No UPnP port mapping.
- No public listener.
- No domain-fronting, traffic disguise, certificate bypass, or network-policy evasion.
- Local access is opt-in and can be stopped from Windows at any time.
- The first release is same-Wi-Fi only. Remote access is a separate future phase.

## Delivery sequence

### Phase L1 — Local host foundation
- [x] Add a Windows Companion local-host start/stop control.
- [x] Detect active private IPv4 interfaces and display selectable LAN addresses.
- [x] Bind the diagnostic listener only to the selected RFC1918 IPv4 address; reject loopback and public addresses.
- [x] Add a minimal GET /health endpoint that returns service state only and no secrets or system inventory.
- [x] Add automated tests for private-address bind restrictions, stop behavior, malformed/unsupported requests, diagnostic response contents, and request timeout.
- [ ] Decide whether a narrowly scoped Windows Firewall rule is needed after testing on a real private Wi-Fi network; never disable the firewall.

**Current limitation:** this first listener is an unauthenticated, HTTP health-check endpoint only. It is not a pairing endpoint and must never carry tokens, personal data, screen content, or control messages. It is a local-host foundation test, not the secure phone connection. Automated Windows tests cover its current diagnostic behavior; they do not make the endpoint suitable for credentials or control traffic.

### Phase L2 — initial code-service verification

- [x] Make pairing-code expiry use an injectable `TimeProvider` for deterministic tests.
- [x] Add automated tests for eight-digit format, two-minute expiry, single-use redemption, five failed attempts, explicit revocation, replacement of an older code, and concurrent redemption (exactly one successful consumer).
- [ ] Connect the code service to the TLS pairing endpoint and bind redemption to the QR challenge and the requesting device identity.
- [x] Add a bounded in-memory per-IP limiter (10 attempts per minute per address, up to 256 tracked addresses) with deterministic expiry and IPv4-mapped IPv6 tests; it is not wired to a network endpoint yet.
- [ ] Wire the limiter and one-time code service into the TLS endpoint, bind redemption to the QR challenge and requesting device identity, and issue role-scoped credentials only after explicit PC approval.

The code service remains an in-memory foundation. These tests do not mean that local pairing is available yet.

### Phase L2 — Secure local pairing
- [ ] Choose and implement a TLS approach compatible with the selected phone client.
- [ ] Add QR pairing containing only the local endpoint and a short-lived pairing challenge; never put bearer tokens in the QR.
- [ ] Implement one-time code redemption, rate limits, role-scoped credentials, expiry, and revocation.
- [ ] Store Windows credentials using DPAPI and phone credentials using Android Keystore.
- [ ] Verify replay rejection, token expiry, wrong-device rejection, and revocation.

### Phase L3 — Authenticated local session
- [ ] Add an authenticated local WebSocket session with strict message schemas and size limits.
- [ ] Require separate explicit grants for screen viewing and input control.
- [ ] Display the active session and provide immediate local stop/revoke.
- [ ] Do not add arbitrary shell execution or unrestricted remote commands.

### Phase L4 — Screen and input
- [ ] Implement Windows screen capture and low-latency media transport.
- [ ] Implement phone-side screen viewing and visible connection state.
- [ ] Add touch/pointer and keyboard control only after local consent and capability checks.
- [ ] Test on real Windows and Android devices on a private Wi-Fi network.

### Phase L5 — Optional remote access
- [ ] Consider an always-available signaling/TURN service only after local mode is stable.
- [ ] Keep local mode usable when all external services are unavailable.
- [ ] Clearly distinguish direct local, direct remote, and relayed sessions.

## Acceptance criteria for Local First

- Phone and PC can pair while both are on the same Wi-Fi with internet disconnected.
- No VPS, Supabase, public API, public relay, VPN, router change, or port forwarding is required.
- The PC can stop local access immediately.
- Pairing credentials never travel over unencrypted HTTP.
- A paired phone cannot view the screen or control input without a separate PC-approved session grant.
- Disconnecting Wi-Fi or stopping the Companion closes the session and leaves no hidden background access.
- The UI accurately reports when a feature is unavailable; pairing must never be labelled as remote control.
