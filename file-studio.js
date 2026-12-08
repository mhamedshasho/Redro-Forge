const $ = (id) => document.getElementById(id);
const MAX_FILE_SIZE = 1024 * 1024;

function setStatus(message, error = false) {
  const status = $("studioStatus");
  status.textContent = message;
  status.classList.toggle("error", error);
}

function safeFileName(value) {
  return String(value || "")
    .trim()
    .replace(/[\\/:*?"<>|\\u0000-\\u001f]/g, "-")
    .replace(/[. ]+$/g, "")
    .slice(0, 80) || "redro-file";
}

function buildHtml(source) {
  if (/<!doctype\\s+html/i.test(source) || /<html[\\s>]/i.test(source)) return source;
  return "<!doctype html>\\n<html lang=\\"ar\\" dir=\\"rtl\\">\\n<head>\\n<meta charset=\\"utf-8\\">\\n<meta name=\\"viewport\\" content=\\"width=device-width,initial-scale=1\\">\\n<title>REDRO File</title>\\n</head>\\n<body>\\n" + source + "\\n</body>\\n</html>";
}

function prepareContent(format, source) {
  if (format === "json") {
    const value = JSON.parse(source);
    return JSON.stringify(value, null, 2);
  }
  if (format === "html") return buildHtml(source);
  if (format === "csv") {
    let quoted = false;
    for (let i = 0; i < source.length; i++) {
      if (source[i] === '"' && source[i + 1] === '"') i++;
      else if (source[i] === '"') quoted = !quoted;
    }
    if (quoted) throw new Error("يوجد اقتباس غير مغلق في CSV.");
  }
  return source;
}

function downloadFile() {
  const source = $("studioContent").value;
  const format = $("studioFormat").value;
  const name = safeFileName($("studioFileName").value);
  if (!source.trim()) {
    setStatus("اكتب محتوى الملف أولاً.", true);
    $("studioContent").focus();
    return;
  }
  try {
    const output = prepareContent(format, source);
    const mime = {
      txt: "text/plain;charset=utf-8",
      md: "text/markdown;charset=utf-8",
      json: "application/json;charset=utf-8",
      csv: "text/csv;charset=utf-8",
      html: "text/html;charset=utf-8"
    }[format];
    const blob = new Blob(["\\uFEFF", output], { type: mime });
    if (blob.size > MAX_FILE_SIZE) throw new Error("حجم الملف الناتج يتجاوز 1 ميغابايت.");
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name + "." + format;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
    setStatus("تم إنشاء " + name + "." + format + " وتنزيله بنجاح.");
  } catch (error) {
    setStatus(error.message || "تعذّر إنشاء الملف.", true);
  }
}

function updateExtension() {
  const format = $("studioFormat").value;
  const current = $("studioFileName").value.replace(/\\.[^.]*$/, "");
  $("studioFileName").value = current || "my-file";
  setStatus("الصيغة المختارة: " + format.toUpperCase() + ". المحتوى يبقى على جهازك.");
}

$("studioDownload").addEventListener("click", downloadFile);
$("studioFormat").addEventListener("change", updateExtension);
$("studioContent").addEventListener("input", () => {
  const bytes = new Blob([$("studioContent").value]).size;
  setStatus("حجم المحتوى: " + (bytes / 1024).toFixed(1) + " KB · الحد 1 MB.", bytes > MAX_FILE_SIZE);
});
