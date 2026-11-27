import http from "node:http";
import { randomUUID } from "node:crypto";
import { verifyLicenseToken } from "./license.js";
import { verifyLicenseToken } from "./license.js";

const env = process.env;
const host = env.FORGE_HOST || "127.0.0.1";
const port = Number(env.FORGE_PORT || 8787);
const token = env.FORGE_ACCESS_TOKEN || "";
const allowedOrigins = new Set((env.FORGE_ALLOWED_ORIGINS || "https://mhamedshasho.github.io,http://localhost:4173,http://127.0.0.1:4173").split(",").map((x) => x.trim()).filter(Boolean));
const timeoutMs = Math.min(Math.max(Number(env.FORGE_REQUEST_TIMEOUT_MS || 45000), 5000), 120000);
const maxParallel = Math.min(Math.max(Number(env.FORGE_MAX_PARALLEL || 5), 1), 8);
const maxRequests = Math.min(Math.max(Number(env.FORGE_MAX_REQUESTS_PER_MINUTE || 8), 1), 60);
const requestLog = new Map();

const providers = [
  { id: "gemini", label: "Google Gemini", kind: "gemini", key: env.GEMINI_API_KEY, model: "gemini-2.5-flash" },
  { id: "groq", label: "Groq", kind: "openai", key: env.GROQ_API_KEY, model: "llama-3.3-70b-versatile", url: "https://api.groq.com/openai/v1/chat/completions" },
  { id: "openrouter", label: "OpenRouter", kind: "openai", key: env.OPENROUTER_API_KEY, model: "openrouter/free", url: "https://openrouter.ai/api/v1/chat/completions" },
  { id: "cerebras", label: "Cerebras", kind: "openai", key: env.CEREBRAS_API_KEY, model: "llama-3.3-70b", url: "https://api.cerebras.ai/v1/chat/completions" },
  { id: "ollama", label: "Ollama local", kind: "ollama", enabled: env.OLLAMA_ENABLED === "true", model: env.OLLAMA_MODEL || "qwen2.5-coder:7b", url: (env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, "") + "/api/chat" }
];

function enabledProviders() {
  return providers.filter((p) => p.kind === "ollama" ? p.enabled : Boolean(p.key));
}

function send(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(data));
}

function cors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (!allowedOrigins.has(origin)) return false;
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Forge-License");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  return true;
}

function allowedRate(req) {
  const ip = req.socket.remoteAddress || "local";
  const now = Date.now();
  const recent = (requestLog.get(ip) || []).filter((stamp) => now - stamp < 60000);
  if (recent.length >= maxRequests) return false;
  recent.push(now);
  requestLog.set(ip, recent);
  return true;
}

async function readBuffer(req, maxBytes = 50 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("REQUEST_TOO_LARGE");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
import http from "node:http";
import { randomUUID } from "node:crypto";
import { verifyLicenseToken } from "./license.js";
import { verifyLicenseToken } from "./license.js";

const env = process.env;
const host = env.FORGE_HOST || "127.0.0.1";
const port = Number(env.FORGE_PORT || 8787);
const token = env.FORGE_ACCESS_TOKEN || "";
const allowedOrigins = new Set((env.FORGE_ALLOWED_ORIGINS || "https://mhamedshasho.github.io,http://localhost:4173,http://127.0.0.1:4173").split(",").map((x) => x.trim()).filter(Boolean));
const timeoutMs = Math.min(Math.max(Number(env.FORGE_REQUEST_TIMEOUT_MS || 45000), 5000), 120000);
const maxParallel = Math.min(Math.max(Number(env.FORGE_MAX_PARALLEL || 5), 1), 8);
const maxRequests = Math.min(Math.max(Number(env.FORGE_MAX_REQUESTS_PER_MINUTE || 8), 1), 60);
const requestLog = new Map();

const providers = [
  { id: "gemini", label: "Google Gemini", kind: "gemini", key: env.GEMINI_API_KEY, model: "gemini-2.5-flash" },
  { id: "groq", label: "Groq", kind: "openai", key: env.GROQ_API_KEY, model: "llama-3.3-70b-versatile", url: "https://api.groq.com/openai/v1/chat/completions" },
  { id: "openrouter", label: "OpenRouter", kind: "openai", key: env.OPENROUTER_API_KEY, model: "openrouter/free", url: "https://openrouter.ai/api/v1/chat/completions" },
  { id: "cerebras", label: "Cerebras", kind: "openai", key: env.CEREBRAS_API_KEY, model: "llama-3.3-70b", url: "https://api.cerebras.ai/v1/chat/completions" },
  { id: "ollama", label: "Ollama local", kind: "ollama", enabled: env.OLLAMA_ENABLED === "true", model: env.OLLAMA_MODEL || "qwen2.5-coder:7b", url: (env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, "") + "/api/chat" }
];

function enabledProviders() {
  return providers.filter((p) => p.kind === "ollama" ? p.enabled : Boolean(p.key));
}

function send(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(data));
}

