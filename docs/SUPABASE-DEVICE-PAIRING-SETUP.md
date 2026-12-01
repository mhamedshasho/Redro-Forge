# Supabase Device Pairing Storage

This migration prepares a dedicated persistent store for REDRO FORGE device pairing.

## Important status

- Migration file: `supabase/migrations/202612010001_forge_device_pairing.sql`
- The migration has been committed to GitHub only. It has **not** been applied to any Supabase project.
- No Supabase project has been created or selected for Forge.
- The current Node pairing routes still use the in-memory development module. The SQL RPCs are not yet wired into the HTTP routes.
- Production pairing remains disabled. Do not change the production guard until the adapter, encryption, integration tests, and deployment secrets are in place.

## Security model

The schema stores SHA-256 hashes of pairing codes and device tokens, not their raw values. The PC credential is accepted by the claim RPC only as an application-encrypted ciphertext. The application adapter must encrypt it with authenticated encryption (AES-256-GCM) using a dedicated secret held only in server environment variables. Never store a raw PC token or put a service-role key in the browser or Windows installer.

The RPC functions are restricted to `service_role`; anonymous and authenticated client roles receive no execute permission. RLS is enabled and direct table access is revoked from those client roles.

## RPC contract

- `forge_pairing_start`: creates a pending pairing record.
- `forge_pairing_claim`: locks and claims an unexpired, unused code, creates both device credentials, and stores the encrypted PC credential.
- `forge_pairing_status`: locks the pairing row and delivers the PC credential once.
- `forge_device_verify`: validates a token hash and returns the device role.
- `forge_device_revoke`: revokes both roles for the device.

## Before production enablement

1. Create or select a dedicated Supabase project for REDRO FORGE; do not reuse Aleppo Center Cash or Redro Barber.
2. Apply the migration and inspect the resulting functions and grants.
3. Implement and test the server-only Supabase RPC adapter, including AES-256-GCM encryption/decryption.
4. Add shared, atomic rate limiting and cleanup for expired records.
5. Test concurrent claims, concurrent polling, restart recovery, credential delivery exactly once, and revocation.
6. Configure server-only environment variables and verify the production health check reports persistent storage.
7. Only then enable production pairing.

The migration alone does not make pairing production-ready.
