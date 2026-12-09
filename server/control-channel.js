import { WebSocketServer } from "ws";

const MAX_MESSAGE_BYTES = 64 * 1024;
const CLOCK_SKEW_MS = 60 * 1000;
const ALLOWED_TYPES = new Set(["ping", "session_request", "command", "command_result"]);

function bearerToken(request) {
  const value = request.headers.authorization;
  return typeof value === "string" && value.startsWith("Bearer ") ? value.slice(7).trim() : "";
}

function rejectUpgrade(socket, status, message) {
  socket.write(`HTTP/1.1 ${status} Unauthorized\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${Buffer.byteLength(message)}\r\n\r\n${message}`);
  socket.destroy();
}

function validateEnvelope(raw, now) {
  if (Buffer.byteLength(raw, "utf8") > MAX_MESSAGE_BYTES) return { error: "message_too_large" };
  let value;
  try { value = JSON.parse(raw); } catch { return { error: "invalid_json" }; }
  if (!value || value.v !== 1 || typeof value.type !== "string" || !ALLOWED_TYPES.has(value.type)) return { error: "invalid_envelope" };
  if (typeof value.sessionId !== "string" || value.sessionId.length < 8 || value.sessionId.length > 96) return { error: "invalid_session" };
  if (typeof value.nonce !== "string" || value.nonce.length < 16 || value.nonce.length > 128 || /\s/.test(value.nonce)) return { error: "invalid_nonce" };
  if (!Number.isSafeInteger(value.ts) || Math.abs(now - value.ts) > CLOCK_SKEW_MS) return { error: "timestamp_out_of_window" };
  if (value.payload !== undefined && (typeof value.payload !== "object" || value.payload === null || Array.isArray(value.payload))) return { error: "invalid_payload" };
  return { value };
}

export function createControlChannelHub({ verifyToken, clock = () => Date.now() } = {}) {
  if (typeof verifyToken !== "function") throw new TypeError("verifyToken must be a function");
  const connections = new Map();
  const seenNonces = new Map();
  const pending = new Map();
  const listeners = new Set();
  let wss;
  let upgradeHandler;

  function cleanup(now) {
    for (const [nonce, timestamp] of seenNonces) if (now - timestamp > CLOCK_SKEW_MS) seenNonces.delete(nonce);
  }

  function emit(event) {
    for (const listener of listeners) {
      try { listener(event); } catch { /* listeners cannot break the transport */ }
    }
  }

  function attach(server, pathname = "/ws/control") {
    if (wss) throw new Error("Control channel hub is already attached");
    wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
    upgradeHandler = (request, socket, head) => {
      let url;
      try { url = new URL(request.url, "http://localhost"); } catch { return rejectUpgrade(socket, "400 Bad Request", "Invalid WebSocket URL"); }
      if (url.pathname !== pathname) return socket.destroy();
      const device = verifyToken(bearerToken(request));
      if (!device || device.role !== "pc") return rejectUpgrade(socket, "401 Unauthorized", "Invalid device credential");
      wss.handleUpgrade(request, socket, head, (connection) => {
        const previous = connections.get(device.deviceId);
        if (previous) previous.close(4001, "Replaced by a newer connection");
        connections.set(device.deviceId, { connection, device });
        emit({ type: "connected", device });
        connection.on("message", (data, isBinary) => {
          if (isBinary) return connection.close(1003, "Text messages only");
          const raw = data.toString("utf8");
          const now = clock();
          cleanup(now);
          const parsed = validateEnvelope(raw, now);
          if (parsed.error) return connection.close(1008, parsed.error);
          if (seenNonces.has(parsed.value.nonce)) return connection.close(1008, "replayed_nonce");
          seenNonces.set(parsed.value.nonce, parsed.value.ts);
          emit({ type: "message", device, envelope: parsed.value });
          if (parsed.value.type === "command_result") {
            const replyTo = parsed.value.payload?.replyTo;
            const waiter = typeof replyTo === "string" ? pending.get(replyTo) : null;
            if (waiter) {
              pending.delete(replyTo);
              clearTimeout(waiter.timer);
              waiter.resolve(parsed.value.payload);
            }
          }
        });
        connection.once("close", () => {
          if (connections.get(device.deviceId)?.connection === connection) {
            connections.delete(device.deviceId);
            emit({ type: "disconnected", device });
          }
        });
        connection.on("error", (error) => emit({ type: "error", device, error }));
      });
    };
    server.on("upgrade", upgradeHandler);
    return wss;
  }

  function send(deviceId, envelope) {
    const entry = connections.get(String(deviceId));
    if (!entry || entry.connection.readyState !== 1) return false;
    const parsed = validateEnvelope(JSON.stringify(envelope), clock());
    if (parsed.error) throw new Error(`Invalid outbound control message: ${parsed.error}`);
    entry.connection.send(JSON.stringify(parsed.value));
    return true;
  }

  function request(deviceId, envelope, timeoutMs = 30000) {
    const replyTo = envelope?.nonce;
    if (typeof replyTo !== "string" || replyTo.length < 16) return Promise.reject(new Error("A request nonce is required"));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(replyTo);
        reject(Object.assign(new Error("Companion response timed out"), { status: 504 }));
      }, timeoutMs);
      pending.set(replyTo, { resolve, reject, timer });
      if (!send(deviceId, envelope)) {
        clearTimeout(timer);
        pending.delete(replyTo);
        reject(Object.assign(new Error("Companion is offline"), { status: 503 }));
      }
    });
  }

  function onMessage(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function close() {
    if (upgradeHandler) upgradeHandler = null;
    for (const { connection } of connections.values()) connection.close(1001, "Server stopping");
    connections.clear();
    for (const [nonce, waiter] of pending) {
      clearTimeout(waiter.timer);
      waiter.reject(Object.assign(new Error("Control channel stopped"), { status: 503 }));
      pending.delete(nonce);
    }
    if (wss) wss.close();
    wss = undefined;
  }

  return {
    attach,
    close,
    send,
    request,
    onMessage,
    connectedDeviceIds: () => [...connections.keys()]
  };
}

export const controlChannelLimits = Object.freeze({ maxMessageBytes: MAX_MESSAGE_BYTES, clockSkewMs: CLOCK_SKEW_MS });
