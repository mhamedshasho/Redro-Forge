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
