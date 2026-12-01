# Supabase Device Pairing Storage

This migration prepares a dedicated persistent store for REDRO FORGE device pairing.

## Important status

- Migration file: `supabase/migrations/202612010001_forge_device_pairing.sql`
- The migration has been committed to GitHub only. It has **not** been applied to any Supabase project.
- No Supabase project has been created or selected for Forge.
- The Node HTTP pairing routes now select the Supabase adapter when all three server environment variables are present; development falls back to process memory.
- Production pairing remains disabled until all three variables are configured. The migration still must be applied to a dedicated Supabase project before the routes can work.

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
3. Configure these server-only variables on the managed Node server:\n   - `FORGE_SUPABASE_URL`: the project HTTPS URL.\n   - `FORGE_SUPABASE_SERVICE_ROLE_KEY`: the project service-role key; never expose it to the browser or installer.\n   - `FORGE_PAIRING_ENCRYPTION_KEY`: a dedicated 32-byte key encoded as 64 hexadecimal characters or Base64.\n4. Deploy the server and verify `/api/health` reports `devicePairing.enabled: true` and `devicePairing.storage: \\"supabase\\"`.\n5. Add shared, atomic rate limiting and cleanup for expired records before broad production use.\n6. Test concurrent claims, concurrent polling, restart recovery, credential delivery exactly once, and revocation against the real project.\n7. Only enable production pairing after the migration, environment, and live integration checks are complete.

The adapter has automated tests using a mocked Supabase RPC transport; these do not prove the SQL migration or live Supabase project works. The migration has not been applied, and concurrent/live database tests remain outstanding. The migration alone does not make pairing production-ready.
