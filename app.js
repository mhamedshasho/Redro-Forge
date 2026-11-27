const STORAGE_KEY = "redro-forge-projects-v1";
const $ = (id) => document.getElementById(id);
let projects = loadProjects();
let activeProjectId = null;
let toastTimer;

function loadProjects() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function saveProjects() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
}

function notify(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2600);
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
  const project = { id: crypto.randomUUID(), name, createdAt: new Date().toISOString(), requirements: "" };
  projects.unshift(project);
  saveProjects();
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
  showView("project");
}

function saveRequirements() {
  const project = projects.find((item) => item.id === activeProjectId);
  if (!project) return;
  project.requirements = $("projectRequirements").value.slice(0, 100000);
  if (saveProjects()) {
    $("requirementsStatus").textContent = "تم الحفظ · " + new Date().toLocaleTimeString("ar");
    notify("تم حفظ متطلبات المشروع");
  }
}

function deleteProject() {
  const project = projects.find((item) => item.id === activeProjectId);
  if (!project || !confirm("هل تريد حذف مشروع " + project.name + " من هذا المتصفح؟ لا يمكن التراجع عن هذا الإجراء.")) return;
  projects = projects.filter((item) => item.id !== activeProjectId);
  saveProjects();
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

function submitPrompt() {
  const value = $("promptInput").value.trim();
  if (!value) return;
  notify("واجهة الذكاء الاصطناعي جاهزة شكلياً — يلزم إعداد اتصال آمن بالمزوّد لتفعيل التوليد");
  $("promptInput").value = "";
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
$("emptyCreate")?.addEventListener("click", openProjectDialog);
document.querySelectorAll(".nav-item").forEach((item) => item.addEventListener("click", () => showView(item.dataset.view)));
document.querySelectorAll("[data-prompt]").forEach((button) => button.addEventListener("click", () => {
  $("promptInput").value = button.dataset.prompt;
  $("promptInput").focus();
}));
renderProjects();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