function cors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (!allowedOrigins.has(origin)) return false;
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Forge-License");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  return true;
}

function allowedRate(req) {
  const ip = req.socket.remoteAddress || "local";
  const now = Date.now();
  const recent = (requestLog.get(ip) || []).filter((stamp) => now - stamp < 60000);
  if (recent.length >= maxRequests) return false;
  recent.push(now);
  requestLog.set(ip, recent);
  return true;
}

async function readBuffer(req, maxBytes = 50 * 1024 * 1024) {\n  const chunks = [];\n  let size = 0;\n  for await (const chunk of req) { size += chunk.length; if (size > maxBytes) throw new Error("REQUEST_TOO_LARGE"); chunks.push(chunk); }\n  return Buffer.concat(chunks);\n}\n\nasync function readJson(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 100000) throw new Error("REQUEST_TOO_LARGE");
  }
  return JSON.parse(raw || "{}");
}

async function fetchJson(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = typeof data.error === "string" ? data.error : data.error?.message || data.message || "Provider request failed";
      throw new Error(response.status + ": " + String(message).slice(0, 300));
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function askProvider(provider, prompt, system) {
  const systemText = system || "You are REDRO FORGE, a precise personal software engineering assistant. Be honest about limitations and never claim unperformed work.";
  const messages = [{ role: "system", content: systemText }, { role: "user", content: prompt }];
  if (provider.kind === "gemini") {
    const data = await fetchJson("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(provider.model) + ":generateContent?key=" + encodeURIComponent(provider.key), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: systemText }] }, contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.25 } })
    });
    const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("\n").trim();
    if (!text) throw new Error("Empty response");
    return text;
  }
  if (provider.kind === "ollama") {
    const data = await fetchJson(provider.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: provider.model, stream: false, messages, options: { temperature: 0.25 } })
    });
    const text = data.message?.content?.trim();
    if (!text) throw new Error("Empty response");
    return text;
  }
  const headers = { "Content-Type": "application/json", Authorization: "Bearer " + provider.key };
  if (provider.id === "openrouter") {
    headers["HTTP-Referer"] = "https://mhamedshasho.github.io";
    headers["X-Title"] = "REDRO FORGE Personal";
  }
  const data = await fetchJson(provider.url, {
    method: "POST",
    headers,
    body: JSON.stringify({ model: provider.model, messages, temperature: 0.25 })
  });
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("Empty response");
  return text;
}

async function handleChat(body) {
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt || prompt.length > 30000) throw Object.assign(new Error("Prompt must contain 1–30000 characters"), { status: 400 });
  const active = enabledProviders().slice(0, maxParallel);
  if (!active.length) throw Object.assign(new Error("No AI providers configured. Add free-tier API keys to server/.env or enable local Ollama."), { status: 503 });

  const results = await Promise.all(active.map(async (provider) => {
    try {
      const answer = await askProvider(provider, prompt, body.system);
      return { provider: provider.id, label: provider.label, model: provider.model, ok: true, answer };
    } catch (error) {
      return { provider: provider.id, label: provider.label, model: provider.model, ok: false, error: String(error.message || "Provider error").slice(0, 240) };
    }
  }));
  const successes = results.filter((item) => item.ok);
  if (!successes.length) return { requestId: randomUUID(), status: "failed", results, answer: null };

  let answer = successes.length === 1 ? successes[0].answer : "";
  let synthesisProvider = null;
  if (successes.length > 1) {
    const preferred = env.FORGE_SYNTHESIS_PROVIDER || successes[0].provider;
    const synthesizer = providers.find((p) => p.id === preferred && successes.some((x) => x.provider === p.id)) || providers.find((p) => successes.some((x) => x.provider === p.id));
    if (synthesizer) {
      const combined = successes.map((item) => "## " + item.label + " (" + item.model + ")\n" + item.answer).join("\n\n");
      try {
        answer = await askProvider(synthesizer,
          "Synthesize these independent AI responses into one high-quality answer. Resolve contradictions, preserve useful details, point out uncertainty, and do not invent facts.\n\nUSER REQUEST:\n" + prompt + "\n\nPROVIDER RESPONSES:\n" + combined,
          "You are the lead engineering reviewer for REDRO FORGE. Compare model responses critically and produce one accurate, practical result.");
        synthesisProvider = synthesizer.id;
      } catch {
        answer = successes.map((item) => "### " + item.label + "\n" + item.answer).join("\n\n");
      }
    } else {
      answer = successes.map((item) => "### " + item.label + "\n" + item.answer).join("\n\n");
    }
  }
  return { requestId: randomUUID(), status: "ok", answer, synthesisProvider, providers: results.map(({ provider, label, model, ok, error }) => ({ provider, label, model, ok, error })), used: successes.length };
}

