const TASK_PATTERNS = [
  { key: "code", pattern: /\b(code|coding|program|programming|debug|bug|refactor|typescript|javascript|python|java|c#|\.net|api|sql|html|css|react|node)\b|برمج|كود|شفرة|تصحيح|خطأ برمج|تطوير تطبيق|موقع|واجهة|قاعدة بيانات/i },
  { key: "reasoning", pattern: /\b(architecture|architect|design system|plan|analy[sz]e|reason|complex|research|strategy|algorithm|security|threat model)\b|معمارية|حلل|تحليل|استراتيجية|خطة تقنية|خوارزم|أمن|صلاحيات|تصميم نظام/i },
  { key: "document", pattern: /\b(pdf|word|excel|document|spreadsheet|presentation|ocr|extract|summari[sz]e|translate)\b|ملف|مستند|وورد|إكسل|استخراج|تلخيص|ترجمة|تحويل pdf/i },
  { key: "fast", pattern: /\b(quick|simple|short|small change|format|rename|explain briefly)\b|بسرعة|بسيط|مختصر|تعديل صغير|تنسيق|إعادة تسمية/i }
];

function unique(values) {
  return [...new Set(values.map((value) => String(value || "").trim()).filter(Boolean))];
}

export function classifyTask(prompt) {
  const value = String(prompt || "");
  for (const item of TASK_PATTERNS) if (item.pattern.test(value)) return item.key;
  return "default";
}

export function modelCandidates(prompt, env = process.env) {
  const task = classifyTask(prompt);
  const preferred = env["FORGE_MODEL_" + task.toUpperCase()] || env.FORGE_DEFAULT_MODEL || "";
  const fallbacks = String(env.FORGE_MODEL_FALLBACKS || "").split(",").map((item) => item.trim());
  const defaultModel = env.FORGE_DEFAULT_MODEL || "";
  return { task, models: unique([preferred, ...fallbacks, defaultModel]) };
}

export function isRetryableModelError(error) {
  const status = Number(error?.status || error?.response?.status || 0);
  return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500 ||
    error?.name === "AbortError" || ["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EAI_AGAIN"].includes(error?.code);
}
