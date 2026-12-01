# REDRO FORGE SQLite Pairing Storage

REDRO FORGE device pairing uses a self-hosted SQLite database. Supabase is not required.

## Runtime requirements

- Node.js 22.13 or newer with `node:sqlite` available.
- A continuously running Node.js server process.
- A persistent writable disk or mounted volume.
- HTTPS at the public server endpoint.

GitHub Pages is static hosting and cannot run this backend. Serverless deployments with ephemeral filesystems are not suitable for this SQLite database. Use a VPS or another Node hosting service that provides a persistent disk and keeps one application instance running.

## Environment

Set these server-side environment variables:

- `NODE_ENV=production`
- `FORGE_PAIRING_ENCRYPTION_KEY`: a dedicated 32-byte key encoded as 64 hexadecimal characters. Generate one with `openssl rand -hex 32`.
- `FORGE_DATA_DIR`: optional absolute path to the persistent data directory. Defaults to the repository's `data` directory.

Do not put the encryption key in the browser, repository, Windows installer, or public configuration. Back up the SQLite database and encryption key securely. Losing the key prevents delivery of any still-pending encrypted PC pairing credentials.

## Database behavior

- SQLite runs locally inside the Node server; no external database account is used.
- WAL journaling and full synchronous writes are enabled.
- Pairing codes expire after three minutes and are single-use.
- Phone and PC tokens are stored as SHA-256 hashes.
- The PC token is encrypted with AES-256-GCM until it is delivered once to the paired PC.
- Device credentials expire after 30 days.
- Revoking either device token revokes both sides of that pairing.
- Production pairing stays disabled unless the encryption key is configured and the SQLite store initializes successfully.
- Without the key in development, the existing in-memory store is used for local testing only; it is not durable across restarts.

## Deployment checklist

1. Deploy the Node server to a persistent host with Node.js 22.13+.
2. Attach a persistent volume and set `FORGE_DATA_DIR` to its mount path.
3. Set `NODE_ENV=production` and `FORGE_PAIRING_ENCRYPTION_KEY` in the host's secret environment settings.
4. Keep a single server instance for this SQLite configuration. Do not share the database file across multiple hosts or network filesystems.
5. Check `/api/health`; it must report `devicePairing.enabled: true` and `devicePairing.storage: "sqlite"`.
6. Test pairing from a real Windows Companion and phone, restart the server, verify existing device tokens, and test revocation.
7. Back up the database and encryption key with access controls.

The automated tests validate local SQLite persistence and mocked application behavior. They do not prove a particular hosting provider's persistent-volume configuration or a real phone-to-Windows session. The live remote control transport still requires its separate secure connection implementation.
