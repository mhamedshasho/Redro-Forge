import { rankSkills } from "./skill-loader.js";
import { searchMemory } from "./memory.js";

const greetings = /^(مرحبا|مرحباً|أهلا|اهلا|السلام عليكم|شلونك|كيفك|صباح الخير|مسا الخير|هاي|hello|hi)(?:\\s|!|،|$)/i;

export function answerLocally(message, skills) {
  const query = String(message || "").trim();
  if (!query) return { text: "اكتبلي شو ببالك، ومنشوف شو فينا نعمل.", skills: [], memories: [] };

  if (greetings.test(query)) {
    return { text: "أهلين وسهلين! شو حابب نشتغل عليه اليوم؟ فيني فتّش بملفات المهارات والمعرفة اللي ضايفها.", skills: [], memories: [] };
  }

  const matchedSkills = rankSkills(query, skills);
  const memories = searchMemory(query);
  const normalized = query.toLocaleLowerCase("ar");

  if (/(شو بتعرف|ماذا تعرف|مهاراتك|شو فيك تعمل|ماذا تستطيع|help|capabilities)/i.test(normalized)) {
    const names = skills.filter((skill) => skill.content).map((skill) => skill.title);
    return { text: "أنا Forge المحلي. بقرأ ملفات Markdown وبسترجع المعلومات منها، وبحفظ الملاحظات اللي بتختار تضيفها. المهارات المتاحة حالياً: " + (names.join("، ") || "ما في مهارات محمّلة") + ". هاد نظام استرجاع وقواعد محلية، مو نموذج ذكاء اصطناعي مولّد.", skills: matchedSkills, memories };
  }

  if (matchedSkills.length) {
    const best = matchedSkills[0].skill;
    const excerpt = best.content
      .split(/\n+/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && !line.startsWith("---"))
      .slice(0, 5)
      .join("\n");
    return {
      text: "تمام، لقيت مهارة قريبة من طلبك: " + best.title + ".\n\n" + (excerpt || best.description) + "\n\nهاد المحتوى مسترجع من ملف Markdown، مو جواب مولّد. إذا بدك نتيجة أدق، ضيف ملف مهارة متخصص.",
      skills: matchedSkills,
      memories
    };
  }

  if (memories.length) {
    return { text: "لقيت ملاحظات محفوظة ممكن تكون مرتبطة بسؤالك:\n" + memories.map((item) => "• " + item.text).join("\n") + "\n\nإذا قصدك شي تاني، وضّحلي أكتر.", skills: [], memories };
  }

  return {
    text: "فهمت عليك، بس ما لقيت معلومة كافية بملفات المهارات أو الذاكرة المحلية حتى جاوبك بثقة. فيك تستورد ملف SKILL.md عن هالموضوع. أنا حالياً ما بولّد معرفة جديدة ولا بتدرّب؛ ببحث بالمحتوى اللي بتضيفه وبطبّق قواعد بسيطة.",
    skills: [],
    memories: []
  };
}
