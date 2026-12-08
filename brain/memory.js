const MEMORY_KEY = "redro-forge-brain-memory-v1";
const MAX_ITEMS = 200;

export function readMemory() {
  try {
    const value = JSON.parse(localStorage.getItem(MEMORY_KEY) || "[]");
    return Array.isArray(value) ? value.filter((item) => item && typeof item.text === "string").slice(-MAX_ITEMS) : [];
  } catch {
    return [];
  }
}

export function saveMemory(text, category = "معلومة") {
  const clean = String(text || "").trim().slice(0, 2000);
  if (!clean) throw new Error("اكتب معلومة أولاً");
  const items = readMemory();
  items.push({ id: crypto.randomUUID?.() || String(Date.now()), text: clean, category: String(category).slice(0, 40), createdAt: new Date().toISOString() });
  localStorage.setItem(MEMORY_KEY, JSON.stringify(items.slice(-MAX_ITEMS)));
  return items.slice(-MAX_ITEMS);
}

export function deleteMemory(id) {
  const items = readMemory().filter((item) => item.id !== id);
  localStorage.setItem(MEMORY_KEY, JSON.stringify(items));
  return items;
}

export function searchMemory(query, limit = 4) {
  const terms = new Set(String(query || "").toLocaleLowerCase("ar").match(/[\p{L}\p{N}]{2,}/gu) || []);
  if (!terms.size) return [];
  return readMemory().map((item) => {
    const text = item.text.toLocaleLowerCase("ar");
    let score = 0;
    terms.forEach((term) => { if (text.includes(term)) score += 1; });
    return { ...item, score };
  }).filter((item) => item.score).sort((a, b) => b.score - a.score).slice(0, limit);
}
