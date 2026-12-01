import test from "node:test";
import assert from "node:assert/strict";
import { createSupabasePairingStore, encryptCredential, decryptCredential } from "./supabase-device-pairing-store.js";

const key = Buffer.alloc(32, 7).toString("base64");

test("AES-256-GCM credential envelope encrypts and authenticates tokens", () => {
  const token = "pc-secret-token-value";
  const encrypted = encryptCredential(token, key);
  assert.notEqual(encrypted, token);
  assert.equal(decryptCredential(encrypted, key), token);
  assert.throws(() => decryptCredential(encrypted, Buffer.alloc(32, 8).toString("base64")));
});

test("pairing store sends only hashes and encrypted PC credentials to Supabase", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, options, body });
    let result = { ok: true };
    if (url.endsWith("/forge_pairing_claim")) result = { ok: true, device_id: body.p_device_id, device_name: "Test PC" };
    if (url.endsWith("/forge_pairing_status")) {
      const encrypted = calls.find((call) => call.url.endsWith("/forge_pairing_claim")).body.p_pc_token_ciphertext;
      result = { ok: true, status: "paired", device_id: "device-id", pc_token_ciphertext: encrypted };
    }
    if (url.endsWith("/forge_device_verify")) result = { device_id: "device-id", device_name: "Test PC", role: "phone", expires_at: new Date(Date.now() + 60000).toISOString() };
    if (url.endsWith("/forge_device_revoke")) result = { ok: true, revoked: true };
    return { ok: true, status: 200, text: async () => JSON.stringify(result) };
  };

  const store = createSupabasePairingStore({
    url: "https://forge-project.supabase.co",
    serviceRoleKey: "server-only-service-role-secret",
    encryptionKey: key,
    fetchImpl
  });
  const started = await store.start("Test PC");
  assert.match(started.code, /^\d{8}$/);
  const claimed = await store.claim(started.code);
  assert.equal(claimed.deviceName, "Test PC");
  assert.equal(typeof claimed.phoneToken, "string");
  const claimBody = calls.find((call) => call.url.endsWith("/forge_pairing_claim")).body;
  assert.equal(claimBody.p_phone_token_hash.length, 64);
  assert.equal(claimBody.p_pc_token_hash.length, 64);
  assert.equal(claimBody.p_pc_token_ciphertext.includes(claimed.phoneToken), false);
  assert.equal(typeof claimBody.p_pc_token_ciphertext, "string");
  const pc = await store.status(started.pairingId, started.pollSecret);
  assert.equal(pc.status, "paired");
  assert.equal(pc.role, "pc");
  assert.equal(typeof pc.deviceToken, "string");
  assert.notEqual(pc.deviceToken, claimed.phoneToken);
  assert.equal((await store.verify(claimed.phoneToken)).role, "phone");
  assert.equal((await store.revoke(claimed.phoneToken)).revoked, true);
  assert.ok(calls.every((call) => call.options.headers.apikey === "server-only-service-role-secret"));
});

test("store rejects insecure or incomplete production configuration", () => {
  assert.throws(() => createSupabasePairingStore({ url: "http://example.com", serviceRoleKey: "secret", encryptionKey: key }));
  assert.throws(() => createSupabasePairingStore({ url: "https://example.com", serviceRoleKey: "", encryptionKey: key }));
  assert.throws(() => createSupabasePairingStore({ url: "https://example.com", serviceRoleKey: "secret", encryptionKey: "bad" }));
});

test("malformed pairing codes are rejected before reaching Supabase", async () => {
  let calls = 0;
  const store = createSupabasePairingStore({
    url: "https://forge-project.supabase.co",
    serviceRoleKey: "server-only-service-role-secret",
    encryptionKey: key,
    fetchImpl: async () => { calls++; throw new Error("unexpected request"); }
  });
  await assert.rejects(store.claim("123"), /8-digit/);
  assert.equal(calls, 0);
});