const server = http.createServer(async (req, res) => {
  if (!cors(req, res)) return send(res, 403, { error: "Origin not allowed" });
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  const url = new URL(req.url, "http://" + host + ":" + port);
  if (req.method === "GET" && url.pathname === "/api/health") {
    return send(res, 200, { ok: true, service: "REDRO FORGE Local AI", freeTierOnly: true, providers: enabledProviders().map(({ id, label, model }) => ({ id, label, model })), authorized: Boolean(token && req.headers.authorization === "Bearer " + token), licensingConfigured: Boolean(env.FORGE_LICENSE_PUBLIC_KEY) });
  }
  if (req.method === "GET" && url.pathname === "/api/license/verify") {
    if (!token || req.headers.authorization !== "Bearer " + token) return send(res, 401, { valid: false, error: "Local access token required" });
    const checked = verifyLicenseToken(req.headers["x-forge-license"], env.FORGE_LICENSE_PUBLIC_KEY || "");
    return send(res, checked.valid ? 200 : 403, checked.valid ? { valid: true, license: checked.license } : { valid: false, error: checked.reason });
  }
  if (url.pathname !== "/api/chat" && url.pathname !== "/api/pdf/convert") return send(res, 404, { error: "Not found" });
  if (url.pathname === "/api/pdf/convert" && req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  if (url.pathname === "/api/chat" && req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  if (!token || req.headers.authorization !== "Bearer " + token) return send(res, 401, { error: "Local access token required" });
  if (url.pathname === "/api/pdf/convert") {
    const checked = verifyLicenseToken(req.headers["x-forge-license"], env.FORGE_LICENSE_PUBLIC_KEY || "");
    if (!checked.valid) return send(res, 403, { error: checked.reason || "A valid REDRO FORGE license is required." });
    if (!checked.license.features.includes("pdf")) return send(res, 403, { error: "This license does not include PDF conversion." });
    if (!allowedRate(req)) return send(res, 429, { error: "Local request limit reached. Try again in one minute." });
    try {
      const format = url.searchParams.get("format") || "docx";
      const ocr = url.searchParams.get("ocr") || "auto";
      const languages = url.searchParams.get("languages") || "ara+eng";
      const input = await readBuffer(req);
      const { convertPdf } = await import("./pdf-converter.js");
      const converted = await convertPdf(input, format, { ocr, languages });
      res.writeHead(200, {
        "Content-Type": converted.contentType,
        "Content-Length": converted.buffer.length,
        "Content-Disposition": "attachment; filename=converted." + converted.extension,
        "Cache-Control": "no-store",
        "X-Forge-Pages": String(converted.pages.length),
        "X-Forge-OCR-Pages": String(converted.pages.filter((page) => page.method === "ocr").length)
      });
      return res.end(converted.buffer);
    } catch (error) {
      return send(res, error.message === "REQUEST_TOO_LARGE" ? 413 : 422, { error: String(error.message || "PDF conversion failed").slice(0, 400) });
    }
  }
  const checked = verifyLicenseToken(req.headers["x-forge-license"], env.FORGE_LICENSE_PUBLIC_KEY || "");
  if (!checked.valid || !checked.license.features.includes("forge")) return send(res, 403, { error: checked.reason || "A valid REDRO FORGE license is required." });
  if (!allowedRate(req)) return send(res, 429, { error: "Local request limit reached. Try again in one minute." });
  try {
    const body = await readJson(req);
    const result = await handleChat(body);
    return send(res, result.status === "failed" ? 502 : 200, result);
  } catch (error) {
    return send(res, error.status || (error.message === "REQUEST_TOO_LARGE" ? 413 : 400), { error: String(error.message || "Request failed").slice(0, 400) });
  }
});

server.listen(port, host, () => {
  console.log("REDRO FORGE Local AI listening at http://" + host + ":" + port);
  console.log("Enabled providers: " + (enabledProviders().map((p) => p.id).join(", ") || "none"));
  if (!token) console.warn("Set FORGE_ACCESS_TOKEN in server/.env before using /api/chat.");
});