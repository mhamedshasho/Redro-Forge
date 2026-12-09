const STORAGE_KEY = "redro-forge-projects-v1";
const CHAT_TRANSCRIPT_KEY = "redro-forge-chat-transcript-v1";
const CHAT_TRANSCRIPT_LIMIT = 80;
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

function loadChatTranscript() {
  try {
    const value = JSON.parse(localStorage.getItem(CHAT_TRANSCRIPT_KEY) || "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item) => item && (item.role === "user" || item.role === "assistant") && typeof item.text === "string")
      .slice(-CHAT_TRANSCRIPT_LIMIT)
      .map((item) => ({ role: item.role, text: item.text.slice(0, 12000), createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString() }));
  } catch {
    return [];
  }
}

let chatTranscript = loadChatTranscript();

function saveChatTranscript() {
  try {
    chatTranscript = chatTranscript.slice(-CHAT_TRANSCRIPT_LIMIT);
    localStorage.setItem(CHAT_TRANSCRIPT_KEY, JSON.stringify(chatTranscript));
    return true;
  } catch {
    notify("تعذّر حفظ سجل المحادثة؛ صدّر نسخة احتياطية لتجنب فقدانه.");
    return false;
  }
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
    projects,
    chatMessages: chatTranscript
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
    const previousProjects = projects.slice();
    const known = new Set(projects.map((item) => item.id));
    valid.forEach((item) => {
      if (known.has(item.id)) item.id = createId();
      known.add(item.id);
      projects.push(item);
    });
    if (!saveProjects()) {
      projects = previousProjects;
      renderProjects();
      return;
    }
    if (Array.isArray(parsed.chatMessages)) {
      const importedChats = parsed.chatMessages
        .filter((item) => item && (item.role === "user" || item.role === "assistant") && typeof item.text === "string")
        .slice(-CHAT_TRANSCRIPT_LIMIT)
        .map((item) => ({ role: item.role, text: item.text.slice(0, 12000), createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString() }));
      if (importedChats.length) {
        chatTranscript = [...chatTranscript, ...importedChats].slice(-CHAT_TRANSCRIPT_LIMIT);
        saveChatTranscript();
        $("chatOutput").innerHTML = "";
        chatTranscript.forEach((message) => addChatMessage(message.role, message.text, [], { persist: false, speak: false }));
        chatHistory = chatTranscript.slice(-10).map((message) => ({ role: message.role, content: message.text }));
      }
    }
    renderProjects();
    notify("تم استيراد " + valid.length + " مشروع وسجل المحادثة إن وُجد");
  } catch {
    notify("ملف النسخة الاحتياطية غير صالح أو تالف");
  } finally {
    $("importFile").value = "";
  }
}

