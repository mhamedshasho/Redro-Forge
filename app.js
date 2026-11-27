const STORAGE_KEY = "redro-forge-projects-v1";
const $ = (id) => document.getElementById(id);
let projects = loadProjects();
let activeProjectId = null;
let toastTimer;

function createId() {
  return globalThis.crypto?.randomUUID?.() || "project-" + Date.now() + "-" + Math.random().toString(36).slice(2);
}

function loadProjects() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item) => item && typeof item.id === "string" && typeof item.name === "string").map((item) => ({
      id: item.id,
      name: item.name.trim().slice(0, 60),
      createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
      requirements: typeof item.requirements === "string" ? item.requirements.slice(0, 100000) : ""
    }));
  } catch {
    return [];
  }
}

function notify(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2800);
}

function saveProjects() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    return true;
  } catch {
    notify("تعذّر الحفظ. مساحة التخزين قد تكون ممتلئة.");
    return false;
  }
}

function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportAllProjects() {
  downloadJson("redro-forge-backup.json", {
    format: "redro-forge-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    projects
  });
  notify("تم تجهيز النسخة الاحتياطية");
}

function exportCurrentProject() {
  const project = projects.find((item) => item.id === activeProjectId);
  if (!project) return;
  const safeName = project.name.replace(/[^a-z0-9-_]/gi, "-").slice(0, 40) || "project";
  downloadJson("redro-forge-" + safeName + ".json", {
    format: "redro-forge-project",
    version: 1,
    project
  });
  notify("تم تصدير المشروع");
}

async function importProjects(file) {
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) {
    notify("حجم ملف النسخة الاحتياطية أكبر من 2 ميغابايت");
    $("importFile").value = "";
    return;
  }
  try {
    const parsed = JSON.parse(await file.text());
    const incoming = parsed.format === "redro-forge-project" ? [parsed.project] :
      parsed.format === "redro-forge-backup" && Array.isArray(parsed.projects) ? parsed.projects : null;
    if (!incoming || incoming.length > 1000) throw new Error("invalid");
    const valid = incoming.filter((item) => item && typeof item.name === "string" && item.name.trim()).map((item) => ({
      id: typeof item.id === "string" ? item.id : createId(),
      name: item.name.trim().slice(0, 60),
      createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
      requirements: typeof item.requirements === "string" ? item.requirements.slice(0, 100000) : ""
    }));
    if (!valid.length) throw new Error("empty");
    const known = new Set(projects.map((item) => item.id));
    valid.forEach((item) => {
      if (known.has(item.id)) item.id = createId();
      known.add(item.id);
      projects.push(item);
    });
    if (!saveProjects()) return;
    renderProjects();
    notify("تم استيراد " + valid.length + " مشروع");
  } catch {
    notify("ملف النسخة الاحتياطية غير صالح أو تالف");
  } finally {
    $("importFile").value = "";
  }
}

function showView(name) {
  document.querySelectorAll(".view").forEach((view) => view.classList.remove("active"));
  const target = name === "projects" ? "projectsView" : name === "project" ? "projectView" : "workspaceView";
  $(target).classList.add("active");
  $("crumb").textContent = name === "projects" ? "مشاريعي" : name === "project" ? "تفاصيل المشروع" : "مساحة العمل";
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.view === (name === "project" ? "projects" : name)));
  closeSidebar();
  if (name === "projects") renderProjects();
}

function renderProjects() {
  $("projectCount").textContent = String(projects.length);
  const recent = $("projectList");
  recent.innerHTML = "";
  if (!projects.length) {
    recent.innerHTML = '<div class="empty-side">لا توجد مشاريع بعد</div>';
  } else {
    projects.slice(0, 5).forEach((project) => {
      const button = document.createElement("button");
      button.className = "recent-project";
      button.textContent = project.name;
      button.addEventListener("click", () => openProject(project.id));
      recent.append(button);
    });
  }

  const grid = $("projectsGrid");
  grid.innerHTML = "";
  if (!projects.length) {
    const empty = document.createElement("div");
    empty.className = "projects-empty";
    empty.innerHTML = '<span>▦</span><strong>مساحة العمل فارغة</strong><p>أنشئ أول مشروع وابدأ بتنظيم فكرتك.</p><button class="primary-btn" id="emptyCreate">إنشاء مشروع</button>';
    grid.append(empty);
    $("emptyCreate").addEventListener("click", openProjectDialog);
    return;
  }
  projects.forEach((project) => {
    const card = document.createElement("article");
    card.className = "project-card";
    const symbol = document.createElement("div");
    symbol.className = "project-symbol";
    symbol.textContent = "⌘";
    const title = document.createElement("strong");
    title.textContent = project.name;
    const date = document.createElement("small");
    date.textContent = "أُنشئ في " + new Date(project.createdAt).toLocaleDateString("ar");
    card.append(symbol, title, date);
    card.addEventListener("click", () => openProject(project.id));
    grid.append(card);
  });
}

