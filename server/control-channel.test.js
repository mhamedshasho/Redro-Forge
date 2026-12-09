import http from "node:http";
import test from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { createControlChannelHub } from "./control-channel.js";

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

function close(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

function connect(url, token) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, { headers: { Authorization: `Bearer ${token}` } });
    socket.once("open", () => resolve(socket));
    socket.once("error", reject);
  });
}

function envelope(overrides = {}) {
  return JSON.stringify({
    v: 1,
    type: "command_result",
    sessionId: "session-123456",
    nonce: "nonce-1234567890",
    ts: Date.now(),
    payload: { ok: true },
    ...overrides
  });
}

test("accepts a PC bearer token and emits a validated message", async () => {
  const server = http.createServer();
  const hub = createControlChannelHub({
    verifyToken: (token) => token === "pc-token" ? { deviceId: "device-1", role: "pc" } : null
  });
  hub.attach(server);
  const messages = [];
  hub.onMessage((event) => { if (event.type === "message") messages.push(event); });
  const port = await listen(server);
  const socket = await connect(`ws://127.0.0.1:${port}/ws/control`, "pc-token");
  socket.send(envelope());
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(messages.length, 1);
  assert.equal(messages[0].device.deviceId, "device-1");
  assert.equal(messages[0].envelope.type, "command_result");
  socket.close();
  hub.close();
  await close(server);
});

test("rejects non-PC credentials and replayed nonces", async () => {
  const server = http.createServer();
  const hub = createControlChannelHub({
    verifyToken: (token) => token === "phone-token"
      ? { deviceId: "device-1", role: "phone" }
      : token === "pc-token" ? { deviceId: "device-1", role: "pc" } : null
  });
  hub.attach(server);
  const port = await listen(server);
  await assert.rejects(connect(`ws://127.0.0.1:${port}/ws/control`, "phone-token"));
  const socket = await connect(`ws://127.0.0.1:${port}/ws/control`, "pc-token");
  socket.send(envelope());
  const closed = new Promise((resolve) => socket.once("close", (_code, reason) => resolve(String(reason))));
  socket.send(envelope());
  assert.equal(await closed, "replayed_nonce");
  hub.close();
  await close(server);
});

test("routes a request and resolves it from command_result", async () => {
  const server = http.createServer();
  const hub = createControlChannelHub({
    verifyToken: (token) => token === "pc-token" ? { deviceId: "device-1", role: "pc" } : null
  });
  hub.attach(server);
  const port = await listen(server);
  const socket = await connect(`ws://127.0.0.1:${port}/ws/control`, "pc-token");
  socket.on("message", (data) => {
    const request = JSON.parse(data.toString());
    socket.send(envelope({
      type: "command_result",
      sessionId: request.sessionId,
      nonce: "nonce-response-123456",
      payload: { ok: true, replyTo: request.nonce, result: "accepted" }
    }));
  });
  const result = await hub.request("device-1", {
    v: 1,
    type: "command",
    sessionId: "session-123456",
    nonce: "nonce-request-123456",
    ts: Date.now(),
    payload: { name: "machine.info" }
  });
  assert.deepEqual(result, { ok: true, replyTo: "nonce-request-123456", result: "accepted" });
  socket.close();
  hub.close();
  await close(server);
});
