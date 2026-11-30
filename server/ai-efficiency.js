import { createHash } from "node:crypto";

const responseCache = new Map();
const MAX_CACHE_ENTRIES = 250;

function stableKey(messages, model) {
  return createHash("sha256").update(JSON.stringify({ model: model || "provider-default", messages })).digest("hex");
}

function cacheEligible(messages) {
  if (!Array.isArray(messages) || messages.some((item) => item.role === "tool" || item.tool_calls?.length)) return false;
  const latest = [...messages].reverse().find((item) => item.role === "user")?.content || "";
  if (typeof latest !== "string" || latest.length < 8 || latest.length > 5000) return false;
  if (/\b(now|today|current|latest|weather|price|stock|news|status|time)\b|الآن|اليوم|حالياً|حاليا|آخر تحديث|السعر|الطقس|الأخبار|حالة الاتصال/i.test(latest)) return false;
  return true;
}

export function getCachedResponse(messages, model, ttlMs = 120000) {
  if (!cacheEligible(messages)) return null;
  const key = stableKey(messages, model);
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > ttlMs) {
    responseCache.delete(key);
    return null;
  }
  return structuredClone(entry.message);
}

export function setCachedResponse(messages, model, message, ttlMs = 120000) {
  if (!cacheEligible(messages) || !message || message.tool_calls?.length || typeof message.content !== "string" || !message.content.trim()) return false;
  const key = stableKey(messages, model);
  responseCache.set(key, { createdAt: Date.now(), message: structuredClone(message) });
  while (responseCache.size > MAX_CACHE_ENTRIES) responseCache.delete(responseCache.keys().next().value);
  return true;
}

export async function sendLangfuseTrace({ name, model, usage, latencyMs, status, cacheHit = false }) {
  const publicKey = process.env.LANGFUSE_PUBLIC_KEY || "";
  const secretKey = process.env.LANGFUSE_SECRET_KEY || "";
  const baseUrl = (process.env.LANGFUSE_BASE_URL || "https://cloud.langfuse.com").replace(/\/$/, "");
  if (!publicKey || !secretKey) return;
  const auth = Buffer.from(publicKey + ":" + secretKey).toString("base64");
  const now = new Date().toISOString();
  const traceId = createHash("sha256").update(String(name) + now + Math.random()).digest("hex").slice(0, 32);
  const body = {
    batch: [
      { id: traceId, type: "trace-create", timestamp: now, body: { id: traceId, name: "redro-forge-" + name, metadata: { status, cacheHit } } },
      { id: createHash("sha256").update(traceId + "-generation").digest("hex").slice(0, 32), type: "generation-create", timestamp: now, body: { id: createHash("sha256").update(traceId + "-generation").digest("hex").slice(0, 32), traceId, name: "model-call", model: model || "provider-default", usage: usage || undefined, completionStartTime: now, endTime: now, metadata: { latencyMs, status, cacheHit } } }
    ]
  };
  try {
    await fetch(baseUrl + "/api/public/ingestion", {
      method: "POST",
      headers: { Authorization: "Basic " + auth, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(2500)
    });
  } catch {}
}

export function tokenBudgetForTask(task) {
  const key = "FORGE_MAX_TOKENS_" + String(task || "default").toUpperCase();
  const configured = Number(process.env[key] || process.env.FORGE_MAX_OUTPUT_TOKENS || 1800);
  return Math.min(Math.max(Number.isFinite(configured) ? configured : 1800, 128), 8192);
}
