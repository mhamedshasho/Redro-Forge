import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFile, writeFile } from "node:fs/promises";
import { PROVIDER_CATALOG, buildProviderConfig } from "./provider-catalog.js";
import { buildApplication } from "./build-engine.js";
import { randomUUID } from "node:crypto";
import { verifyLicenseToken } from "./license.js";

const serverDir = path.dirname(fileURLToPath(import.meta.url));
try {
  const envFile = await readFile(path.join(serverDir, ".env"), "utf8");
  for (const line of envFile.split(/\r?\n/)) {
    const entry = line.trim();
    if (!entry || entry.startsWith("#")) continue;
    const separator = entry.indexOf("=");
    if (separator < 1) continue;
    const key = entry.slice(0, separator).trim();
    const value = entry.slice(separator + 1).trim().replace(/^([\"'])(.*)\1$/, "$2");
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
} catch {}
const env = process.env;
const appRoot = path.resolve(serverDir, "..");
const host = env.FORGE_HOST || "127.0.0.1";
const port = Number(env.FORGE_PORT || 8787);
const token = env.FORGE_ACCESS_TOKEN || "";
const allowedOrigins = new Set((env.FORGE_ALLOWED_ORIGINS || "https://mhamedshasho.github.io,http://localhost:4173,http://127.0.0.1:4173,http://localhost:8787,http://127.0.0.1:8787").split(",").map((x) => x.trim()).filter(Boolean));
const timeoutMs = Math.min(Math.max(Number(env.FORGE_REQUEST_TIMEOUT_MS || 45000), 5000), 120000);
const maxParallel = Math.min(Math.max(Number(env.FORGE_MAX_PARALLEL || 4), 1), 8);
const maxRequests = Math.min(Math.max(Number(env.FORGE_MAX_REQUESTS_PER_MINUTE || 8), 1), 60);
const requestLog = new Map();
const providerCooldowns = new Map();

let providers = PROVIDER_CATALOG.map((item) => buildProviderConfig(item, env));

function reloadProviders() {
  providers = PROVIDER_CATALOG.map((item) => buildProviderConfig(item, env));
}

function enabledProviders() {
  return providers.filter((provider) => provider.kind === "ollama" ? provider.enabled : Boolean(provider.key && (provider.id !== "custom" || provider.url)));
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
  if (req.headers["access-control-request-private-network"] === "true") res.setHeader("Access-Control-Allow-Private-Network", "true");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Forge-License");
  res.setHeader("Access-Control-Expose-Headers", "Content-Disposition, X-Forge-Build-Lead, X-Forge-Build-Files, X-Forge-Build-Reviewers, X-Forge-Build-ReviewAttempts, X-Forge-Build-Issues, X-Forge-Pages, X-Forge-OCR-Pages");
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
  for await (const chunk of req) { size += chunk.length; if (size > maxBytes) throw new Error("REQUEST_TOO_LARGE"); chunks.push(chunk); }
  return Buffer.concat(chunks);
}

async function readJson(req) {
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
      const error = new Error(response.status + ": " + String(message).slice(0, 300));
      error.status = response.status;
      const retryAfter = Number(response.headers.get("retry-after"));
      if (Number.isFinite(retryAfter) && retryAfter > 0) error.retryAfterMs = Math.min(retryAfter * 1000, 86400000);
      throw error;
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
  if (provider.kind === "anthropic") {
    const data = await fetchJson(provider.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": provider.key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: provider.model, max_tokens: 8192, system: systemText, messages: [{ role: "user", content: prompt }] })
    });
    const text = (data.content || []).filter((part) => part.type === "text").map((part) => part.text).join("\n").trim();
    if (!text) throw new Error("Empty response");
    return text;
  }
  if (provider.kind === "cohere") {
    const data = await fetchJson(provider.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + provider.key },
      body: JSON.stringify({ model: provider.model, max_tokens: 8192, messages: [{ role: "system", content: systemText }, { role: "user", content: prompt }] })
    });
    const text = (data.message?.content || []).map((part) => part.text || "").join("\n").trim();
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
  const endpoint = provider.id === "custom" && !/\/chat\/completions$/.test(provider.url) ? provider.url + "/chat/completions" : provider.url;
  const data = await fetchJson(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({ model: provider.model, messages, temperature: 0.25 })
  });
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("Empty response");
  return text;
}

function providerCooldownMs(error) {
  const message = String(error.message || "").toLowerCase();
  if (/daily|per day|quota|resource_exhausted|resource exhausted|insufficient quota|billing limit/.test(message)) return 24 * 60 * 60 * 1000;
  if (error.retryAfterMs) return error.retryAfterMs;
  if (error.status === 429 || /rate.?limit|too many requests/.test(message)) return 60 * 60 * 1000;
  if (error.status === 401 || error.status === 403) return 12 * 60 * 60 * 1000;
  return 60 * 1000;
}
async function handleChat(body) {
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt || prompt.length > 30000) throw Object.assign(new Error("Prompt must contain 1–30000 characters"), { status: 400 });
  const configured = enabledProviders();
  const available = configured.filter((provider) => (providerCooldowns.get(provider.id) || 0) <= Date.now());
  if (!available.length) {
    const retryAt = configured.length ? Math.min(...configured.map((provider) => providerCooldowns.get(provider.id) || Date.now() + 60000)) : null;
    return { status: "waiting", answer: null, providers: configured.map((provider) => ({ provider: provider.id, label: provider.label, model: provider.model, ok: false, error: "Provider cooling down or quota exhausted" })), retryAt, retryAfterMs: retryAt ? Math.max(30000, retryAt - Date.now()) : null, reason: configured.length ? "كل المزوّدات متوقفة مؤقتاً بسبب الحصة أو التهدئة. المهمة ستُعاد تلقائياً." : "لم يتم إعداد أي مزوّد. أضف مزوّداً أو فعّل Ollama المحلي." };
  }
  const local = available.find((provider) => provider.kind === "ollama");
  const ordered = local ? [local, ...available.filter((provider) => provider.id !== local.id)] : available;
  const system = (typeof body.system === "string" && body.system.trim() ? body.system.trim() + "\n\n" : "") +
    "Respond conversationally in natural Syrian Arabic (Levantine, preferably Aleppine) when explaining or discussing. Keep technical terms and code accurate. If the user asks for code, provide the complete requested code without unnecessary explanation. Do not claim to have edited files, run tests, or completed actions unless tools actually did so.";
  let results = [];
  let successes = [];
  for (let offset = 0; offset < ordered.length; offset += maxParallel) {
    const batch = ordered.slice(offset, offset + maxParallel);
    const batchResults = await Promise.all(batch.map(async (provider) => {
      try {
        const answer = await askProvider(provider, prompt, system);
        providerCooldowns.delete(provider.id);
        return { provider: provider.id, label: provider.label, model: provider.model, ok: true, answer };
      } catch (error) {
        providerCooldowns.set(provider.id, Date.now() + providerCooldownMs(error));
        return { provider: provider.id, label: provider.label, model: provider.model, ok: false, error: String(error.message || "Provider error").slice(0, 240), retryAt: providerCooldowns.get(provider.id) };
      }
    }));
    results.push(...batchResults);
    successes = results.filter((item) => item.ok);
  }
  if (!successes.length) {
    const retryAt = Math.min(...results.map((item) => item.retryAt || Date.now() + 60000));
    return { status: "waiting", requestId: randomUUID(), results, providers: results, answer: null, retryAt, retryAfterMs: Math.max(30000, retryAt - Date.now()), reason: "كل المزوّدات المتاحة حالياً غير متاحة أو استنفدت حصتها. ستُعاد المحاولة تلقائياً." };
  }
  let answer = successes.length === 1 ? successes[0].answer : "";
  let synthesisProvider = null;
  if (successes.length > 1) {
    const preferred = env.FORGE_SYNTHESIS_PROVIDER || successes[0].provider;
    const synthesizer = providers.find((provider) => provider.kind === "ollama" && successes.some((item) => item.provider === provider.id)) || providers.find((provider) => provider.id === preferred && successes.some((item) => item.provider === provider.id)) || providers.find((provider) => successes.some((item) => item.provider === provider.id));
    if (synthesizer) {
      const combined = successes.slice(0, 8).map((item) => "## " + item.label + " (" + item.model + ")\n" + item.answer.slice(0, 12000)).join("\n\n");
      try {
        answer = await askProvider(synthesizer, "Synthesize these independent AI responses into one high-quality answer. Resolve contradictions, preserve useful details, point out uncertainty, and do not invent facts.\n\nUSER REQUEST:\n" + prompt + "\n\nPROVIDER RESPONSES:\n" + combined, "You are the lead engineering reviewer for REDRO FORGE. Respond in natural Syrian Arabic for explanations. Compare model responses critically and produce one accurate, practical result.");
        synthesisProvider = synthesizer.id;
      } catch {
        answer = successes.map((item) => "### " + item.label + "\n" + item.answer).join("\n\n");
      }
    }
  }
  return { requestId: randomUUID(), status: "ok", answer, synthesisProvider, providers: results.map(({ provider, label, model, ok, error }) => ({ provider, label, model, ok, error })), used: successes.length };
}

