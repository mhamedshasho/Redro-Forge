import test from "node:test";
import assert from "node:assert/strict";
import {
  startDevicePairing,
  claimDevicePairing,
  getPairingStatus,
  verifyDeviceToken,
  revokeDeviceToken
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
  assert.equal(status.deviceToken, claimed.deviceToken);
  assert.equal(status.role, "pc");
  assert.notEqual(status.deviceToken, claimed.phoneToken);
  assert.equal(verifyDeviceToken(status.deviceToken).role, "pc");

  assert.throws(() => claimDevicePairing(started.code), /invalid, expired, or already used/);
  assert.throws(() => getPairingStatus(started.pairingId, started.pollSecret), /already delivered/);

  assert.equal(revokeDeviceToken(claimed.deviceToken).revoked, true);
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
