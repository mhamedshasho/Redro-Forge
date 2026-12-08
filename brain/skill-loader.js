const BUILTIN_SKILLS = [
  "../skills/personality/SKILL.md",
  "../skills/syrian-dialect/SKILL.md",
  "../skills/conversation/SKILL.md",
  "../skills/file-tools/SKILL.md",
  "../skills/learning/SKILL.md"
];

function parseSkill(markdown, source, imported = false) {
  const text = String(markdown || "").replace(/^\uFEFF/, "");
  const title = text.match(/^#\s+(.+)$/m)?.[1]?.trim() || source.split("/").pop().replace(/\.md$/i, "");
  const description = text.match(/^description:\s*(.+)$/mi)?.[1]?.trim()
    || text.match(/^>\s*(.+)$/m)?.[1]?.trim()
    || "مهارة Markdown";
  return {
    id: source,
    title,
    description,
    content: text.slice(0, 40000),
    imported,
    source
  };
}

export async function loadBuiltinSkills() {
  const results = await Promise.all(BUILTIN_SKILLS.map(async (path) => {
    try {
      const response = await fetch(new URL(path, import.meta.url), { cache: "no-cache" });
      if (!response.ok) throw new Error("HTTP " + response.status);
      return parseSkill(await response.text(), path);
    } catch (error) {
      return { id: path, title: path.split("/").pop(), description: "تعذر تحميل المهارة", content: "", imported: false, source: path, error: String(error.message || error) };
    }
  }));
  return results;
}

export function parseImportedSkill(file, markdown) {
  return parseSkill(markdown, "import:" + file.name + ":" + file.size + ":" + (file.lastModified || 0), true);
}

function tokens(value) {
  return String(value || "")
    .toLocaleLowerCase("ar")
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670ـ]/g, "")
    .match(/[\p{L}\p{N}]{2,}/gu) || [];
}

export function rankSkills(query, skills) {
  const queryTokens = new Set(tokens(query));
  if (!queryTokens.size) return [];
  return skills.map((skill) => {
    const haystack = new Set(tokens(skill.title + " " + skill.description + " " + skill.content));
    let score = 0;
    queryTokens.forEach((token) => { if (haystack.has(token)) score += 1; });
    return { skill, score };
  }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
}