function openProjectDialog() {
  $("projectName").value = "";
  $("projectDialog").showModal();
  $("projectName").focus();
}

function createProject(event) {
  event.preventDefault();
  const name = $("projectName").value.trim();
  if (!name) return;
  const project = { id: createId(), name, createdAt: new Date().toISOString(), requirements: "" };
  projects.unshift(project);
  if (!saveProjects()) {
    projects.shift();
    return;
  }
  $("projectDialog").close();
  renderProjects();
  openProject(project.id);
  notify("تم إنشاء المشروع على هذا المتصفح");
}

function openProject(id) {
  const project = projects.find((item) => item.id === id);
  if (!project) return;
  activeProjectId = id;
  $("detailTitle").textContent = project.name;
  $("detailDate").textContent = "تاريخ الإنشاء: " + new Date(project.createdAt).toLocaleString("ar");
  $("projectRequirements").value = project.requirements || "";
  $("requirementsStatus").textContent = "آخر محتوى محفوظ محلياً";
  showView("project");
}

function saveRequirements() {
  const project = projects.find((item) => item.id === activeProjectId);
  if (!project) return;
  const previous = project.requirements || "";
  project.requirements = $("projectRequirements").value.slice(0, 100000);
  if (saveProjects()) {
    $("requirementsStatus").textContent = "تم الحفظ · " + new Date().toLocaleTimeString("ar");
    notify("تم حفظ متطلبات المشروع");
  } else {
    project.requirements = previous;
  }
}

function deleteProject() {
  const project = projects.find((item) => item.id === activeProjectId);
  if (!project || !confirm("هل تريد حذف مشروع " + project.name + " من هذا المتصفح؟ لا يمكن التراجع عن هذا الإجراء.")) return;
  const previous = projects;
  projects = projects.filter((item) => item.id !== activeProjectId);
  if (!saveProjects()) {
    projects = previous;
    return;
  }
  activeProjectId = null;
  renderProjects();
  showView("projects");
  notify("تم حذف المشروع محلياً");
}

function closeSidebar() {
  $("sidebar").classList.remove("open");
  $("scrim").classList.remove("show");
}

function openSidebar() {
  $("sidebar").classList.add("open");
  $("scrim").classList.add("show");
}

const LOCAL_AI_URL = "http://127.0.0.1:8787";
let localAiToken = sessionStorage.getItem("redro-forge-local-token") || "";
let sendingPrompt = false;

function setAiStatus(online, label) {
  const pill = $("aiStatusPill");
  pill.innerHTML = "";
  const dot = document.createElement("i");
  pill.append(dot, document.createTextNode(" " + label));
  pill.classList.toggle("online", online);
}

