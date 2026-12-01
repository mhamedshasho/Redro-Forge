import { createHash, randomBytes, randomInt, timingSafeEqual, randomUUID } from "node:crypto";

const pendingPairs = new Map();
const devices = new Map();
const PAIR_TTL_MS = 3 * 60 * 1000;
const DEVICE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_PENDING = 500;

export function isDevicePairingEnabled(environment = process.env.NODE_ENV) {
  return environment !== "production";
}

function digest(value) {
  return createHash("sha256").update(String(value)).digest();
}

function safeEqual(left, right) {
  const a = digest(left);
  const b = digest(right);
  return timingSafeEqual(a, b);
}

function cleanup() {
  const now = Date.now();
  for (const [id, pair] of pendingPairs) if (pair.expiresAt <= now) pendingPairs.delete(id);
  for (const [id, device] of devices) if (device.expiresAt <= now || device.revokedAt) devices.delete(id);
}

function makeToken() {
  return randomBytes(48).toString("base64url");
}

export function startDevicePairing(deviceName = "Windows PC") {
  cleanup();
  if (pendingPairs.size >= MAX_PENDING) throw Object.assign(new Error("Pairing capacity is temporarily full"), { status: 503 });
  let code;
  for (let attempt = 0; attempt < 20; attempt++) {
    code = String(randomInt(10000000, 100000000));
    if (![...pendingPairs.values()].some((pair) => pair.codeHash && safeEqual(pair.codeHash, digest(code).toString("hex")))) break;
  }
  const pairingId = randomUUID();
  const pollSecret = makeToken();
  const safeName = String(deviceName || "Windows PC").trim().slice(0, 80) || "Windows PC";
  pendingPairs.set(pairingId, {
    pairingId,
    codeHash: digest(code).toString("hex"),
    pollSecretHash: digest(pollSecret).toString("hex"),
    deviceName: safeName,
    createdAt: Date.now(),
    expiresAt: Date.now() + PAIR_TTL_MS,
    claimed: false,
    deviceId: null
  });
  return { pairingId, code, pollSecret, expiresInSeconds: PAIR_TTL_MS / 1000 };
}

export function claimDevicePairing(code) {
  cleanup();
  const normalized = String(code || "").replace(/\D/g, "");
  if (!/^\d{8}$/.test(normalized)) throw Object.assign(new Error("Enter the 8-digit pairing code"), { status: 400 });
  const codeHash = digest(normalized).toString("hex");
  const pair = [...pendingPairs.values()].find((item) => !item.claimed && safeEqual(item.codeHash, codeHash));
  if (!pair) throw Object.assign(new Error("Pairing code is invalid, expired, or already used"), { status: 404 });
  const deviceId = randomUUID();
  const pcToken = makeToken();
  const phoneToken = makeToken();
  pair.claimed = true;
  pair.deviceId = deviceId;
  pair.issuedPcToken = pcToken;
  pair.claimedAt = Date.now();
  devices.set(deviceId, {
    deviceId,
    deviceName: pair.deviceName,
    tokens: {
      pc: digest(pcToken).toString("hex"),
      phone: digest(phoneToken).toString("hex")
    },
    createdAt: Date.now(),
    expiresAt: Date.now() + DEVICE_TTL_MS,
    revokedAt: null
  });
  return { ok: true, deviceId, deviceName: pair.deviceName, phoneToken, expiresInSeconds: DEVICE_TTL_MS / 1000 };
}

export function getPairingStatus(pairingId, pollSecret) {
  cleanup();
  const pair = pendingPairs.get(String(pairingId || ""));
  if (!pair || !safeEqual(pair.pollSecretHash, digest(pollSecret || "").toString("hex")))
    throw Object.assign(new Error("Pairing request not found"), { status: 404 });
  if (!pair.claimed) return { ok: true, status: "pending", expiresAt: new Date(pair.expiresAt).toISOString() };
  const device = devices.get(pair.deviceId);
  if (!device) throw Object.assign(new Error("Paired device is no longer available"), { status: 410 });
  const token = pair.issuedPcToken;
  if (!token) throw Object.assign(new Error("PC credential was already delivered; restart pairing if the PC did not save it"), { status: 410 });
  pair.issuedPcToken = null;
  return { ok: true, status: "paired", deviceId: pair.deviceId, deviceToken: token, role: "pc" };
}

export function verifyDeviceToken(token) {
  cleanup();
  if (typeof token !== "string" || token.length < 40 || token.length > 256) return null;
  for (const device of devices.values()) {
    for (const [role, tokenHash] of Object.entries(device.tokens)) {
      if (safeEqual(tokenHash, digest(token).toString("hex")))
        return { deviceId: device.deviceId, deviceName: device.deviceName, role, expiresAt: device.expiresAt };
    }
  }
  return null;
}

export function revokeDeviceToken(token) {
  const device = verifyDeviceToken(token);
  if (!device) throw Object.assign(new Error("Device token is invalid or expired"), { status: 401 });
  devices.delete(device.deviceId);
  for (const [id, pair] of pendingPairs) if (pair.deviceId === device.deviceId) pendingPairs.delete(id);
  return { ok: true, revoked: true };
}

export function getPairingStats() {
  cleanup();
  return { pending: pendingPairs.size, activeDevices: devices.size, storage: "process-memory" };
}
