import { loadBuiltinSkills, parseImportedSkill } from "./skill-loader.js";
import { answerLocally } from "./brain.js";
import { readMemory, saveMemory, deleteMemory } from "./memory.js";

const $ = (id) => document.getElementById(id);
const SKILLS_KEY = "redro-forge-brain-imported-skills-v1";
let skills = [];

function forgeApi() {
  try {
    const value = new URLSearchParams(window.location.search).get("api");
    return value ? value.replace(/\/$/, "") : "";
  } catch { return ""; }
}

function readImported() {
  try {
    const data = JSON.parse(localStorage.getItem(SKILLS_KEY) || "[]");
    return Array.isArray(data) ? data.filter((item) => item && typeof item.content === "string") .slice(0, 20) : [];
  } catch { return []; }
}

function persistImported() {
  localStorage.setItem(SKILLS_KEY, JSON.stringify(skills.filter((skill) => skill.imported).slice(0, 20)));
}

function renderSkills() {
  const list = $("brainSkills");
  list.replaceChildren();
  skills.forEach((skill) => {
    const card = document.createElement("article");
    card.className = "brain-skill-card";
    const title = document.createElement("strong");
    title.textContent = skill.title;
    const description = document.createElement("p");
    description.textContent = skill.description;
    const meta = document.createElement("small");
    meta.textContent = skill.imported ? "ملف مستورد · محفوظ على هذا الجهاز" : "مهارة مرفقة بالمشروع";
    card.append(title, description, meta);
    if (skill.imported) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "secondary-btn";
      remove.textContent = "حذف";
      remove.addEventListener("click", () => {
        skills = skills.filter((item) => item.id !== skill.id);
        persistImported();
        renderSkills();
      });
      card.append(remove);
    }
    list.append(card);
  });
  $("brainSkillCount").textContent = String(skills.length);
}

function renderMemory() {
  const list = $("brainMemoryList");
  list.replaceChildren();
  const items = readMemory();
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "brain-muted";
    empty.textContent = "ما حفظت أي ملاحظات لسا.";
    list.append(empty);
    return;
  }
  items.slice().reverse().forEach((item) => {
    const row = document.createElement("div");
    row.className = "brain-memory-item";
    const content = document.createElement("span");
    content.textContent = item.text;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", "حذف المعلومة");
    remove.addEventListener("click", () => {
      deleteMemory(item.id);
      renderMemory();
    });
    row.append(content, remove);
    list.append(row);
  });
}

function renderLessons(lessons) {
  const list = $("brainLessonList");
  list.replaceChildren();
  if (!lessons.length) {
    const empty = document.createElement("p");
    empty.className = "brain-muted";
    empty.textContent = "لا توجد دروس معلّقة حالياً.";
    list.append(empty);
    return;
  }
  lessons.forEach((lesson) => {
    const card = document.createElement("article");
    card.className = "brain-skill-card";
    const title = document.createElement("strong");
    title.textContent = lesson.title;
    const body = document.createElement("p");
    body.textContent = lesson.lesson;
    const actions = document.createElement("div");
    actions.className = "brain-memory-form";
    for (const status of ["approved", "rejected"]) {
      const button = document.createElement("button");
      button.className = status === "approved" ? "primary-btn" : "secondary-btn";
      button.type = "button";
      button.textContent = status === "approved" ? "اعتماد" : "رفض";
      button.addEventListener("click", () => reviewLesson(lesson.id, status).catch(() => {}));
      actions.append(button);
    }
    card.append(title, body, actions);
    list.append(card);
  });
}

async function loadLessons() {
  const api = forgeApi();
  if (!api) return;
  try {
    const response = await fetch(api + "/api/brain/lessons", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || "تعذر تحميل الدروس");
    renderLessons(Array.isArray(data.lessons) ? data.lessons : []);
  } catch {
    $("brainLessonList").innerHTML = '<p class="brain-muted">تعذر الاتصال بذاكرة Forge المحلية.</p>';
  }
}