function addChatMessage(role, text, providers) {
  const output = $("chatOutput");
  const article = document.createElement("article");
  article.className = "chat-message " + role;
  const heading = document.createElement("div");
  heading.className = "chat-message-heading";
  heading.textContent = role === "user" ? "أنت" : "REDRO PERSONAL AI";
  const body = document.createElement("div");
  body.className = "chat-message-body";
  body.textContent = text;
  article.append(heading, body);
  if (Array.isArray(providers) && providers.length) {
    const meta = document.createElement("div");
    meta.className = "provider-results";
    providers.forEach((provider) => {
      const tag = document.createElement("span");
      tag.className = provider.ok ? "provider-ok" : "provider-failed";
      tag.textContent = provider.label + (provider.ok ? " · OK" : " · " + (provider.error || "Unavailable"));
      meta.append(tag);
    });
    article.append(meta);
  }
  output.append(article);
  article.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function checkLocalAi() {
  try {
    const response = await fetch(LOCAL_AI_URL + "/api/health", { cache: "no-store" });
    if (!response.ok) throw new Error("offline");
    const data = await response.json();
    const names = (data.providers || []).map((provider) => provider.label).join(", ");
    setAiStatus(true, "LOCAL AI READY");
    $("providerStatus").textContent = names ? "المزوّدات المفعّلة: " + names : "الخادم يعمل، لكن لم تتم إضافة أي مزوّد بعد.";
    return data;
  } catch {
    setAiStatus(false, "AI OFFLINE");
    $("providerStatus").textContent = "الخادم المحلي غير متصل. شغّل REDRO FORGE Local AI على جهازك.";
    return null;
  }
}

async function submitPrompt() {
  const value = $("promptInput").value.trim();
  if (!value || sendingPrompt) return;
  if (!localAiToken) {
    $("aiSettingsDialog").showModal();
    notify("أدخل رمز الاتصال المحلي أولاً");
    return;
  }
  sendingPrompt = true;
  $("sendPrompt").disabled = true;
  $("sendPrompt").textContent = "…";
  $("promptInput").value = "";
  addChatMessage("user", value);
  const pending = document.createElement("article");
  pending.className = "chat-message assistant pending";
  pending.textContent = "يعمل المساعد على مقارنة إجابات المزوّدات...";
  $("chatOutput").append(pending);
  try {
    const response = await fetch(LOCAL_AI_URL + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + localAiToken },
      body: JSON.stringify({ prompt: value })
    });
    const data = await response.json().catch(() => ({}));
    pending.remove();
    if (!response.ok) throw new Error(data.error || "تعذّر تنفيذ الطلب");
    if (data.status !== "ok" || !data.answer) throw new Error("لم ينجح أي مزوّد في معالجة الطلب");
    addChatMessage("assistant", data.answer, data.providers);
    if (data.used > 1) notify("تم دمج " + data.used + " إجابات مستقلة");
  } catch (error) {
    pending.remove();
    addChatMessage("assistant", "تعذّر الاتصال بالمساعد: " + error.message + "\nتحقق من تشغيل الخادم المحلي ورمز الوصول وإعدادات المزوّدات.");
    if (String(error.message).includes("401")) {
      localAiToken = "";
      sessionStorage.removeItem("redro-forge-local-token");
      $("aiSettingsDialog").showModal();
    }
  } finally {
    sendingPrompt = false;
    $("sendPrompt").disabled = false;
    $("sendPrompt").textContent = "↑";
  }
}

async function testLocalAi() {
  localAiToken = $("localAiToken").value.trim();
  if (!localAiToken) {
    notify("أدخل رمز الوصول المحلي");
    return;
  }
  try {
    const response = await fetch(LOCAL_AI_URL + "/api/health", {
      headers: { Authorization: "Bearer " + localAiToken },
      cache: "no-store"
    });
    if (!response.ok) throw new Error("تعذّر الوصول إلى الخادم");
    const data = await response.json();
    if (!data.authorized) throw new Error("رمز الوصول غير صحيح");
    sessionStorage.setItem("redro-forge-local-token", localAiToken);
    $("providerStatus").textContent = data.providers?.length
      ? "متصل. المزوّدات: " + data.providers.map((provider) => provider.label).join(", ")
      : "الخادم متصل، لكن لا توجد مزوّدات مفعّلة.";
    setAiStatus(true, "LOCAL AI READY");
    $("aiSettingsDialog").close();
    notify("تم الاتصال بالمساعد المحلي");
  } catch (error) {
    localAiToken = "";
    sessionStorage.removeItem("redro-forge-local-token");
    $("providerStatus").textContent = error.message;
    setAiStatus(false, "AI OFFLINE");
  }
}

$("newProject").addEventListener("click", openProjectDialog);
$("newProjectAlt").addEventListener("click", openProjectDialog);
$("projectForm").addEventListener("submit", createProject);
$("deleteProject").addEventListener("click", deleteProject);
$("saveRequirements").addEventListener("click", saveRequirements);
$("exportProject").addEventListener("click", exportCurrentProject);
$("exportAll").addEventListener("click", exportAllProjects);
$("importAll").addEventListener("click", () => $("importFile").click());
$("importFile").addEventListener("change", (event) => importProjects(event.target.files[0]));
$("backProjects").addEventListener("click", () => showView("projects"));
$("openSidebar").addEventListener("click", openSidebar);
$("closeSidebar").addEventListener("click", closeSidebar);
$("scrim").addEventListener("click", closeSidebar);
$("sendPrompt").addEventListener("click", submitPrompt);
$("promptInput").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    submitPrompt();
  }
});
$("languageToggle").addEventListener("click", () => notify("واجهة اللغة الإنجليزية قيد الإعداد"));
$("localAiSettings").addEventListener("click", async () => {
  $("localAiToken").value = localAiToken;
  $("aiSettingsDialog").showModal();
  await checkLocalAi();
});
$("testLocalAi").addEventListener("click", (event) => {
  event.preventDefault();
  testLocalAi();
});
checkLocalAi();
document.querySelectorAll(".nav-item").forEach((item) => item.addEventListener("click", () => showView(item.dataset.view)));
document.querySelectorAll("[data-prompt]").forEach((button) => button.addEventListener("click", () => {
  $("promptInput").value = button.dataset.prompt;
  $("promptInput").focus();
}));
renderProjects();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