function showView(name) {
  document.querySelectorAll(".view").forEach((view) => view.classList.remove("active"));
  const target = name === "projects" ? "projectsView" : name === "project" ? "projectView" : name === "converter" ? "converterView" : name === "brain" ? "brainView" : "workspaceView";
  $(target).classList.add("active");
  $("crumb").textContent = name === "projects" ? "مشاريعي" : name === "project" ? "تفاصيل المشروع" : name === "converter" ? "تحويل الملفات" : name === "brain" ? "Forge Brain" : "مساحة العمل";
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
  if (typeof requirementsSaveTimer !== "undefined" && requirementsSaveTimer) {
    clearTimeout(requirementsSaveTimer);
    requirementsSaveTimer = null;
    saveRequirements();
  }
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

function generateOfflinePrototype() {
  const project = projects.find((item) => item.id === activeProjectId);
  if (!project) return;
  const safeTitle = project.name.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const appName = JSON.stringify(project.name).replace(/</g, "\\u003c");
  const projectType = detectProjectType((project.requirements || "") + " " + project.name).type;
  const schemas = {
    "إدارة مخزون ومستودعات": { primaryLabel:"اسم الصنف", primaryPlaceholder:"مثال: ورق A4", secondaryLabel:"التصنيف أو الرمز", secondaryPlaceholder:"التصنيف / SKU", extraKey:"quantity", extraLabel:"الكمية المتوفرة", extraType:"number", statusOptions:["متوفر","كمية منخفضة","نفد"] },
    "حجوزات ومواعيد": { primaryLabel:"اسم العميل", primaryPlaceholder:"اسم العميل", secondaryLabel:"الخدمة", secondaryPlaceholder:"الخدمة المطلوبة", extraKey:"date", extraLabel:"موعد الحجز", extraType:"datetime-local", statusOptions:["بانتظار التأكيد","مؤكد","ملغي","مكتمل"] },
    "إدارة مالية ومحاسبة": { primaryLabel:"بيان الحركة", primaryPlaceholder:"مثال: دفعة فاتورة", secondaryLabel:"نوع الحركة أو ملاحظات", secondaryPlaceholder:"قبض / دفع / ملاحظات", extraKey:"amount", extraLabel:"المبلغ", extraType:"number", statusOptions:["معلق","مقبوض","مدفوع"] },
    "متجر إلكتروني": { primaryLabel:"اسم المنتج", primaryPlaceholder:"اسم المنتج", secondaryLabel:"وصف المنتج", secondaryPlaceholder:"وصف مختصر", extraKey:"price", extraLabel:"السعر", extraType:"number", statusOptions:["متاح","غير متاح","نفد"] },
    "إدارة مهام": { primaryLabel:"اسم المهمة", primaryPlaceholder:"ما المطلوب إنجازه؟", secondaryLabel:"ملاحظات", secondaryPlaceholder:"تفاصيل المهمة", extraKey:"due", extraLabel:"موعد الاستحقاق", extraType:"date", statusOptions:["جديد","قيد التنفيذ","مكتمل"] },
    "تعليم ودورات": { primaryLabel:"اسم الدرس أو النشاط", primaryPlaceholder:"عنوان الدرس", secondaryLabel:"المادة أو ملاحظات", secondaryPlaceholder:"اسم المادة", extraKey:"progress", extraLabel:"التقدم (%)", extraType:"number", statusOptions:["لم يبدأ","قيد الدراسة","مكتمل"] },
    "تواصل ومحادثات": { primaryLabel:"اسم جهة الاتصال", primaryPlaceholder:"اسم الشخص", secondaryLabel:"نص الرسالة أو الملاحظة", secondaryPlaceholder:"اكتب النص", extraKey:"date", extraLabel:"التاريخ", extraType:"date", statusOptions:["جديد","تم الرد","مؤرشف"] },
    "موقع تعريفي أو معرض أعمال": { primaryLabel:"عنوان العمل أو الخدمة", primaryPlaceholder:"عنوان المشروع", secondaryLabel:"الوصف أو رابط العمل", secondaryPlaceholder:"وصف أو رابط", extraKey:"category", extraLabel:"التصنيف", extraType:"text", statusOptions:["مسودة","منشور","مؤرشف"] },
    "تطبيق مخصص": { primaryLabel:"العنوان", primaryPlaceholder:"اكتب العنوان", secondaryLabel:"التفاصيل", secondaryPlaceholder:"تفاصيل إضافية", extraKey:"reference", extraLabel:"قيمة إضافية", extraType:"text", statusOptions:["جديد","قيد التنفيذ","مكتمل"] }
  };
  const schema = schemas[projectType] || schemas["تطبيق مخصص"];
  const schemaJson = JSON.stringify(schema).replace(/</g, "\\u003c");
  const typeJson = JSON.stringify(projectType).replace(/</g, "\\u003c");
  const documentText = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#111114">
<title>${safeTitle}</title>
<style>
:root{color-scheme:dark;--bg:#101012;--panel:#1b1b1f;--line:#34343b;--text:#f4f3f5;--muted:#aaa7b0;--red:#ed303b}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px system-ui,sans-serif;min-height:100vh}.wrap{width:min(760px,100%);margin:auto;padding:28px 16px 60px}header{padding:18px 0 24px;border-bottom:1px solid var(--line);margin-bottom:22px}header small{color:#f06b73;font-size:11px;letter-spacing:1px}h1{font-size:clamp(25px,6vw,36px);margin:10px 0 6px}header p,.muted{color:var(--muted);font-size:13px;line-height:1.8}.panel,.entry{background:var(--panel);border:1px solid var(--line);border-radius:13px;padding:16px;margin-bottom:12px}label{display:block;color:#d4d1d8;font-size:12px;margin:10px 0 7px}input,textarea,select{width:100%;border:1px solid var(--line);background:#111114;color:var(--text);border-radius:9px;padding:12px;font:inherit;outline:0}textarea{min-height:76px;resize:vertical}button{border:0;border-radius:9px;padding:11px 15px;background:var(--red);color:white;font:600 13px system-ui;cursor:pointer}.secondary{background:#29292f;border:1px solid var(--line)}.danger{background:#3a2024;color:#ff9ba1}.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.toolbar{display:flex;gap:9px;align-items:center;margin:18px 0}.toolbar input{flex:1}.entry h3{margin:0 0 7px;font-size:16px}.entry p{color:var(--muted);font-size:13px;white-space:pre-wrap;line-height:1.7}.entry-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;color:var(--muted);font-size:11px}.empty{text-align:center;padding:30px;color:var(--muted);border:1px dashed var(--line);border-radius:12px}.status{display:inline-block;padding:5px 9px;border-radius:20px;background:#302126;color:#ff9aa1;font-size:11px}@media(max-width:480px){.wrap{padding:18px 12px 40px}.panel,.entry{padding:13px}.actions button{flex:1}}
</style>
</head>
<body>
<main class="wrap">
<header><small>REDRO OFFLINE PROTOTYPE · ${projectType}</small><h1>${safeTitle}</h1><p>نموذج أولي مستقل يعمل دون إنترنت. نوع المشروع: ${projectType}. تُحفظ البيانات على هذا الجهاز فقط.</p></header>
<section class="panel"><h2>إضافة سجل جديد</h2><form id="entryForm"><div id="dynamicFields"></div><div class="actions"><button type="submit" id="submitEntry">إضافة</button><button type="button" class="secondary" id="cancelEdit" hidden>إلغاء التعديل</button><button type="button" class="secondary" id="exportData">تصدير نسخة</button><button type="button" class="secondary" id="importData">استيراد نسخة</button><input id="importFile" type="file" accept="application/json,.json" hidden></div></form></section>
<div class="toolbar"><input id="search" placeholder="بحث في السجلات..."><span class="muted" id="count">0</span></div>
<section id="entries"><div class="empty">لا توجد سجلات بعد. أضف أول سجل من النموذج أعلاه.</div></section>
</main>
<script>
const APP_NAME = ${appName};
const PROJECT_TYPE = ${typeJson};
const SCHEMA = ${schemaJson};
const STORE_KEY = "redro-prototype-v2-" + encodeURIComponent(APP_NAME);
const LEGACY_STORE_KEY = "redro-prototype-v1-" + encodeURIComponent(APP_NAME);
const $ = (id) => document.getElementById(id);
let records = [];
let editingId = null;
function field(id,label,type,placeholder){const wrap=document.createElement("div");const caption=document.createElement("label");caption.htmlFor=id;caption.textContent=label;let control;if(type==="textarea")control=document.createElement("textarea");else if(type==="select"){control=document.createElement("select");SCHEMA.statusOptions.forEach((value)=>{const option=document.createElement("option");option.value=value;option.textContent=value;control.append(option);});}else control=document.createElement("input");control.id=id;control.name=id;if(type!=="textarea"&&type!=="select")control.type=type;control.placeholder=placeholder||"";control.maxLength=3000;if(type==="number"){control.min="0";control.step="any";if(id==="entryExtra"&&SCHEMA.extraKey==="progress")control.max="100";}if(id==="entryTitle")control.required=true;if(type==="textarea")control.rows=3;wrap.append(caption,control);$("dynamicFields").append(wrap);}
field("entryTitle",SCHEMA.primaryLabel,"text",SCHEMA.primaryPlaceholder);
field("entryNotes",SCHEMA.secondaryLabel,"textarea",SCHEMA.secondaryPlaceholder);
field("entryExtra",SCHEMA.extraLabel,SCHEMA.extraType,"");
field("entryStatus","الحالة","select","");

try { const current = localStorage.getItem(STORE_KEY); const saved = JSON.parse(current || localStorage.getItem(LEGACY_STORE_KEY) || "[]"); records = Array.isArray(saved) ? saved.filter((x) => x && typeof x.id === "string" && typeof x.title === "string").map((x) => ({...x,extra:typeof x.extra==="string"?x.extra:"",status:SCHEMA.statusOptions.includes(x.status)?x.status:SCHEMA.statusOptions[0]})) : []; if(!current&&records.length)localStorage.setItem(STORE_KEY,JSON.stringify(records)); } catch {}
function persist(){ try { localStorage.setItem(STORE_KEY, JSON.stringify(records)); return true; } catch { alert("مساحة التخزين ممتلئة؛ صدّر نسخة احتياطية."); return false; } }
function element(tag, cls, value){ const node=document.createElement(tag); if(cls) node.className=cls; if(value!==undefined) node.textContent=value; return node; }
function render(){const root=$("entries");root.replaceChildren();const query=$("search").value.trim().toLowerCase();const shown=records.filter((x)=>(x.title+" "+x.notes+" "+String(x.extra||"")).toLowerCase().includes(query));$("count").textContent=shown.length+" / "+records.length;if(!shown.length){root.append(element("div","empty",records.length?"لا توجد نتائج مطابقة.":"لا توجد سجلات بعد."));return;}shown.forEach((record)=>{const card=element("article","entry");card.append(element("h3","",record.title));if(record.notes)card.append(element("p","",record.notes));if(record.extra!==undefined&&record.extra!=="")card.append(element("p","muted",SCHEMA.extraLabel+": "+record.extra));const foot=element("div","entry-foot");foot.append(element("span","status",record.status||"جديد"),element("span","",new Date(record.createdAt).toLocaleDateString("ar")));const actions=element("div","actions");const edit=element("button","secondary","تعديل");edit.type="button";edit.addEventListener("click",()=>{editingId=record.id;$("entryTitle").value=record.title;$("entryNotes").value=record.notes||"";$("entryExtra").value=record.extra||"";$("entryStatus").value=SCHEMA.statusOptions.includes(record.status)?record.status:SCHEMA.statusOptions[0];$("submitEntry").textContent="حفظ التعديلات";$("cancelEdit").hidden=false;$("entryTitle").focus();window.scrollTo({top:0,behavior:"smooth"});});const toggle=element("button","secondary","تغيير الحالة");toggle.type="button";toggle.addEventListener("click",()=>{const item=records.find((x)=>x.id===record.id);if(!item)return;const current=SCHEMA.statusOptions.indexOf(item.status);item.status=SCHEMA.statusOptions[(current+1+SCHEMA.statusOptions.length)%SCHEMA.statusOptions.length];if(persist())render();});const remove=element("button","danger","حذف");remove.type="button";remove.addEventListener("click",()=>{if(!confirm("هل تريد حذف هذا السجل؟"))return;records=records.filter((x)=>x.id!==record.id);if(persist())render();});actions.append(edit,toggle,remove);card.append(foot,actions);root.append(card);});}
$("entryForm").addEventListener("submit",(event)=>{event.preventDefault();const title=$("entryTitle").value.trim();if(!title)return;const notes=$("entryNotes").value.trim();const extra=$("entryExtra").value.trim();const status=$("entryStatus").value;if(editingId){const item=records.find((x)=>x.id===editingId);if(item){item.title=title;item.notes=notes;item.extra=extra;item.status=status;}editingId=null;}else{records.unshift({id:globalThis.crypto?.randomUUID?.()||String(Date.now())+"-"+Math.random(),title,notes,extra,status,createdAt:new Date().toISOString()});}if(persist()){event.target.reset();$("submitEntry").textContent="إضافة";$("cancelEdit").hidden=true;render();}});
$("cancelEdit").addEventListener("click",()=>{editingId=null;$("entryForm").reset();$("submitEntry").textContent="إضافة";$("cancelEdit").hidden=true;});
$("search").addEventListener("input",render);
$("exportData").addEventListener("click",()=>{const blob=new Blob([JSON.stringify({format:"redro-prototype-backup",app:APP_NAME,records},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const link=document.createElement("a");link.href=url;link.download="redro-prototype-backup.json";link.click();URL.revokeObjectURL(url);});
$("importData").addEventListener("click",()=>$("importFile").click());
$("importFile").addEventListener("change",async(event)=>{const file=event.target.files?.[0];if(!file)return;try{if(file.size>2*1024*1024)throw new Error("size");const data=JSON.parse(await file.text());if(data.format!=="redro-prototype-backup"||!Array.isArray(data.records))throw new Error("format");records=data.records.filter((x)=>x&&typeof x.title==="string").slice(0,5000).map((x)=>({id:typeof x.id==="string"?x.id:String(Date.now())+Math.random(),title:x.title.slice(0,100),notes:typeof x.notes==="string"?x.notes.slice(0,3000):"",extra:typeof x.extra==="string"?x.extra.slice(0,300):"",status:SCHEMA.statusOptions.includes(x.status)?x.status:SCHEMA.statusOptions[0],createdAt:typeof x.createdAt==="string"?x.createdAt:new Date().toISOString()}));if(!persist())throw new Error("storage");render();}catch{alert("ملف النسخة الاحتياطية غير صالح أو لا يمكن استيراده.");}finally{event.target.value="";}});
render();
</script>
</body>
</html>`;
  const blob = new Blob([documentText], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = (project.name.replace(/[^a-z0-9-_]/gi, "-").slice(0, 40) || "redro-project") + "-prototype.html";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  notify("تم إنشاء النموذج الأولي وتنزيله");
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

const API_ORIGIN_STORAGE_KEY = "redro-forge-api-origin-v1";
function getQueryApiOrigin() {
  try {
    const raw = new URLSearchParams(window.location.search).get("api");
    if (!raw) return "";
    const parsed = new URL(raw);
    const localHost = ["localhost", "127.0.0.1"].includes(parsed.hostname);
    return localHost && ["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password
      ? parsed.origin
      : "";
  } catch {
    return "";
  }
}
function getApiOrigin() {
  const saved = localStorage.getItem(API_ORIGIN_STORAGE_KEY) || "";
  const meta = document.querySelector('meta[name="redro-api-origin"]')?.content || "";
  return String(getQueryApiOrigin() || saved || meta).trim().replace(/\/$/, "");
}
const apiUrl = (path) => getApiOrigin() + path;
let agentReady = false;
let sendingPrompt = false;
let chatHistory = [];

async function fetchWithTimeout(resource, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(resource, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function setAiStatus(online, label) {
  const pill = $("aiStatusPill");
  pill.innerHTML = "";
  const dot = document.createElement("i");
  pill.append(dot, document.createTextNode(" " + label));
  pill.classList.toggle("online", online);
}

function setServiceCard(state, title, message) {
  const card = $("serviceCard");
  if (!card) return;
  card.dataset.state = state;
  $("serviceTitle").textContent = title;
  $("serviceMessage").textContent = message;
}

function addChatMessage(role, text, operations = [], options = {}) {
  const output = $("chatOutput");
  const article = document.createElement("article");
  article.className = "chat-message " + role;
  const heading = document.createElement("div");
  heading.className = "chat-message-heading";
  heading.textContent = role === "user" ? "أنت" : "REDRO FORGE";
  const body = document.createElement("div");
  body.className = "chat-message-body";
  body.textContent = text;
  article.append(heading, body);
  if (role !== "user") {
    const actions = document.createElement("div");
    actions.className = "chat-message-actions";
    const listen = document.createElement("button");
    listen.type = "button";
    listen.className = "message-action";
    listen.textContent = "استمع للإجابة";
    listen.addEventListener("click", () => speakAnswer(text, true));
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "message-action";
    copy.textContent = "نسخ الرد";
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(String(text));
        notify("تم نسخ الإجابة");
      } catch {
        notify("تعذّر النسخ؛ تحقق من صلاحية الحافظة في المتصفح.");
      }
    });
    actions.append(listen, copy);
    article.append(actions);
  }
  if (Array.isArray(operations) && operations.length) {
    const trace = document.createElement("div");
    trace.className = "provider-results agent-trace";
    operations.forEach((operation) => {
      const tag = document.createElement("span");
      tag.className = operation.ok ? "provider-ok" : "provider-failed";
      tag.textContent = (operation.ok ? "✓ " : "! ") + (operation.label || operation.tool) + (operation.path ? " · " + operation.path : "");
      trace.append(tag);
    });
    article.append(trace);
  }
  output.append(article);
  if (options.persist !== false && (role === "user" || role === "assistant")) {
    chatTranscript.push({ role, text: String(text).slice(0, 12000), createdAt: new Date().toISOString() });
    saveChatTranscript();
  }
  if (role !== "user" && voiceOutputEnabled && options.speak !== false) speakAnswer(text);
  article.scrollIntoView({ behavior: "smooth", block: "nearest" });
}


function restoreApiServerSetting() {
  const input = $("apiServerUrl");
  if (input) input.value = getApiOrigin();
  const configured = Boolean(getApiOrigin());
  const state = $("apiConnectionState");
  if (state) state.textContent = configured ? "عنوان محفوظ" : "غير مضبوط";
}
function saveApiServerSetting() {
  const input = $("apiServerUrl");
  const raw = input.value.trim().replace(/\/$/, "");
  if (!raw) {
    localStorage.removeItem(API_ORIGIN_STORAGE_KEY);
    restoreApiServerSetting();
    $("apiConnectionHelp").textContent = "تم مسح عنوان الخادم. Forge سيعمل بالمخطط المحلي حتى تضبط اتصالاً جديداً.";
    agentReady = false;
    checkAgent();
    return;
  }
  let parsed;
  try { parsed = new URL(raw); } catch {
    $("apiConnectionHelp").textContent = "أدخل عنواناً صحيحاً يبدأ بـ https://.";
    return;
  }
  const localHost = ["localhost", "127.0.0.1"].includes(parsed.hostname);
  if (!["https:", ...(localHost ? ["http:"] : [])].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) {
    $("apiConnectionHelp").textContent = "استخدم HTTPS لخادم بعيد. HTTP مسموح فقط لـ localhost أو 127.0.0.1.";
    return;
  }
  localStorage.setItem(API_ORIGIN_STORAGE_KEY, parsed.origin);
  restoreApiServerSetting();
  $("apiConnectionHelp").textContent = "تم حفظ العنوان محلياً. جارٍ فحص /api/health...";
  checkAgent();
}
$("saveApiServer")?.addEventListener("click", saveApiServerSetting);
$("clearApiServer")?.addEventListener("click", () => {
  $("apiServerUrl").value = "";
  saveApiServerSetting();
});
restoreApiServerSetting();

async function checkAgent() {
  const refresh = $("refreshAgent");
  if (refresh) refresh.disabled = true;
  setAiStatus(false, "AGENT CHECKING");
  setServiceCard("checking", "جارٍ فحص الاتصال", "نتحقق من خادم Forge API ومزوّد الذكاء الاصطناعي.");
  try {
    const response = await fetchWithTimeout(apiUrl("/api/health"), { cache: "no-store" }, 10000);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "تعذّر الوصول إلى الخادم");
    agentReady = data.agentReady === true;
    if ($("apiConnectionState")) { $("apiConnectionState").textContent = agentReady ? "AI متصل" : "الخادم بلا مزوّد"; $("apiConnectionState").classList.toggle("online", agentReady); }
    const pairingMessage = data.devicePairing?.enabled === true
      ? "اقتران الأجهزة متاح في بيئة التطوير فقط."
      : "ربط الهاتف بالكمبيوتر غير مفعّل بعد؛ ننتظر إعداد مخزن دائم وآمن للأجهزة.";
    if (agentReady) {
      setAiStatus(true, "MANAGED AGENT READY");
      setServiceCard("online", "الوكيل المُدار جاهز", "الاتصال يعمل عبر HTTPS من نفس الموقع. " + pairingMessage);
    } else {
      setAiStatus(false, "LOCAL PLANNER READY");
      setServiceCard("offline", "المخطط المحلي متاح", "الخادم متصل لكنه لا يملك خدمة الذكاء الآن؛ " + pairingMessage);
    }
    return data;
  } catch (error) {
    agentReady = false;
    if ($("apiConnectionState")) { $("apiConnectionState").textContent = getApiOrigin() ? "غير متصل" : "غير مضبوط"; $("apiConnectionState").classList.remove("online"); }
    setAiStatus(false, "LOCAL PLANNER READY");
    const message = error?.name === "AbortError"
      ? "انتهت مهلة الاتصال. يمكنك المحاولة مجدداً أو استخدام المخطط المحلي دون اتصال."
      : getApiOrigin() ? "تعذّر الوصول إلى خادم Forge API من هذا المتصفح. تحقق من عنوان الخادم وHTTPS وإعداد CORS." : "لم يتم ضبط عنوان خادم Forge API بعد. أضف عنوان الخادم في بطاقة اتصال الذكاء الاصطناعي أدناه.";
    setServiceCard("offline", "الاتصال غير متاح حالياً", message);
    return null;
  } finally {
    if (refresh) refresh.disabled = false;
  }
}

function detectProjectType(prompt) {
  const value = prompt.toLowerCase();
  const rules = [
    { type: "إدارة مخزون ومستودعات", keys: ["مخزون", "مستودع", "بضاعة", "مبيعات", "stock", "inventory"], features: ["إضافة الأصناف وتصنيفها","تسجيل الإدخال والإخراج وحركات المخزون","تنبيه عند انخفاض الكمية","بحث سريع وفلاتر","تقارير الجرد والحركة"] },
    { type: "حجوزات ومواعيد", keys: ["حجز", "مواعيد", "صالون", "حلاق", "عيادة", "booking", "appointment"], features: ["عرض المواعيد حسب اليوم","إنشاء الحجز وتعديله وإلغاؤه","منع تعارض المواعيد","تحديد أوقات العمل والعطل","سجل الحجوزات السابقة"] },
    { type: "إدارة مالية ومحاسبة", keys: ["محاسبة", "حسابات", "مصروف", "قبض", "دفعات", "مالية", "أموال", "cash", "finance"], features: ["تسجيل الإيرادات والمصروفات","حساب الأرصدة تلقائياً","كشف حركة لكل حساب","تقارير يومية وشهرية","تصدير نسخة احتياطية"] },
    { type: "متجر إلكتروني", keys: ["متجر", "بيع", "سلة", "منتجات", "طلب", "ecommerce", "shop"], features: ["كتالوج منتجات وتصنيفات","بحث وتفاصيل المنتج","سلة مشتريات","إدارة الطلبات وحالاتها","لوحة إدارة للمنتجات"] },
    { type: "إدارة مهام", keys: ["مهام", "مهامي", "تذكير", "todo", "task", "تنظيم"], features: ["إنشاء المهام وتعديلها","حالات: جديدة وقيد التنفيذ ومنجزة","أولوية وموعد استحقاق","بحث وتصنيف","أرشفة المهام المنجزة"] },
    { type: "تعليم ودورات", keys: ["تعليم", "مدرسة", "طلاب", "دروس", "دورات", "تعلم", "course"], features: ["تنظيم المواد والدروس","ملفات وملاحظات لكل درس","تقدم المتعلم","اختبارات قصيرة","لوحة متابعة"] },
    { type: "تواصل ومحادثات", keys: ["دردشة", "محادثة", "رسائل", "chat", "messaging"], features: ["قائمة المحادثات","واجهة رسائل واضحة","إرسال واستقبال الرسائل عند توفر الاتصال","إعدادات الخصوصية","حفظ محلي للمحادثات عند الحاجة"] },
    { type: "موقع تعريفي أو معرض أعمال", keys: ["موقع", "بروفايل", "معرض", "portfolio", "landing", "تعريفي"], features: ["قسم رئيسي يوضح الفكرة","عرض الخدمات أو الأعمال","قسم معلومات وتواصل","تصميم متجاوب للهاتف","تحسين الوصول وسرعة التحميل"] }
  ];
  return rules.find((rule) => rule.keys.some((key) => value.includes(key))) || {
    type: "تطبيق مخصص",
    features: ["واجهة رئيسية واضحة","إدارة البيانات الأساسية","بحث وفرز","صفحة إعدادات","تصدير واستيراد البيانات"]
  };
}

function buildOfflinePlan(prompt) {
  const match = detectProjectType(prompt);
  const title = prompt.replace(/\s+/g, " ").trim().split(/[.!؟?\n]/)[0].slice(0, 52) || "مشروع REDRO جديد";
  const features = match.features.map((feature, index) => (index + 1) + ". " + feature).join("\n");
  return {
    title,
    answer: [
      "جهّزت لك مخططاً أولياً محلياً لمشروعك، وحفظته ضمن «مشاريعي».",
      "",
      "نوع المشروع: " + match.type,
      "",
      "الفكرة والهدف",
      prompt.trim(),
      "",
      "الوظائف الأساسية المقترحة",
      features,
      "",
      "الواجهات المقترحة",
      "1. الصفحة الرئيسية ولوحة الملخص.",
      "2. صفحة عرض وإدارة البيانات.",
      "3. نموذج إضافة وتعديل.",
      "4. صفحة التقارير أو السجل.",
      "5. الإعدادات والنسخ الاحتياطي.",
      "",
      "الاختيارات التقنية الافتراضية",
      "• PWA متجاوب يعمل على الهاتف والحاسوب.",
      "• HTML وCSS وJavaScript دون إطار ثقيل.",
      "• IndexedDB للبيانات المحلية عند الحاجة إلى سجلات كثيرة.",
      "• دعم العربية وRTL والوضع الداكن.",
      "• لا تسجيل دخول ولا خادم ولا خدمات مدفوعة افتراضياً.",
      "",
      "خطة التنفيذ",
      "1. تثبيت المتطلبات وتحديد أنواع البيانات.",
      "2. بناء الواجهات والتنقل بين الصفحات.",
      "3. تنفيذ الإضافة والتعديل والحذف والبحث.",
      "4. إضافة التحقق من المدخلات والحالات الفارغة.",
      "5. اختبار الاستخدام على شاشة هاتف صغيرة.",
      "6. إضافة التصدير والاستيراد قبل اعتماد النسخة.",
      "",
      "تم إنشاء تطبيق أولي فعلي قابل للتشغيل كملف HTML مستقل، ويمكن فتحه مباشرة على الهاتف أو الحاسوب دون خادم أو اتصال إنترنت. هذا بناء محلي قائم على قوالب وقواعد المشروع، وليس توليداً حراً بالذكاء الاصطناعي."
    ].join("\n")
  };
}

function runOfflinePlanner(prompt) {
  const plan = buildOfflinePlan(prompt);
  const project = {
    id: createId(),
    name: plan.title || "مشروع REDRO جديد",
    createdAt: new Date().toISOString(),
    requirements: "الفكرة الأصلية:\n" + prompt.trim() + "\n\n==============================\nمخطط REDRO FORGE الأولي\n==============================\n\n" + plan.answer
  };
  projects.unshift(project);
  if (!saveProjects()) {
    projects.shift();
    addChatMessage("assistant", "تعذّر حفظ المشروع في مساحة التخزين. انسخ فكرتك وجرّب مساحة تخزين متاحة.");
    return;
  }
  renderProjects();
  activeProjectId = project.id;
  generateOfflinePrototype();
  addChatMessage("assistant", plan.answer + "\n\nتم تنزيل تطبيق HTML مستقل قابل للتشغيل. افتح الملف الذي تم تنزيله وابدأ الاستخدام مباشرة.");
  notify("تم إنشاء التطبيق وحفظ المشروع وتنزيل الملف");
}

const PENDING_TASK_KEY = "redro-forge-pending-task-v2";
const CONVERSATION_ID_KEY = "redro-forge-conversation-id-v1";
let conversationId = localStorage.getItem(CONVERSATION_ID_KEY) || "";
async function submitPrompt(promptOverride = null, resumed = false) {
  const value = typeof promptOverride === "string" ? promptOverride.trim() : $("promptInput").value.trim();
  if (!value || sendingPrompt) return;
  if (!agentReady) {
    if (!resumed) $("promptInput").value = "";
    addChatMessage("user", value);
    runOfflinePlanner(value);
    return;
  }
  sendingPrompt = true;
  $("sendPrompt").disabled = true;
  $("sendPrompt").textContent = "…";
  if (!resumed) $("promptInput").value = "";
  localStorage.setItem(PENDING_TASK_KEY, JSON.stringify({ prompt: value, history: chatHistory.slice(-8), conversationId, createdAt: new Date().toISOString() }));
  if (!resumed) addChatMessage("user", value);
  const pending = document.createElement("article");
  pending.className = "chat-message assistant pending";
  pending.textContent = resumed ? "يستكمل REDRO FORGE المهمة المحفوظة..." : "يقرأ المطلوب ويختار الأدوات المناسبة...";
  $("chatOutput").append(pending);
  try {
    const response = await fetchWithTimeout(apiUrl("/api/agent"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: value, history: chatHistory.slice(-8), conversationId, desktopSessionId, desktopSessionToken })
    }, 75000);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذّر تنفيذ طلب الوكيل");
    if (data.status !== "ok" || !data.answer) throw new Error("لم يصل جواب صالح من الوكيل");
    localStorage.removeItem(PENDING_TASK_KEY);
    if (typeof data.conversationId === "string" && data.conversationId) {
      conversationId = data.conversationId;
      localStorage.setItem(CONVERSATION_ID_KEY, conversationId);
    }
    pending.remove();
    chatHistory.push({ role: "user", content: value }, { role: "assistant", content: data.answer });
    chatHistory = chatHistory.slice(-10);
    addChatMessage("assistant", data.answer, data.operations);
  } catch (error) {
    pending.remove();
    const reason = error?.name === "AbortError" ? "انتهت مهلة الاتصال بالخادم." : (error.message || "تعذّر الوصول إلى الخادم.");
    addChatMessage("assistant", "لم أستطع إكمال المهمة بصدق: " + reason + "\nاحتفظت بنصها محلياً. افحص حالة الوكيل ثم أعد الإرسال عندما يصبح متاحاً.");
  } finally {
    sendingPrompt = false;
    $("sendPrompt").disabled = false;
    $("sendPrompt").textContent = "↑";
  }
}
function resumePendingPrompt() {
  if (sendingPrompt || !agentReady) return;
  try {
    const saved = JSON.parse(localStorage.getItem(PENDING_TASK_KEY) || "null");
    if (saved && typeof saved.prompt === "string" && saved.prompt.trim()) {
      chatHistory = Array.isArray(saved.history) ? saved.history : [];
      if (typeof saved.conversationId === "string") conversationId = saved.conversationId;
      setTimeout(() => submitPrompt(saved.prompt, true), 700);
    }
  } catch {}
}


const VOICE_OUTPUT_KEY = "redro-forge-voice-output-v1";
let voiceOutputEnabled = localStorage.getItem(VOICE_OUTPUT_KEY) === "true";
let speechRecognition = null;
let voiceInputActive = false;
let voiceBaseText = "";
let voiceFinalText = "";

function setVoiceStatus(message) {
  const status = $("voiceStatus");
  if (status) status.textContent = message;
}

function updateVoiceButtons() {
  $("voiceOutput").classList.toggle("voice-active", voiceOutputEnabled);
  $("voiceOutput").setAttribute("aria-pressed", String(voiceOutputEnabled));
  $("voiceOutput").textContent = voiceOutputEnabled ? "🔊" : "🔈";
  $("voiceInput").classList.toggle("voice-active", voiceInputActive);
  $("voiceInput").setAttribute("aria-pressed", String(voiceInputActive));
  $("voiceInput").textContent = voiceInputActive ? "●" : "🎙️";
  $("voiceInput").title = voiceInputActive ? "إيقاف الاستماع" : "بدء الإملاء الصوتي";
  $("voiceOutput").title = voiceOutputEnabled ? "إيقاف القراءة التلقائية" : "تشغيل القراءة التلقائية";
}

function cleanSpeechText(value) {
  return String(value)
    .replace(/\u0060{3}[\s\S]*?\u0060{3}/g, "تم إرفاق مقطع برمجي.")
    .replace(/\u0060([^\u0060]+)\u0060/g, "$1")
    .replace(/https?:\/\/\S+/g, "رابط")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#*_>|~]/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 9000);
}

function speakAnswer(value, force = false) {
  if ((!force && !voiceOutputEnabled) || !("speechSynthesis" in window)) return;
  const spokenText = cleanSpeechText(value);
  if (!spokenText) return;
  window.speechSynthesis.cancel();
  const voices = window.speechSynthesis.getVoices();
  const preferred = ["ar-SY", "ar-LB", "ar-JO", "ar-PS", "ar-IQ", "ar"];
  const selectedVoice = preferred.map((lang) => voices.find((voice) => voice.lang.toLowerCase().startsWith(lang.toLowerCase()))).find(Boolean) ||
    voices.find((voice) => /^ar([_-]|$)/i.test(voice.lang)) || null;
  const chunks = [];
  let remaining = spokenText;
  while (remaining.length > 240) {
    let splitAt = remaining.lastIndexOf(" ", 240);
    const sentenceEnd = Math.max(
      remaining.lastIndexOf("۔", 240),
      remaining.lastIndexOf(".", 240),
      remaining.lastIndexOf("؟", 240),
      remaining.lastIndexOf("!", 240),
      remaining.lastIndexOf("،", 240)
    );
    if (sentenceEnd > 100) splitAt = sentenceEnd + 1;
    if (splitAt < 80) splitAt = 240;
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  chunks.forEach((chunk, index) => {
    const utterance = new SpeechSynthesisUtterance(chunk);
    utterance.voice = selectedVoice;
    utterance.lang = selectedVoice?.lang || "ar-SY";
    utterance.rate = 0.94;
    utterance.pitch = 1;
    utterance.onstart = () => {
      if (index === 0) setVoiceStatus("جارٍ قراءة الإجابة صوتياً");
    };
    utterance.onend = () => {
      if (index === chunks.length - 1) setVoiceStatus(voiceInputActive ? "الميكروفون يستمع..." : "جاهز للاستماع والكتابة");
    };
    utterance.onerror = () => setVoiceStatus("تعذّرت القراءة الصوتية؛ يمكنك استخدام زر الاستماع مجدداً");
    window.speechSynthesis.speak(utterance);
  });
}

function stopVoice() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  if (speechRecognition && voiceInputActive) {
    try { speechRecognition.stop(); } catch {}
  }
  setVoiceStatus("تم إيقاف الصوت");
}

function toggleVoiceOutput() {
  voiceOutputEnabled = !voiceOutputEnabled;
  localStorage.setItem(VOICE_OUTPUT_KEY, String(voiceOutputEnabled));
  if (!voiceOutputEnabled) stopVoice();
  updateVoiceButtons();
  notify(voiceOutputEnabled ? "تم تشغيل قراءة الإجابات تلقائياً" : "تم إيقاف القراءة التلقائية");
}

function toggleVoiceInput() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    setVoiceStatus("الإملاء الصوتي غير مدعوم في هذا المتصفح");
    notify("الإملاء الصوتي غير مدعوم هنا. جرّب متصفحاً يدعم Web Speech API.");
    return;
  }
  if (voiceInputActive && speechRecognition) {
    speechRecognition.stop();
    return;
  }
  try {
    speechRecognition = new Recognition();
    speechRecognition.lang = "ar-SY";
    speechRecognition.continuous = true;
    speechRecognition.interimResults = true;
    speechRecognition.maxAlternatives = 1;
    voiceBaseText = $("promptInput").value.trim();
    voiceFinalText = "";
    speechRecognition.onstart = () => {
      voiceInputActive = true;
      updateVoiceButtons();
      setVoiceStatus("الميكروفون يستمع... تحدث الآن");
    };
    speechRecognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) voiceFinalText += transcript + " ";
        else interim += transcript;
      }
      const combined = [voiceBaseText, voiceFinalText.trim(), interim.trim()].filter(Boolean).join(" ");
      $("promptInput").value = combined;
      setVoiceStatus(interim ? "أسمعك الآن..." : "تم التقاط الكلام؛ يمكنك متابعة الإملاء");
    };
    speechRecognition.onerror = (event) => {
      const messages = {
        "not-allowed": "اسمح للمتصفح باستخدام الميكروفون من إعدادات الموقع",
        "audio-capture": "لم يتم العثور على ميكروفون متاح",
        "no-speech": "لم نلتقط كلاماً؛ حاول مجدداً",
        "network": "خدمة التعرف الصوتي غير متاحة عبر الشبكة الحالية"
      };
      setVoiceStatus(messages[event.error] || "حدث خطأ أثناء الاستماع");
      if (event.error === "not-allowed") notify(messages[event.error]);
    };
    speechRecognition.onend = () => {
      voiceInputActive = false;
      updateVoiceButtons();
      setVoiceStatus("انتهى الاستماع؛ راجع النص ثم اضغط إرسال");
      $("promptInput").focus();
    };
    speechRecognition.start();
  } catch {
    voiceInputActive = false;
    updateVoiceButtons();
    setVoiceStatus("تعذّر بدء الاستماع؛ تحقق من صلاحية الميكروفون");
    notify("تعذّر بدء الميكروفون. تحقق من صلاحيات المتصفح.");
  }
}
const textExtensions = ["txt", "md", "markdown", "json", "csv", "tsv", "html", "htm"];
const imageExtensions = ["png", "jpg", "jpeg", "webp", "bmp", "gif", "avif"];
let selectedConvertFile = null;

function fileExtension(name) {
  return String(name).split(".").pop().toLowerCase();
}

function setConverterStatus(message, error = false) {
  $("converterStatus").textContent = message;
  $("converterStatus").classList.toggle("error", error);
}

function converterTargets(file) {
  const ext = fileExtension(file.name);
  if (ext === "pdf" || file.type === "application/pdf") return [];
  if (imageExtensions.includes(ext) || file.type.startsWith("image/")) return ["png", "jpg", "webp"].filter((x) => x !== (ext === "jpeg" ? "jpg" : ext));
  if (textExtensions.includes(ext)) {
    if (ext === "json") return ["txt", "csv", "html"];
    if (ext === "csv" || ext === "tsv") return ["json", "txt", "csv", "tsv", "html"].filter((x) => x !== ext);
    if (ext === "html" || ext === "htm") return ["txt", "md", "html"].filter((x) => x !== ext);
    return ["txt", "md", "html", "json", "csv"].filter((x) => x !== ext);
  }
  return [];
}

function acceptConvertFile(file) {
  selectedConvertFile = file || null;
  $("convertFormat").innerHTML = "";
  $("convertFormat").disabled = true;
  $("runConversion").disabled = true;
  if (!file) {
    $("converterFileName").textContent = "لم يتم اختيار ملف";
    return;
  }
  $("converterFileName").textContent = file.name + " · " + (file.size / 1024).toFixed(1) + " KB";
  if (file.size > 50 * 1024 * 1024) {
    setConverterStatus("الحد الأقصى لحجم الملف 50 ميغابايت.", true);
    return;
  }
  const ext = fileExtension(file.name);
  const targets = converterTargets(file);
  if (!targets.length) {
    const isPdf = ext === "pdf" || file.type === "application/pdf";
    setConverterStatus(isPdf ? "تحويل PDF غير متاح في نسخة GitHub Pages الثابتة. لم يتم رفع الملف إلى أي خادم." : "هذه الصيغة غير مدعومة حالياً. اختر صورة أو ملفاً نصياً مدعوماً.", true);
    return;
  }
  targets.forEach((target) => {
    const option = document.createElement("option");
    option.value = target;
    option.textContent = target.toUpperCase();
    $("convertFormat").append(option);
  });
  $("convertFormat").disabled = false;
  $("runConversion").disabled = false;
  setConverterStatus("جاهز للتحويل محلياً. لن يتم رفع الملف إلى الإنترنت.");
}

function parseCsv(input, delimiter) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i], next = input[i + 1];
    if (quoted) {
      if (char === '"' && next === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === delimiter) { row.push(field); field = ""; }
    else if (char === "\n") { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; }
    else field += char;
  }
  row.push(field.replace(/\r$/, ""));
  if (row.some((cell) => cell !== "") || !rows.length) rows.push(row);
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

function encodeCsv(rows, delimiter) {
  return rows.map((row) => row.map((value) => {
    const text = value == null ? "" : String(value);
    return /["\n\r]/.test(text) || text.includes(delimiter) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }).join(delimiter)).join("\r\n");
}

function jsonToRows(value) {
  if (!Array.isArray(value) || !value.length || !value.every((item) => item && typeof item === "object" && !Array.isArray(item))) {
    throw new Error("تحويل JSON إلى CSV يتطلب مصفوفة من الكائنات.");
  }
  const headers = [...new Set(value.flatMap((item) => Object.keys(item)))];
  return [headers, ...value.map((item) => headers.map((key) => {
    const cell = item[key];
    return cell && typeof cell === "object" ? JSON.stringify(cell) : cell ?? "";
  }))];
}

function csvToJson(rows) {
  if (rows.length < 2) throw new Error("يجب أن يحتوي CSV على صف عناوين وصف بيانات واحد على الأقل.");
  const headers = rows[0].map((x, i) => x.trim() || "column_" + (i + 1));
  return rows.slice(1).map((row) => Object.fromEntries(headers.map((key, i) => [key, row[i] ?? ""])));
}

function stripMarkdown(value) {
  return value.replace(/^\s{0,3}#{1,6}\s+/gm, "").replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)").replace(/[*_~`]/g, "").replace(/^\s*[-*>+]\s+/gm, "").replace(/^\s*\d+\.\s+/gm, "");
}

async function convertTextFile(file, target) {
  const sourceExt = fileExtension(file.name);
  const raw = await file.text();
  let output = raw;
  if (target === "json") {
    if (sourceExt === "csv" || sourceExt === "tsv") output = JSON.stringify(csvToJson(parseCsv(raw, sourceExt === "tsv" ? "\t" : ",")), null, 2);
    else if (sourceExt === "json") output = JSON.stringify(JSON.parse(raw), null, 2);
    else output = JSON.stringify({ text: raw }, null, 2);
  } else if (target === "csv" || target === "tsv") {
    const delimiter = target === "tsv" ? "\t" : ",";
    if (sourceExt === "json") output = encodeCsv(jsonToRows(JSON.parse(raw)), delimiter);
    else if (sourceExt === "csv" || sourceExt === "tsv") output = encodeCsv(parseCsv(raw, sourceExt === "tsv" ? "\t" : ","), delimiter);
    else output = encodeCsv([["text"], [raw]], delimiter);
  } else if (target === "txt") {
    if (sourceExt === "html" || sourceExt === "htm") output = new DOMParser().parseFromString(raw, "text/html").body.textContent || "";
    else if (sourceExt === "md" || sourceExt === "markdown") output = stripMarkdown(raw);
    else if (sourceExt === "json") output = JSON.stringify(JSON.parse(raw), null, 2);
    else if (sourceExt === "csv" || sourceExt === "tsv") output = parseCsv(raw, sourceExt === "tsv" ? "\t" : ",").map((r) => r.join(" | ")).join("\n");
  } else if (target === "md") {
    if (sourceExt === "html" || sourceExt === "htm") output = new DOMParser().parseFromString(raw, "text/html").body.textContent || "";
    else if (sourceExt === "json") output = "```json\n" + JSON.stringify(JSON.parse(raw), null, 2) + "\n```";
    else if (sourceExt === "csv" || sourceExt === "tsv") {
      const rows = parseCsv(raw, sourceExt === "tsv" ? "\t" : ",");
      output = rows.map((row, i) => "| " + row.join(" | ") + " |").join("\n");
      if (rows.length) output = output.split("\n").map((line, i) => i === 0 ? line + "\n" + "| " + rows[0].map(() => "---").join(" | ") + " |" : line).join("\n");
    }
  } else if (target === "html") {
    if (sourceExt === "html" || sourceExt === "htm") output = raw;
    else {
      const escaped = raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const body = sourceExt === "md" || sourceExt === "markdown"
        ? escaped.split(/\n{2,}/).map((part) => {
            const heading = part.match(/^(#{1,6})\s+(.+)$/);
            if (heading) return "<h" + heading[1].length + ">" + heading[2] + "</h" + heading[1].length + ">";
            return "<p>" + part.replace(/\n/g, "<br>") + "</p>";
          }).join("\n")
        : "<pre>" + escaped + "</pre>";
      output = "<!doctype html><html lang=\"ar\"><meta charset=\"utf-8\"><title>" + file.name.replace(/[&<>"]/g, "") + "</title><body>" + body + "</body></html>";
    }
  }
  return new Blob([output], { type: target === "html" ? "text/html;charset=utf-8" : target === "json" ? "application/json;charset=utf-8" : "text/plain;charset=utf-8" });
}

async function convertImageFile(file, target) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d", { alpha: target !== "jpg" });
  if (target === "jpg") {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(bitmap, 0, 0);
  bitmap.close?.();
  const mime = target === "jpg" ? "image/jpeg" : "image/" + target;
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, mime, Number($("convertQuality").value)));
  if (!blob || blob.type !== mime) throw new Error("متصفحك لا يدعم إخراج هذه الصيغة.");
  return blob;
}

async function runFileConversion() {
  const file = selectedConvertFile;
  const target = $("convertFormat").value;
  if (!file || !target) return;
  $("runConversion").disabled = true;
  setConverterStatus("جارٍ تحويل الملف...");
  try {
    const ext = fileExtension(file.name);
    let blob;
    if (ext === "pdf" || file.type === "application/pdf") throw new Error("تحويل PDF غير متاح في نسخة GitHub Pages الثابتة.");
    blob = imageExtensions.includes(ext) || file.type.startsWith("image/") ? await convertImageFile(file, target) : await convertTextFile(file, target);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = file.name.replace(/\.[^.]+$/, "") + "." + target;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    if (ext !== "pdf") setConverterStatus("اكتمل التحويل. تم تنزيل الملف بصيغة " + target.toUpperCase() + ".");
    notify("تم تحويل الملف بنجاح");
  } catch (error) {
    const message = error.message || "تعذّر تحويل الملف.";
    setConverterStatus(message, true);
  } finally {
    $("runConversion").disabled = false;
  }
}

$("newProject").addEventListener("click", openProjectDialog);
$("newProjectAlt").addEventListener("click", openProjectDialog);
$("projectForm").addEventListener("submit", createProject);
$("deleteProject").addEventListener("click", deleteProject);
let requirementsSaveTimer = null;
$("projectRequirements").addEventListener("input", () => {
  clearTimeout(requirementsSaveTimer);
  $("requirementsStatus").textContent = "سيتم الحفظ تلقائياً...";
  requirementsSaveTimer = setTimeout(saveRequirements, 650);
});
$("saveRequirements").addEventListener("click", () => {
  clearTimeout(requirementsSaveTimer);
  saveRequirements();
});
$("generatePrototype").addEventListener("click", generateOfflinePrototype);
$("exportProject").addEventListener("click", exportCurrentProject);
$("exportAll").addEventListener("click", exportAllProjects);
$("importAll").addEventListener("click", () => $("importFile").click());
$("importFile").addEventListener("change", (event) => importProjects(event.target.files[0]));
$("backProjects").addEventListener("click", () => showView("projects"));
$("openSidebar").addEventListener("click", openSidebar);
$("closeSidebar").addEventListener("click", closeSidebar);
$("scrim").addEventListener("click", closeSidebar);
$("sendPrompt").addEventListener("click", () => submitPrompt());
$("voiceInput").addEventListener("click", toggleVoiceInput);
$("voiceOutput").addEventListener("click", toggleVoiceOutput);
$("voiceStop").addEventListener("click", stopVoice);
$("refreshAgent").addEventListener("click", checkAgent);
updateVoiceButtons();
$("promptInput").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    submitPrompt();
  }
});
$("languageToggle").addEventListener("click", () => notify("واجهة اللغة الإنجليزية قيد الإعداد"));
let deferredInstallPrompt = null;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  $("installApp").hidden = false;
});
$("installApp").addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  $("installApp").hidden = true;
});
window.addEventListener("appinstalled", () => {
  $("installApp").hidden = true;
  notify("تم تثبيت REDRO FORGE");
});


