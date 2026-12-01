import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createSqlitePairingStore, encryptCredential, decryptCredential } from "./sqlite-device-pairing-store.js";

const key = Buffer.alloc(32, 19).toString("base64");

function setup() {
  const directory = mkdtempSync(path.join(os.tmpdir(), "forge-pairing-"));
  const databasePath = path.join(directory, "pairing.sqlite");
  return { directory, databasePath, cleanup: () => rmSync(directory, { recursive: true, force: true }) };
}

test("SQLite pairing survives store restart and delivers the PC credential once", () => {
  const temp = setup();
  try {
    let store = createSqlitePairingStore({ databasePath: temp.databasePath, encryptionKey: key });
    const started = store.start("Forge PC");
    const claimed = store.claim(started.code);
    assert.equal(claimed.deviceName, "Forge PC");
    assert.equal(store.verify(claimed.phoneToken).role, "phone");
    store.close();

    store = createSqlitePairingStore({ databasePath: temp.databasePath, encryptionKey: key });
    const pc = store.status(started.pairingId, started.pollSecret);
    assert.equal(pc.status, "paired");
    assert.equal(pc.role, "pc");
    assert.equal(store.verify(pc.deviceToken).role, "pc");
    assert.throws(() => store.status(started.pairingId, started.pollSecret), /already delivered/);
    assert.throws(() => store.claim(started.code), /invalid, expired, or already used/);
    store.close();
  } finally {
    temp.cleanup();
  }
});

test("revoking either paired device revokes both credentials", () => {
  const temp = setup();
  try {
    const store = createSqlitePairingStore({ databasePath: temp.databasePath, encryptionKey: key });
    const started = store.start();
    const claimed = store.claim(started.code);
    const pc = store.status(started.pairingId, started.pollSecret);
    assert.equal(store.revoke(claimed.phoneToken).revoked, true);
    assert.equal(store.verify(claimed.phoneToken), null);
    assert.equal(store.verify(pc.deviceToken), null);
    assert.throws(() => store.revoke(pc.deviceToken), /invalid or expired/);
    store.close();
  } finally {
    temp.cleanup();
  }
});

test("pairing codes expire and malformed codes are rejected", () => {
  const temp = setup();
  try {
    let now = 1000000;
    const store = createSqlitePairingStore({ databasePath: temp.databasePath, encryptionKey: key, clock: () => now });
    const started = store.start();
    assert.throws(() => store.claim("123"), /8-digit/);
    now += 3 * 60 * 1000 + 1;
    assert.throws(() => store.claim(started.code), /invalid, expired, or already used/);
    store.close();
  } finally {
    temp.cleanup();
  }
});

test("AES-256-GCM credentials authenticate ciphertext", () => {
  const encrypted = encryptCredential("private-pc-token", key);
  assert.equal(decryptCredential(encrypted, key), "private-pc-token");
  assert.throws(() => decryptCredential(encrypted, Buffer.alloc(32, 20).toString("base64")));
});

test("store requires a valid encryption key and persistent path", () => {
  assert.throws(() => createSqlitePairingStore({ databasePath: ":memory:", encryptionKey: "bad" }));
  assert.throws(() => createSqlitePairingStore({ encryptionKey: key }));
});