async function reviewLesson(id, status) {
  const api = forgeApi();
  if (!api) return;
  const response = await fetch(api + "/api/brain/lessons/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status }) });
  if (!response.ok) throw new Error("تعذر تحديث الدرس");
  await loadLessons();
}

function addMessage(role, text, matches = []) {
  const row = document.createElement("article");
  row.className = "brain-message " + role;
  const label = document.createElement("strong");
  label.textContent = role === "user" ? "أنت" : "Forge";
  const body = document.createElement("p");
  body.textContent = text;
  row.append(label, body);
  if (role === "assistant") {
    const listen = document.createElement("button");
    listen.type = "button";
    listen.className = "secondary-btn";
    listen.textContent = "استمع";
    listen.addEventListener("click", () => speak(text));
    row.append(listen);
  }
  if (matches.length) {
    const refs = document.createElement("small");
    refs.textContent = "المصادر: " + matches.map((item) => item.skill.title).join("، ");
    row.append(refs);
  }
  $("brainConversation").append(row);
  $("brainConversation").scrollTop = $("brainConversation").scrollHeight;
}

function speak(text) {
  if (!("speechSynthesis" in window)) {
    $("brainVoiceStatus").textContent = "القراءة الصوتية غير مدعومة بهذا المتصفح.";
    return;
  }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices();
  const voice = ["ar-SY", "ar-LB", "ar-JO", "ar"].map((lang) => voices.find((item) => item.lang.toLowerCase().startsWith(lang.toLowerCase()))).find(Boolean);
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang || "ar-SY";
  utterance.rate = 0.94;
  utterance.onstart = () => { $("brainVoiceStatus").textContent = "عم يحكي هلأ."; };
  utterance.onend = () => { $("brainVoiceStatus").textContent = "خلصت القراءة."; };
  utterance.onerror = () => { $("brainVoiceStatus").textContent = "تعذّرت القراءة الصوتية."; };
  speechSynthesis.speak(utterance);
}

async function submitMessage() {
  const input = $("brainPrompt");
  const message = input.value.trim();
  if (!message) return;
  input.value = "";
  addMessage("user", message);
  const result = answerLocally(message, skills);
  addMessage("assistant", result.text, result.skills);
}

async function importFiles(files) {
  for (const file of Array.from(files || [])) {
    if (!/\.md$/i.test(file.name) || file.size > 40000) continue;
    const markdown = await file.text();
    const skill = parseImportedSkill(file, markdown);
    skills = skills.filter((item) => item.id !== skill.id);
    skills.push(skill);
    const api = forgeApi();
    if (api) fetch(api + "/api/brain/skills", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: skill.title, instructions: skill.content }) }).catch(() => {});
  }
  if (skills.filter((skill) => skill.imported).length > 20) {
    skills = [...skills.filter((skill) => !skill.imported), ...skills.filter((skill) => skill.imported).slice(-20)];
  }
  try {
    persistImported();
    $("brainImportStatus").textContent = "تم تحميل المهارات وحفظها محلياً. الحد الأقصى 20 ملفاً، و40 كيلوبايت لكل ملف.";
  } catch {
    skills = [...skills.filter((skill) => !skill.imported), ...readImported()];
    $("brainImportStatus").textContent = "مساحة التخزين ممتلئة؛ احذف بعض المهارات المستوردة ثم حاول مجدداً.";
  }
  renderSkills();
}

async function initialize() {
  const builtins = await loadBuiltinSkills();
  skills = [...builtins.filter((item) => item.content), ...readImported()];
  renderSkills();
  renderMemory();
  $("brainSend").addEventListener("click", submitMessage);
  $("brainPrompt").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submitMessage();
    }
  });
  $("brainImport").addEventListener("change", (event) => importFiles(event.target.files).catch(() => {
    $("brainImportStatus").textContent = "تعذّر قراءة الملف.";
  }));
  $("brainSaveMemory").addEventListener("click", () => {
    try {
      const value = $("brainMemoryInput").value;
      saveMemory(value);
      const api = forgeApi();
      if (api && value.trim()) fetch(api + "/api/brain/memory", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "user-preference", content: value, source: "brain-ui" }) }).catch(() => {});
      $("brainMemoryInput").value = "";
      renderMemory();
      $("brainMemoryStatus").textContent = "انحفظت المعلومة على هالجهاز.";
    } catch (error) {
      $("brainMemoryStatus").textContent = error.message;
    }
  });
  $("brainClearChat").addEventListener("click", () => $("brainConversation").replaceChildren());
  $("brainRefreshLessons").addEventListener("click", () => loadLessons());
  $("brainVoiceInput").addEventListener("click", () => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      $("brainVoiceStatus").textContent = "الإملاء الصوتي غير مدعوم بهذا المتصفح.";
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "ar-SY";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      $("brainPrompt").value = event.results[0][0].transcript;
      $("brainVoiceStatus").textContent = "تم تحويل الصوت إلى نص.";
    };
    recognition.onerror = () => { $("brainVoiceStatus").textContent = "تعذّر استخدام الميكروفون."; };
    recognition.start();
    $("brainVoiceStatus").textContent = "عم اسمعك...";
  });
  await loadLessons();
}

initialize().catch(() => {
  $("brainImportStatus").textContent = "تعذّر تحميل ملفات المهارات. تحقق من اتصال GitHub Pages.";
});