const staticFiles = new Set(["/index.html", "/styles.css", "/app.js", "/manifest.webmanifest", "/sw.js"]);
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp"
};

async function serveApp(res, pathname) {
  let safePath = pathname;
  try { safePath = decodeURIComponent(pathname); } catch { return send(res, 400, { error: "Invalid path" }); }
  if (safePath === "/") safePath = "/index.html";
  const assetPath = safePath.startsWith("/assets/") && /^\/assets\/[a-zA-Z0-9._-]+$/.test(safePath);
  if (!staticFiles.has(safePath) && !assetPath) return send(res, 404, { error: "Not found" });
  const absolute = path.resolve(appRoot, "." + safePath);
  if (!absolute.startsWith(appRoot + path.sep)) return send(res, 403, { error: "Forbidden" });
  try {
    const data = await readFile(absolute);
    const extension = path.extname(absolute).toLowerCase();
    res.writeHead(200, {
      "Content-Type": mimeTypes[extension] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": safePath === "/sw.js" || safePath === "/index.html" ? "no-cache" : "public, max-age=3600",
      "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' http://127.0.0.1:8787; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
    });
    return res.end(data);
  } catch {
    return send(res, 404, { error: "File not found" });
  }
}

const server = http.createServer(async (req, res) => {
  if (!cors(req, res)) return send(res, 403, { error: "Origin not allowed" });
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  const url = new URL(req.url, "http://" + host + ":" + port);
  if (!url.pathname.startsWith("/api/")) return serveApp(res, url.pathname);
  if (req.method === "GET" && url.pathname === "/api/health") {
    return send(res, 200, { ok: true, service: "REDRO FORGE Local AI", freeTierOnly: false, mixedProviderPricing: true, providers: enabledProviders().map(({ id, label, model }) => ({ id, label, model })), authorized: Boolean(token && req.headers.authorization === "Bearer " + token), licensingConfigured: Boolean(env.FORGE_LICENSE_PUBLIC_KEY) });
  }
  if (url.pathname === "/api/providers" && req.method === "GET") {
    if (!token || req.headers.authorization !== "Bearer " + token) return send(res, 401, { error: "Local access token required" });
    const checked = verifyLicenseToken(req.headers["x-forge-license"], env.FORGE_LICENSE_PUBLIC_KEY || "");
    if (!checked.valid || !checked.license.features.includes("forge")) return send(res, 403, { error: checked.reason || "A valid REDRO FORGE license is required." });
    return send(res, 200, { providers: PROVIDER_CATALOG.map((item) => {
      const current = providers.find((provider) => provider.id === item.id);
      return { id: item.id, label: item.label, configured: Boolean(current && (current.kind === "ollama" ? current.enabled : current.key)), model: current?.model || item.model, kind: item.kind };
    }) });
  }
  if (url.pathname === "/api/providers/config" && req.method === "POST") {
    if (!token || req.headers.authorization !== "Bearer " + token) return send(res, 401, { error: "Local access token required" });
    const checked = verifyLicenseToken(req.headers["x-forge-license"], env.FORGE_LICENSE_PUBLIC_KEY || "");
    if (!checked.valid || !checked.license.features.includes("forge")) return send(res, 403, { error: checked.reason || "A valid REDRO FORGE license is required." });
    try {
      const body = await readJson(req);
      const item = PROVIDER_CATALOG.find((entry) => entry.id === body.providerId);
      if (!item) return send(res, 400, { error: "Unknown provider." });
      const values = {};
      if (item.id === "ollama") {
        values.OLLAMA_ENABLED = body.enabled === false ? "false" : "true";
        if (typeof body.baseUrl === "string" && body.baseUrl.trim()) {
          const localUrl = body.baseUrl.trim();
          if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(?:\/|$)/i.test(localUrl)) return send(res, 400, { error: "Ollama must use a local localhost address." });
          values.OLLAMA_BASE_URL = localUrl;
        }
      } else {
        const apiKey = String(body.apiKey || "").trim();
        if (!apiKey || apiKey.length > 4096 || /[\r\n]/.test(apiKey)) return send(res, 400, { error: "Enter a valid API key." });
        values[item.env] = apiKey;
        if (body.providerId === "custom") {
          const endpoint = String(body.baseUrl || "").trim();
          if (!/^https:\/\//i.test(endpoint) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(?:\/|$)/i.test(endpoint)) return send(res, 400, { error: "Custom API URL must use HTTPS or localhost." });
          values.FORGE_CUSTOM_API_URL = endpoint;
        }
      }
      if (typeof body.model === "string" && body.model.trim()) {
        const model = body.model.trim();
        if (model.length > 180 || /[\r\n]/.test(model)) return send(res, 400, { error: "Invalid model name." });
        values["FORGE_MODEL_" + item.id.toUpperCase()] = model;
        if (item.id === "ollama") values.OLLAMA_MODEL = model;
        if (item.id === "custom") values.FORGE_CUSTOM_MODEL = model;
      }
      const envPath = path.join(serverDir, ".env");
      let lines = [];
      try { lines = (await readFile(envPath, "utf8")).split(/\r?\n/); } catch {}
      for (const [key, value] of Object.entries(values)) {
        const line = key + "=" + value;
        const index = lines.findIndex((entry) => entry.startsWith(key + "="));
        if (index >= 0) lines[index] = line;
        else lines.push(line);
        process.env[key] = value;
      }
      await writeFile(envPath, lines.filter(Boolean).join("\n") + "\n", { mode: 0o600 });
      reloadProviders();
      return send(res, 200, { ok: true, providers: enabledProviders().map(({ id, label, model }) => ({ id, label, model })) });
    } catch (error) {
      return send(res, 400, { error: String(error.message || "Could not save provider settings").slice(0, 300) });
    }
  }
  if (url.pathname === "/api/providers/test" && req.method === "POST") {
    if (!token || req.headers.authorization !== "Bearer " + token) return send(res, 401, { error: "Local access token required" });
    const checked = verifyLicenseToken(req.headers["x-forge-license"], env.FORGE_LICENSE_PUBLIC_KEY || "");
    if (!checked.valid || !checked.license.features.includes("forge")) return send(res, 403, { error: checked.reason || "A valid REDRO FORGE license is required." });
    try {
      const body = await readJson(req);
      const provider = enabledProviders().find((item) => item.id === body.providerId);
      if (!provider) return send(res, 404, { error: "Provider is not configured." });
      const answer = await askProvider(provider, "Reply with exactly: REDRO FORGE CONNECTION OK", "You are a connection test. Reply with the exact requested phrase.");
      return send(res, 200, { ok: true, provider: provider.id, model: provider.model, answer: answer.slice(0, 120) });
    } catch (error) {
      return send(res, 502, { error: String(error.message || "Provider test failed").slice(0, 300) });
    }
  }
  if (req.method === "GET" && url.pathname === "/api/license/verify") {
    if (!token || req.headers.authorization !== "Bearer " + token) return send(res, 401, { valid: false, error: "Local access token required" });
    const checked = verifyLicenseToken(req.headers["x-forge-license"], env.FORGE_LICENSE_PUBLIC_KEY || "");
    return send(res, checked.valid ? 200 : 403, checked.valid ? { valid: true, license: checked.license } : { valid: false, error: checked.reason });
  }
  if (url.pathname !== "/api/chat" && url.pathname !== "/api/pdf/convert" && url.pathname !== "/api/build") return send(res, 404, { error: "Not found" });
  if (url.pathname === "/api/pdf/convert" && req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  if (url.pathname === "/api/chat" && req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  if (url.pathname === "/api/pdf/convert") {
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
  if (url.pathname === "/api/build" && req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  if (url.pathname === "/api/build" && req.method === "POST") {
    if (!token || req.headers.authorization !== "Bearer " + token) return send(res, 401, { error: "Local access token required" });
    const checked = verifyLicenseToken(req.headers["x-forge-license"], env.FORGE_LICENSE_PUBLIC_KEY || "");
    if (!checked.valid || !checked.license.features.includes("forge")) return send(res, 403, { error: checked.reason || "A valid REDRO FORGE license is required." });
    if (!allowedRate(req)) return send(res, 429, { error: "Local request limit reached. Try again in one minute." });
    try {
      const body = await readJson(req);
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt || prompt.length > 30000) return send(res, 400, { error: "Prompt must contain 1–30000 characters." });
      const active = enabledProviders().filter((provider) => (providerCooldowns.get(provider.id) || 0) <= Date.now());
      if (!active.length) return send(res, 503, { error: "لا يوجد مزوّد AI متاح حالياً. أضف مفاتيح API أو انتظر انتهاء التهدئة." });
      const name = String(body.projectName || "REDRO-FORGE-APP").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "REDRO-FORGE-APP";
      const buildAskProvider = async (provider, task, system) => {
        try {
          const answer = await askProvider(provider, task, system);
          providerCooldowns.delete(provider.id);
          return answer;
        } catch (error) {
          providerCooldowns.set(provider.id, Date.now() + providerCooldownMs(error));
          throw error;
        }
      };
      const result = await buildApplication({ prompt, projectName: name, providers: active, askProvider: buildAskProvider });
      res.writeHead(200, {
        "Content-Type": "application/zip",
        "Content-Length": result.archive.length,
        "Content-Disposition": "attachment; filename=" + name + ".zip",
        "Cache-Control": "no-store",
        "X-Forge-Build-Lead": result.lead,
        "X-Forge-Build-Files": String(result.files.length),
        "X-Forge-Build-Reviewers": String(result.reviewers.filter((item) => !item.error).length),
        "X-Forge-Build-ReviewAttempts": String(result.reviewers.length),
        "X-Forge-Build-Issues": String(result.issueCount)
      });
      return res.end(result.archive);
    } catch (error) {
      return send(res, 502, { error: String(error.message || "Application build failed").slice(0, 500) });
    }
  }
  if (!token || req.headers.authorization !== "Bearer " + token) return send(res, 401, { error: "Local access token required" });
  const checked = verifyLicenseToken(req.headers["x-forge-license"], env.FORGE_LICENSE_PUBLIC_KEY || "");
  if (!checked.valid || !checked.license.features.includes("forge")) return send(res, 403, { error: checked.reason || "A valid REDRO FORGE license is required." });
  if (!allowedRate(req)) return send(res, 429, { error: "Local request limit reached. Try again in one minute." });
  try {
    const body = await readJson(req);
    const result = await handleChat(body);
    return send(res, result.status === "waiting" ? 503 : result.status === "failed" ? 502 : 200, result);
  } catch (error) {
    return send(res, error.status || (error.message === "REQUEST_TOO_LARGE" ? 413 : 400), { error: String(error.message || "Request failed").slice(0, 400) });
  }
});

server.listen(port, host, () => {
  console.log("REDRO FORGE Local AI listening at http://" + host + ":" + port);
  console.log("Enabled providers: " + (enabledProviders().map((p) => p.id).join(", ") || "none"));
  if (!token) console.warn("Set FORGE_ACCESS_TOKEN in server/.env before using /api/chat.");
});