const DESKTOP_CONFIG_KEY = "redro-forge-desktop-config-v1";
let desktopSessionId = "";
let desktopSessionToken = "";
let desktopRelayRunning = false;
let desktopRelayStopped = false;

function desktopSetState(connected, message) {
  const state = $("desktopState");
  if (state) {
    state.textContent = connected ? "متصل" : "غير متصل";
    state.classList.toggle("online", connected);
  }
  if ($("connectDesktop")) $("connectDesktop").disabled = connected;
  if ($("disconnectDesktop")) $("disconnectDesktop").disabled = !connected;
  if ($("desktopDiagnostics")) $("desktopDiagnostics").disabled = !connected;
  ["powerShutdown", "powerRestart", "powerCancel"].forEach((id) => {
    if ($(id)) $(id).disabled = !connected;
  });
  if ($("desktopHelp") && message) $("desktopHelp").textContent = message;
}

function desktopConfig() {
  return {
    url: $("desktopUrl").value.trim().replace(/\/$/, ""),
    token: $("desktopToken").value.trim()
  };
}

function saveDesktopConfig() {
  try { sessionStorage.setItem(DESKTOP_CONFIG_KEY, JSON.stringify(desktopConfig())); } catch {}
}

async function desktopLocalRequest(config, route, options = {}) {
  const response = await fetchWithTimeout(config.url + route, {
    ...options,
    headers: {
      ...(options.headers || {}),
      Authorization: "Bearer " + config.token,
      ...(options.body ? { "Content-Type": "application/json" } : {})
    },
    mode: "cors",
    cache: "no-store"
  }, 12000);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) throw new Error(data.error || "فشل الاتصال بخدمة اللابتوب");
  return data;
}

