import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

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

export function encryptCredential(value, keyValue) {
  const key = encryptionKey(keyValue);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(String(value), "utf8"), cipher.final()]);
  return JSON.stringify({ v: 1, iv: iv.toString("base64url"), tag: cipher.getAuthTag().toString("base64url"), data: encrypted.toString("base64url") });
}

export function decryptCredential(value, keyValue) {
  const key = encryptionKey(keyValue);
  const envelope = JSON.parse(String(value));
  if (envelope?.v !== 1 || typeof envelope.iv !== "string" || typeof envelope.tag !== "string" || typeof envelope.data !== "string") throw new Error("Invalid encrypted credential envelope");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.iv, "base64url"));
  decipher.setAuthTag(Buffer.from(envelope.tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(envelope.data, "base64url")), decipher.final()]).toString("utf8");
}

function makeToken() {
  return randomBytes(48).toString("base64url");
}

export function createSqlitePairingStore({ databasePath, encryptionKey: keyValue, clock = () => Date.now() }) {
  const key = encryptionKey(keyValue);
  if (!databasePath || typeof databasePath !== "string") throw new Error("A persistent FORGE database path is required");
  const resolvedPath = path.resolve(databasePath);
  mkdirSync(path.dirname(resolvedPath), { recursive: true });
  const db = new DatabaseSync(resolvedPath);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS forge_pairings (
      id TEXT PRIMARY KEY,
      code_hash TEXT NOT NULL UNIQUE,
      poll_secret_hash TEXT NOT NULL,
      device_name TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      claimed_at INTEGER,
      device_id TEXT,
      pc_token_ciphertext TEXT,
      pc_token_delivered_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS forge_pairings_expiry_idx ON forge_pairings(expires_at);
    CREATE TABLE IF NOT EXISTS forge_devices (
      id TEXT PRIMARY KEY,
      device_name TEXT NOT NULL,
      phone_token_hash TEXT NOT NULL UNIQUE,
      pc_token_hash TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      revoked_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS forge_devices_expiry_idx ON forge_devices(expires_at);
  `);

  const statements = {
    insertPair: db.prepare("INSERT INTO forge_pairings (id, code_hash, poll_secret_hash, device_name, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)"),
    findPairByCode: db.prepare("SELECT * FROM forge_pairings WHERE code_hash = ? AND claimed_at IS NULL AND expires_at > ?"),
    claimPair: db.prepare("UPDATE forge_pairings SET claimed_at = ?, device_id = ?, pc_token_ciphertext = ? WHERE id = ? AND claimed_at IS NULL AND expires_at > ?"),
    insertDevice: db.prepare("INSERT INTO forge_devices (id, device_name, phone_token_hash, pc_token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)"),
    pairById: db.prepare("SELECT * FROM forge_pairings WHERE id = ? AND poll_secret_hash = ? AND expires_at > ?"),
    deliverPairToken: db.prepare("UPDATE forge_pairings SET pc_token_ciphertext = NULL, pc_token_delivered_at = ? WHERE id = ? AND pc_token_delivered_at IS NULL"),
    findDeviceToken: db.prepare("SELECT * FROM forge_devices WHERE (phone_token_hash = ? OR pc_token_hash = ?) AND revoked_at IS NULL AND expires_at > ?"),
    revokeDevice: db.prepare("UPDATE forge_devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL"),
    clearDeviceCredentials: db.prepare("UPDATE forge_pairings SET pc_token_ciphertext = NULL WHERE device_id = ?"),
    deleteExpiredPairs: db.prepare("DELETE FROM forge_pairings WHERE expires_at <= ?"),
    deleteExpiredDevices: db.prepare("DELETE FROM forge_devices WHERE expires_at <= ? OR revoked_at IS NOT NULL")
  };

  function transaction(callback) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = callback();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  function cleanup(now) {
    statements.deleteExpiredPairs.run(now);
    statements.deleteExpiredDevices.run(now);
  }

  return {
    storage: "sqlite",
    databasePath: resolvedPath,
    start(deviceName = "Windows PC") {
      const now = clock();
      cleanup(now);
      let code = "";
      for (let attempt = 0; attempt < 20; attempt++) {
        code = String(randomInt(10000000, 100000000));
        if (!statements.findPairByCode.get(digest(code), now)) break;
      }
      const pairingId = randomUUID();
      const pollSecret = makeToken();
      const safeName = String(deviceName || "Windows PC").trim().slice(0, 80) || "Windows PC";
      statements.insertPair.run(pairingId, digest(code), digest(pollSecret), safeName, now, now + PAIR_TTL_MS);
      return { pairingId, code, pollSecret, expiresInSeconds: PAIR_TTL_MS / 1000 };
    },
    claim(codeValue) {
      const normalized = String(codeValue || "").replace(/\\D/g, "");
      if (!/^\\d{8}$/.test(normalized)) throw Object.assign(new Error("Enter the 8-digit pairing code"), { status: 400 });
      const now = clock();
      const deviceId = randomUUID();
      const phoneToken = makeToken();
      const pcToken = makeToken();
      const deviceName = transaction(() => {
        const pair = statements.findPairByCode.get(digest(normalized), now);
        if (!pair) return null;
        statements.insertDevice.run(deviceId, pair.device_name, digest(phoneToken), digest(pcToken), now, now + DEVICE_TTL_MS);
        const encrypted = encryptCredential(pcToken, key);
        const updated = statements.claimPair.run(now, deviceId, encrypted, pair.id, now);
        if (Number(updated.changes) !== 1) throw new Error("Pairing code was claimed concurrently");
        return pair.device_name;
      });
      if (!deviceName) throw Object.assign(new Error("Pairing code is invalid, expired, or already used"), { status: 404 });
      return { ok: true, deviceId, deviceName, phoneToken, expiresInSeconds: DEVICE_TTL_MS / 1000 };
    },
    status(pairingId, pollSecret) {
      const now = clock();
      return transaction(() => {
        const pair = statements.pairById.get(String(pairingId || ""), digest(pollSecret || ""), now);
        if (!pair) throw Object.assign(new Error("Pairing request not found"), { status: 404 });
        if (pair.claimed_at === null) return { ok: true, status: "pending", expiresAt: new Date(pair.expires_at).toISOString() };
        if (!pair.pc_token_ciphertext || pair.pc_token_delivered_at !== null) throw Object.assign(new Error("PC credential was already delivered; restart pairing if the PC did not save it"), { status: 410 });
        const token = decryptCredential(pair.pc_token_ciphertext, key);
        statements.deliverPairToken.run(now, pair.id);
        return { ok: true, status: "paired", deviceId: pair.device_id, deviceToken: token, role: "pc" };
      });
    },
    verify(token) {
      if (typeof token !== "string" || token.length < 40 || token.length > 256) return null;
      const now = clock();
      cleanup(now);
      const hash = digest(token);
      const device = statements.findDeviceToken.get(hash, hash, now);
      if (!device) return null;
      return { deviceId: device.id, deviceName: device.device_name, role: device.phone_token_hash === hash ? "phone" : "pc", expiresAt: device.expires_at };
    },
    revoke(token) {
      if (typeof token !== "string" || token.length < 40 || token.length > 256) throw Object.assign(new Error("Device token is invalid or expired"), { status: 401 });
      const now = clock();
      const hash = digest(token);
      const revoked = transaction(() => {
        const device = statements.findDeviceToken.get(hash, hash, now);
        if (!device) return false;
        statements.revokeDevice.run(now, device.id);
        statements.clearDeviceCredentials.run(device.id);
        return true;
      });
      if (!revoked) throw Object.assign(new Error("Device token is invalid or expired"), { status: 401 });
      return { ok: true, revoked: true };
    },
    close() {
      db.close();
    }
  };
}
