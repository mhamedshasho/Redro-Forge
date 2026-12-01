import test from "node:test";
import assert from "node:assert/strict";
import {
  startDevicePairing,
  claimDevicePairing,
  getPairingStatus,
  verifyDeviceToken,
  revokeDeviceToken,
  isDevicePairingEnabled
} from "./device-pairing.js";

test("pairing code is one-time and grants a revocable device token", () => {
  const started = startDevicePairing("Test Windows PC");
  const claimed = claimDevicePairing(started.code);

  assert.equal(claimed.ok, true);
  assert.equal(claimed.deviceName, "Test Windows PC");
  assert.ok(verifyDeviceToken(claimed.phoneToken));
  assert.equal(verifyDeviceToken(claimed.phoneToken).role, "phone");

  const status = getPairingStatus(started.pairingId, started.pollSecret);
  assert.equal(status.status, "paired");
  assert.equal(status.deviceId, claimed.deviceId);
  assert.equal(status.role, "pc");
  assert.notEqual(status.deviceToken, claimed.phoneToken);
  assert.equal(verifyDeviceToken(status.deviceToken).role, "pc");

  assert.throws(() => claimDevicePairing(started.code), /invalid, expired, or already used/);
  assert.throws(() => getPairingStatus(started.pairingId, started.pollSecret), /already delivered/);

  assert.equal(revokeDeviceToken(status.deviceToken).revoked, true);
  assert.equal(verifyDeviceToken(claimed.phoneToken), null);
  assert.equal(verifyDeviceToken(status.deviceToken), null);
});

test("pairing status rejects an incorrect polling secret", () => {
  const started = startDevicePairing("Test PC");
  assert.throws(() => getPairingStatus(started.pairingId, "wrong-secret"), /Pairing request not found/);
});

test("pairing rejects malformed codes", () => {
  assert.throws(() => claimDevicePairing("123"), /8-digit/);
});

test("device names are bounded and empty names use the safe default", () => {
  const longName = "X".repeat(120);
  const started = startDevicePairing(longName);
  const claimed = claimDevicePairing(started.code);
  assert.equal(claimed.deviceName.length, 80);

  const fallback = startDevicePairing("   ");
  const fallbackClaim = claimDevicePairing(fallback.code);
  assert.equal(fallbackClaim.deviceName, "Windows PC");
});

test("device tokens are role-scoped and malformed tokens are rejected", () => {
  const started = startDevicePairing("Role test PC");
  const claimed = claimDevicePairing(started.code);
  const pc = getPairingStatus(started.pairingId, started.pollSecret);

  assert.equal(verifyDeviceToken(claimed.phoneToken).role, "phone");
  assert.equal(verifyDeviceToken(pc.deviceToken).role, "pc");
  assert.equal(verifyDeviceToken("short-token"), null);
  assert.equal(verifyDeviceToken("x".repeat(300)), null);

  assert.equal(revokeDeviceToken(claimed.phoneToken).revoked, true);
  assert.equal(verifyDeviceToken(claimed.phoneToken), null);
  assert.equal(verifyDeviceToken(pc.deviceToken), null);
});

test("ephemeral pairing is disabled in production", () => {
  assert.equal(isDevicePairingEnabled("production"), false);
  assert.equal(isDevicePairingEnabled("development"), true);
  assert.equal(isDevicePairingEnabled("test"), true);
  assert.equal(isDevicePairingEnabled(undefined), true);
});