async function desktopExecuteJob(config, job) {
  const args = job.args || {};
  if (job.action === "desktop_system_diagnostics") {
    if (!window.confirm("سيقرأ REDRO FORGE معلومات النظام والأجهزة الأساسية فقط، وسيُرسل تقرير التشخيص إلى خدمة الذكاء الاصطناعي لتحليل المشكلة. لا يتضمن التقرير اسم الكمبيوتر أو أسماء محولات الشبكة أو تسميات الأقراص. هل توافق؟")) {
      return { ok: false, error: "رفض المستخدم مشاركة تقرير تشخيص النظام مع المساعد" };
    }
    return await desktopLocalRequest(config, "/system/diagnostics");
  }
  if (job.action === "desktop_list_files") {
    const query = "?path=" + encodeURIComponent(args.path || ".");
    return await desktopLocalRequest(config, "/workspace" + query);
  }
  if (job.action === "desktop_read_file") {
    return await desktopLocalRequest(config, "/files/read", { method: "POST", body: JSON.stringify({ path: args.path }) });
  }
  if (job.action === "desktop_write_file") {
    const path = String(args.path || "");
    if (!window.confirm("سيتم إنشاء أو تعديل الملف التالي داخل مساحة العمل المحلية:\n" + path + "\n\nتأكد أنك طلبت هذا التعديل وتريد تطبيقه. هل توافق؟")) {
      return { ok: false, error: "رفض المستخدم تعديل الملف" };
    }
    return await desktopLocalRequest(config, "/files/write", {
      method: "POST",
      body: JSON.stringify({ path: args.path, content: args.content, expectedSha256: args.expectedSha256 })
    });
  }
  if (job.action === "desktop_run_task") {
    const task = String(args.task || "");
    if (!window.confirm("سيتم تشغيل npm run " + task + " داخل مجلد العمل المحدد على اللابتوب. هل توافق؟")) {
      return { ok: false, error: "رفض المستخدم تشغيل المهمة" };
    }
    return await desktopLocalRequest(config, "/tasks/run", {
      method: "POST",
      body: JSON.stringify({ task, confirm: true })
    });
  }
  if (job.action === "desktop_open_application") {
    const application = String(args.application || "");
    const labels = { coreldraw: "Corel Draw", notepad: "Notepad", calculator: "الآلة الحاسبة" };
    if (!labels[application] || !window.confirm("سيتم فتح " + labels[application] + " على الكمبيوتر. هل توافق؟")) {
      return { ok: false, error: "رفض المستخدم فتح التطبيق" };
    }
    return await desktopLocalRequest(config, "/applications/open", {
      method: "POST",
      body: JSON.stringify({ application, confirm: true })
    });
  }
  if (job.action === "desktop_mouse_action") {
    const action = String(args.action || "");
    const labels = { move: "تحريك الماوس", click: "النقر", doubleClick: "النقر المزدوج", type: "الكتابة", hotkey: "اختصار لوحة المفاتيح" };
    if (!labels[action] || !window.confirm("سيتم تنفيذ " + labels[action] + " على الكمبيوتر. هل توافق؟")) {
      return { ok: false, error: "رفض المستخدم تحكم الماوس" };
    }
    return await desktopLocalRequest(config, "/mouse/action", {
      method: "POST",
      body: JSON.stringify({ ...args, confirm: true })
    });
  }
  throw new Error("عملية Desktop Agent غير معروفة");
}

