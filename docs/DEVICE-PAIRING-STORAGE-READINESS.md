# Device Pairing Storage Readiness

## Current implementation

The device-pairing module currently keeps pending pairing requests and active device records in process memory. This is suitable only for local development and isolated tests. It is not durable across restarts and is not shared across multiple server instances.

## Production behavior

When `NODE_ENV=production`, all `/api/device/*` endpoints return HTTP 503. The health endpoint reports:

- `devicePairing.enabled: false`
- `devicePairing.storage: process-memory`
- `devicePairing.reason: persistent-storage-required`

In development and tests, the in-memory implementation remains available.

## Requirements before enabling production pairing

A production store must provide:

1. Atomic creation and single-use claiming of pairing codes.
2. Atomic one-time delivery of the PC credential to prevent repeated retrieval.
3. Durable storage shared by every server instance.
4. Expiration and cleanup for pending pairs and device credentials.
5. Hashed credentials at rest; raw credentials are returned only at issuance.
6. Atomic revocation that invalidates both device roles and pending delivery.
7. Rate limiting that is shared across instances, not only process memory.
8. Tests for concurrent claims, concurrent polling, expiry, restart recovery, and revocation.

Do not enable pairing by setting a bypass flag. Implement and test a durable adapter first, then make the production readiness check depend on that adapter's verified configuration.

## Client behavior

The client must treat HTTP 503 as pairing unavailable. It must not display a connected state or retain a partially issued credential after a failed pairing flow.
