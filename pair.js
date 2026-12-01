const form = document.querySelector("#pair-form");
const serverInput = document.querySelector("#server-url");
const codeInput = document.querySelector("#pair-code");
const pairButton = document.querySelector("#pair-button");
const pairedPanel = document.querySelector("#paired-panel");
const statusBox = document.querySelector("#status");
const checkButton = document.querySelector("#check-button");
const revokeButton = document.querySelector("#revoke-button");

const TOKEN_KEY = "redro-forge-phone-token";
const DEVICE_KEY = "redro-forge-phone-device";
const SERVER_KEY = "redro-forge-phone-server";

function setStatus(message, state = "info") {
  statusBox.textContent = message;
  statusBox.style.color = state === "error" ? "#ff9b9b" : state === "success" ? "#9de0b0" : "#dedee5";
}

function getServerUrl() {
  const value = serverInput.value.trim();
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("أدخل عنوان خادم صحيحاً.");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error("يجب أن يكون عنوان الخادم HTTPS ومن دون بيانات دخول أو معاملات إضافية.");
  }
  return url.href.replace(/\/$/, "");
}

async function api(server, path, options = {}) {
  const response = await fetch(server + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.token ? { Authorization: "Bearer " + options.token } : {}),
      ...options.headers
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "تعذر الاتصال بخادم Forge (" + response.status + ").");
  return data;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  pairButton.disabled = true;
  try {
    const server = getServerUrl();
    const code = codeInput.value.trim();
    if (!/^\d{8}$/.test(code)) throw new Error("رمز الاقتران يجب أن يتكون من 8 أرقام.");
    setStatus("جارٍ التحقق من الرمز وإتمام الاقتران...");
    const result = await api(server, "/api/device/pair/claim", {
      method: "POST",
      body: JSON.stringify({ code })
    });
    if (!result.phoneToken || !result.deviceId) throw new Error("استجابة الاقتران غير مكتملة.");
    sessionStorage.setItem(TOKEN_KEY, result.phoneToken);
    sessionStorage.setItem(DEVICE_KEY, result.deviceId);
    sessionStorage.setItem(SERVER_KEY, server);
    serverInput.value = server;
    codeInput.value = "";
    form.classList.add("hidden");
    pairedPanel.classList.remove("hidden");
    setStatus("تم ربط الهاتف بالكمبيوتر بنجاح. لم يتم بدء مشاهدة الشاشة أو التحكم بها.", "success");
  } catch (error) {
    setStatus(error.message || "تعذر إكمال الاقتران.", "error");
  } finally {
    pairButton.disabled = false;
  }
});

checkButton.addEventListener("click", async () => {
  checkButton.disabled = true;
  try {
    const server = sessionStorage.getItem(SERVER_KEY);
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (!server || !token) throw new Error("بيانات جلسة الهاتف غير موجودة. أعد الاقتران.");
    const result = await api(server, "/api/device/status", { token });
    setStatus("الهاتف متصل ومصرّح له. معرّف الجهاز: " + result.device.deviceId + ". التحكم عن بُعد غير مفعّل بعد.", "success");
  } catch (error) {
    setStatus(error.message || "تعذر التحقق من حالة الجهاز.", "error");
  } finally {
    checkButton.disabled = false;
  }
});

revokeButton.addEventListener("click", async () => {
  revokeButton.disabled = true;
  try {
    const server = sessionStorage.getItem(SERVER_KEY);
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (server && token) await api(server, "/api/device/revoke", { method: "POST", token });
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(DEVICE_KEY);
    sessionStorage.removeItem(SERVER_KEY);
    pairedPanel.classList.add("hidden");
    form.classList.remove("hidden");
    setStatus("تم إلغاء ربط الهاتف والكمبيوتر. يمكنك إنشاء اقتران جديد.");
  } catch (error) {
    setStatus(error.message || "تعذر إلغاء الاقتران.", "error");
  } finally {
    revokeButton.disabled = false;
  }
});

const savedServer = sessionStorage.getItem(SERVER_KEY);
if (savedServer) serverInput.value = savedServer;
if (sessionStorage.getItem(TOKEN_KEY)) {
  form.classList.add("hidden");
  pairedPanel.classList.remove("hidden");
  setStatus("تم استعادة جلسة الهاتف من علامة التبويب الحالية. تحقق من حالة الربط.");
}