async function desktopRelayLoop(config, sessionId) {
  if (desktopRelayRunning) return;
  desktopRelayRunning = true;
  desktopRelayStopped = false;
  while (!desktopRelayStopped && desktopSessionId === sessionId) {
    try {
      const response = await fetchWithTimeout(apiUrl("/api/desktop/next?sessionId=" + encodeURIComponent(sessionId)), { headers: { Authorization: "Bearer " + desktopSessionToken }, cache: "no-store" }, 10000);
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.error || "تعذر استقبال طلبات اللابتوب");
      if (!data.job) {
        await new Promise((resolve) => setTimeout(resolve, 650));
        continue;
      }
      let result;
      try { result = await desktopExecuteJob(config, data.job); }
      catch (error) { result = { ok: false, error: String(error.message || "تعذر تنفيذ العملية").slice(0, 800) }; }
      await fetchWithTimeout(apiUrl("/api/desktop/result"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + desktopSessionToken },
        body: JSON.stringify({ sessionId, jobId: data.job.id, result })
      }, 12000);
    } catch (error) {
      if (desktopRelayStopped || desktopSessionId !== sessionId) break;
      desktopSetState(false, "انقطع جسر المتصفح: " + (error.message || "خطأ اتصال") + ". أعد الاتصال.");
      desktopSessionId = "";
      desktopSessionToken = "";
      break;
    }
  }
  desktopRelayRunning = false;
}

