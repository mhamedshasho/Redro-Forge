import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt, randomUUID } from "node:crypto";

const PAIR_TTL_MS = 3 * 60 * 1000;
const DEVICE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function digest(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

function encryptionKey(value) {
  if (Buffer.isBuffer(value) && value.length === 32) return value;
  if (typeof value !== "string" || !value.trim()) throw new Error("FORGE_PAIRING_ENCRYPTION_KEY is required");
  const raw = value.trim();
  const key = /^[a-f0-9]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("FORGE_PAIRING_ENCRYPTION_KEY must decode to exactly 32 bytes");
  return key;
}

export function encryptCredential(plainText, keyValue) {
  const key = encryptionKey(keyValue);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), "utf8"), cipher.final()]);
  return JSON.stringify({ v: 1, iv: iv.toString("base64url"), tag: cipher.getAuthTag().toString("base64url"), data: encrypted.toString("base64url") });
}

export function decryptCredential(envelope, keyValue) {
  const key = encryptionKey(keyValue);
  const parsed = JSON.parse(String(envelope));
  if (parsed?.v !== 1 || typeof parsed.iv !== "string" || typeof parsed.tag !== "string" || typeof parsed.data !== "string") throw new Error("Invalid encrypted credential envelope");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(parsed.iv, "base64url"));
  decipher.setAuthTag(Buffer.from(parsed.tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(parsed.data, "base64url")), decipher.final()]).toString("utf8");
}

export function createSupabasePairingStore({ url, serviceRoleKey, encryptionKey: keyValue, fetchImpl = fetch }) {
  const baseUrl = String(url || "").replace(/\/$/, "");
  const key = encryptionKey(keyValue);
  if (!/^https:\/\//i.test(baseUrl)) throw new Error("FORGE_SUPABASE_URL must use HTTPS");
  if (!serviceRoleKey || typeof serviceRoleKey !== "string") throw new Error("FORGE_SUPABASE_SERVICE_ROLE_KEY is required");

  async function rpc(name, args) {
    const response = await fetchImpl(baseUrl + "/rest/v1/rpc/" + name, {
      method: "POST",
      headers: { apikey: serviceRoleKey, Authorization: "Bearer " + serviceRoleKey, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(10000)
    });
    const body = await response.text();
    if (!response.ok) {
      const error = new Error("Supabase pairing operation failed (" + response.status + ")");
      error.status = response.status === 404 ? 503 : response.status >= 500 ? 503 : 400;
      throw error;
    }
    try { return body ? JSON.parse(body) : {}; } catch { throw new Error("Supabase returned an invalid RPC response"); }
  }

  return {
    storage: "supabase",
    async start(deviceName = "Windows PC") {
      const code = String(randomInt(10000000, 100000000));
      const pairingId = randomUUID();
      const pollSecret = randomBytes(48).toString("base64url");
      const expiresAt = new Date(Date.now() + PAIR_TTL_MS);
      await rpc("forge_pairing_start", {
        p_id: pairingId,
        p_code_hash: digest(code),
        p_poll_secret_hash: digest(pollSecret),
        p_device_name: String(deviceName || "Windows PC").trim().slice(0, 80) || "Windows PC",
        p_expires_at: expiresAt.toISOString()
      });
      return { pairingId, code, pollSecret, expiresInSeconds: PAIR_TTL_MS / 1000 };
    },
    async claim(codeValue) {
      const normalized = String(codeValue || "").replace(/\D/g, "");
      if (!/^\d{8}$/.test(normalized)) throw Object.assign(new Error("Enter the 8-digit pairing code"), { status: 400 });
      const deviceId = randomUUID();
      const phoneToken = randomBytes(48).toString("base64url");
      const pcToken = randomBytes(48).toString("base64url");
      const result = await rpc("forge_pairing_claim", {
        p_code_hash: digest(normalized),
        p_device_id: deviceId,
        p_phone_token_hash: digest(phoneToken),
        p_pc_token_hash: digest(pcToken),
        p_pc_token_ciphertext: encryptCredential(pcToken, key),
        p_device_expires_at: new Date(Date.now() + DEVICE_TTL_MS).toISOString()
      });
      if (!result?.ok) throw Object.assign(new Error("Pairing code is invalid, expired, or already used"), { status: 404 });
      return { ok: true, deviceId: result.device_id || deviceId, deviceName: result.device_name || "Windows PC", phoneToken, expiresInSeconds: DEVICE_TTL_MS / 1000 };
    },
    async status(pairingId, pollSecret) {
      const result = await rpc("forge_pairing_status", { p_pairing_id: pairingId, p_poll_secret_hash: digest(pollSecret || "") });
      if (result?.status === "pending") return { ok: true, status: "pending", expiresAt: result.expires_at };
      if (result?.status !== "paired" || !result.pc_token_ciphertext) throw Object.assign(new Error("Pairing request not found"), { status: 404 });
      return { ok: true, status: "paired", deviceId: result.device_id, deviceToken: decryptCredential(result.pc_token_ciphertext, key), role: "pc" };
    },
    async verify(token) {
      if (typeof token !== "string" || token.length < 40 || token.length > 256) return null;
      const result = await rpc("forge_device_verify", { p_token_hash: digest(token) });
      if (!result?.device_id) return null;
      return { deviceId: result.device_id, deviceName: result.device_name, role: result.role, expiresAt: Date.parse(result.expires_at) };
    },
    async revoke(token) {
      if (typeof token !== "string" || token.length < 40 || token.length > 256) throw Object.assign(new Error("Device token is invalid or expired"), { status: 401 });
      const result = await rpc("forge_device_revoke", { p_token_hash: digest(token) });
      if (!result?.revoked) throw Object.assign(new Error("Device token is invalid or expired"), { status: 401 });
      return { ok: true, revoked: true };
    }
  };
}
