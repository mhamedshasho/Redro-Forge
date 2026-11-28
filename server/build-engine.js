import JSZip from "jszip";

function parseJsonObject(raw) {
  const text = String(raw || "").trim().replace(/^\uFEFF/, "");
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  if (!candidate || !candidate.startsWith("{")) throw new Error("The AI did not return a valid structured project.");
  return JSON.parse(candidate);
}

function normalizeFiles(value) {
  const source = Array.isArray(value) ? value : value?.files;
  if (!Array.isArray(source)) throw new Error("The generated project has no files array.");
  if (source.length < 1 || source.length > 60) throw new Error("Generated project must contain between 1 and 60 files.");
  const files = [];
  let total = 0;
  const seen = new Set();
  for (const item of source) {
    const filePath = String(item?.path || "").replace(/\\/g, "/").replace(/^\/+/, "");
    const content = typeof item?.content === "string" ? item.content : "";
    if (!filePath || filePath.length > 180 || filePath.split("/").some((part) => !part || part === "." || part === "..") || !/^[a-zA-Z0-9._/-]+$/.test(filePath)) continue;
    if (/^(\.env|\.git|node_modules|dist\/\.cache)(\/|$)/i.test(filePath) || /(^|\/)\.env($|\.)/i.test(filePath)) continue;
    if (seen.has(filePath) || content.length > 300000) continue;
    seen.add(filePath);
    total += content.length;
    if (total > 3000000) throw new Error("Generated project exceeds the 3 MB source limit.");
    files.push({ path: filePath, content });
  }
  if (!files.some((file) => file.path === "index.html")) throw new Error("The AI project must include an index.html entry point.");
  return files;
}

function promptForBuild(prompt, projectName) {
  return [
    "Build a complete, runnable application from the user's requirements. You are the lead full-stack engineer in REDRO FORGE.",
    "Return ONLY one valid JSON object with this exact shape: {\\"files\\":[{\\"path\\":\\"index.html\\",\\"content\\":\\"...full source...\\"}]}",
    "Generate real source files, not a plan, pseudo-code, explanation, or starter record manager.",
    "Include all source files required to run the application. Prefer a self-contained HTML/CSS/JavaScript PWA with no build step unless the request explicitly requires a framework.",
    "Use semantic accessible responsive UI, Arabic RTL by default if the request is Arabic, and robust validation, empty states, error states, and local persistence when appropriate.",
    "Do not include API secrets, fake credentials, external paid services, or non-existent endpoints. Document any required external API setup.",
    "Never claim features exist unless implemented in the returned files. Include README.md with exact run instructions and honest limitations.",
    "Keep each file complete. Escape JSON strings correctly. No markdown fences.",
    "Project name: " + projectName,
    "User requirements:\\n" + prompt
  ].join("\n\n");
}

export async function buildApplication({ prompt, projectName, providers, askProvider }) {
  const orderedLeads = [
    ...providers.filter((item) => item.kind === "ollama"),
    ...providers.filter((item) => ["openai", "gemini", "anthropic"].includes(item.kind)),
    ...providers.filter((item) => item.kind !== "ollama" && !["openai", "gemini", "anthropic"].includes(item.kind))
  ];
  if (!orderedLeads.length) throw new Error("No AI provider is currently configured.");
  let lead = null;
  let files = null;
  const leadFailures = [];
  for (const candidate of orderedLeads) {
    try {
      const raw = await askProvider(candidate, promptForBuild(prompt, projectName), "You are a senior software engineer. Return only strict JSON source files. Never return a plan instead of code.");
      files = normalizeFiles(parseJsonObject(raw));
      lead = candidate;
      break;
    } catch (error) {
      leadFailures.push(candidate.id + ": " + String(error.message || "Invalid code response").slice(0, 180));
    }
  }
  if (!lead || !files) throw new Error("All configured providers failed to generate a valid source project. " + leadFailures.join(" | "));
  const reviewers = providers.filter((item) => item.id !== lead.id);
  const reviewResults = [];
  for (let offset = 0; offset < reviewers.length; offset += 4) {
    const batch = reviewers.slice(offset, offset + 4);
    const results = await Promise.all(batch.map(async (provider) => {
      try {
        const excerpt = files.map((file) => "FILE: " + file.path + "\\n" + file.content.slice(0, 10000)).join("\n\n");
        const review = await askProvider(provider, "Review this generated application for critical bugs, missing required functionality, broken imports, security issues, and run failures. Return ONLY JSON: {\\"issues\\":[{\\"file\\":\\"path\\",\\"problem\\":\\"specific issue\\",\\"fix\\":\\"concrete correction\\"}]}. If no critical issues, return {\\"issues\\":[]} .\\n\\n" + excerpt, "You are an independent code reviewer. Be strict and report only actionable defects.");
        const parsed = parseJsonObject(review);
        return { provider: provider.id, issues: Array.isArray(parsed.issues) ? parsed.issues.slice(0, 12) : [] };
      } catch (error) {
        return { provider: provider.id, issues: [], error: String(error.message || "Review unavailable").slice(0, 180) };
      }
    }));
    reviewResults.push(...results);
  }
  const issues = reviewResults.flatMap((item) => item.issues.map((issue) => ({ ...issue, reviewer: item.provider }))).slice(0, 30);
  if (issues.length) {
    const reviewBrief = issues.map((issue) => "[" + issue.reviewer + "] " + issue.file + ": " + issue.problem + " | Fix: " + issue.fix).join("\n");
    try {
      const fixed = await askProvider(lead, "Fix the listed issues in the generated project. Return the COMPLETE corrected file set as strict JSON {\\"files\\":[{\\"path\\":\\"...\\",\\"content\\":\\"...\\"}]}. Do not omit unchanged files.\\n\\nISSUES:\\n" + reviewBrief + "\\n\\nCURRENT FILES:\\n" + files.map((file) => "FILE: " + file.path + "\\n" + file.content).join("\n\n"), "You are the lead engineer. Return only complete corrected project files in strict JSON.");
      files = normalizeFiles(parseJsonObject(fixed));
    } catch {}
  }
  if (!files.some((file) => file.path === "README.md")) {
    files.push({ path: "README.md", content: "# " + projectName + "\\n\\nGenerated by REDRO FORGE. Review and test this project before production use.\\n" });
  }
  const zip = new JSZip();
  for (const file of files) zip.file(file.path, file.content);
  const archive = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
  return { archive, files: files.map((file) => ({ path: file.path, bytes: Buffer.byteLength(file.content) })), lead: lead.id, reviewers: reviewResults.map((item) => ({ provider: item.provider, issues: item.issues.length, error: item.error || null })), issueCount: issues.length };
}