async function connectDesktop() {
  const config = desktopConfig();
  if (!config.url || !config.token) {
    desktopSetState(false, "أدخل عنوان الخدمة والرمز السري أولاً.");
    return;
  }
  $("connectDesktop").disabled = true;
  desktopSetState(false, "جارٍ التحقق من خدمة اللابتوب...");
  try {
    const health = await desktopLocalRequest(config, "/health");
    const sessionResponse = await fetchWithTimeout(apiUrl("/api/desktop/session"), { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }, 12000);
    const session = await sessionResponse.json().catch(() => ({}));
    if (!sessionResponse.ok || !session.sessionId) throw new Error(session.error || "تعذر إنشاء جلسة الربط");
    desktopSessionId = session.sessionId;
    desktopSessionToken = session.sessionToken;
    saveDesktopConfig();
    desktopSetState(true, "متصل بمجلد العمل: " + (health.workspace || "المجلد المحدد") + ". يمكنك الآن طلب العمل على ملفات اللابتوب.");
    desktopRelayLoop(config, desktopSessionId);
  } catch (error) {
    desktopSessionId = "";
    desktopSessionToken = "";
    desktopSetState(false, "تعذر الاتصال: " + (error.message || "خطأ غير معروف") + ". تحقق من تشغيل الخدمة وإعداد FORGE_WEB_ORIGIN.");
    $("connectDesktop").disabled = false;
  }
}


async function runDesktopPower(action) {
  if (!desktopSessionId || !desktopSessionToken) return;
  const labels = {
    shutdown: "إيقاف تشغيل اللابتوب بعد 30 ثانية",
    restart: "إعادة تشغيل اللابتوب بعد 30 ثانية",
    cancel: "إلغاء أمر الإيقاف أو إعادة التشغيل المجدول"
  };
  const warning = action === "cancel"
    ? "هل تريد إلغاء أمر الطاقة المجدول؟"
    : "سيتم " + labels[action] + ". يمكنك إلغاء العملية خلال 30 ثانية من زر الإلغاء. هل تريد المتابعة؟";
  if (!window.confirm(warning)) return;
  const buttons = ["powerShutdown", "powerRestart", "powerCancel"].map((id) => $(id)).filter(Boolean);
  buttons.forEach((button) => { button.disabled = true; });
  try {
    const result = await desktopLocalRequest(desktopConfig(), "/system/power", {
      method: "POST",
      body: JSON.stringify({ action, confirm: true })
    });
    const message = action === "cancel" ? "تم إرسال طلب الإلغاء." : "تم جدولة العملية بعد 30 ثانية.";
    if ($("desktopPowerStatus")) $("desktopPowerStatus").textContent = message;
    notify(message);
  } catch (error) {
    const message = error.message || "تعذر تنفيذ أمر الطاقة.";
    if ($("desktopPowerStatus")) $("desktopPowerStatus").textContent = message;
    notify(message);
  } finally {
    buttons.forEach((button) => { button.disabled = !desktopSessionId; });
  }
}

async function runDesktopDiagnostics() {
  const button = $("desktopDiagnostics");
  const output = $("desktopDiagnosticsOutput");
  if (!desktopSessionId || !desktopSessionToken) return;
  button.disabled = true;
  output.hidden = false;
  output.textContent = "جارٍ جمع معلومات Windows للقراءة فقط...";
  try {
    const result = await desktopLocalRequest(desktopConfig(), "/system/diagnostics");
    output.textContent = JSON.stringify(result.diagnostics, null, 2);
  } catch (error) {
    output.textContent = "تعذر الفحص: " + (error.message || "خطأ غير معروف");
  } finally {
    button.disabled = false;
  }
}

function disconnectDesktop() {
  desktopRelayStopped = true;
  desktopSessionId = "";
  desktopSessionToken = "";
  desktopSetState(false, "تم قطع اتصال المتصفح بخدمة اللابتوب.");
}

$("connectDesktop").addEventListener("click", connectDesktop);
$("desktopDiagnostics").addEventListener("click", runDesktopDiagnostics);
$("powerShutdown").addEventListener("click", () => runDesktopPower("shutdown"));
$("powerRestart").addEventListener("click", () => runDesktopPower("restart"));
$("powerCancel").addEventListener("click", () => runDesktopPower("cancel"));
$("disconnectDesktop").addEventListener("click", disconnectDesktop);
try {
  const savedDesktopConfig = JSON.parse(sessionStorage.getItem(DESKTOP_CONFIG_KEY) || "null");
  if (savedDesktopConfig) {
    $("desktopUrl").value = typeof savedDesktopConfig.url === "string" ? savedDesktopConfig.url : "http://127.0.0.1:4317";
    $("desktopToken").value = typeof savedDesktopConfig.token === "string" ? savedDesktopConfig.token : "";
  }
  const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const launcherToken = fragment.get("desktopToken") || "";
  if (launcherToken.length >= 32) {
    $("desktopUrl").value = "http://127.0.0.1:4317";
    $("desktopToken").value = launcherToken;
    saveDesktopConfig();
    history.replaceState(null, "", window.location.pathname + window.location.search);
    setTimeout(() => connectDesktop(), 0);
  }
} catch {}

checkAgent().then(() => resumePendingPrompt());
$("convertFile").addEventListener("change", (event) => acceptConvertFile(event.target.files[0]));
$("runConversion").addEventListener("click", runFileConversion);
$("converterDrop").addEventListener("dragover", (event) => { event.preventDefault(); $("converterDrop").classList.add("dragover"); });
$("converterDrop").addEventListener("dragleave", () => $("converterDrop").classList.remove("dragover"));
$("converterDrop").addEventListener("drop", (event) => { event.preventDefault(); $("converterDrop").classList.remove("dragover"); acceptConvertFile(event.dataTransfer.files[0]); });
document.querySelectorAll(".nav-item").forEach((item) => item.addEventListener("click", () => showView(item.dataset.view)));
document.querySelectorAll("[data-prompt]").forEach((button) => button.addEventListener("click", () => {
  $("promptInput").value = button.dataset.prompt;
  $("promptInput").focus();
}));
chatTranscript.forEach((message) => addChatMessage(message.role, message.text, [], { persist: false }));
chatHistory = chatTranscript.slice(-10).map((message) => ({ role: message.role, content: message.text }));
renderProjects();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
