const $ = (id) => document.getElementById(id);
const MAX_INPUT_BYTES = 50 * 1024 * 1024;
const MAX_DIMENSION = 12000;
const MAX_PIXELS = 40_000_000;
let selectedImage = null;
let imageObjectUrl = "";
let originalWidth = 0;
let originalHeight = 0;

function setImageStatus(message, error = false) {
  const status = $("imageStudioStatus");
  status.textContent = message;
  status.classList.toggle("error", error);
}

function clampDimension(value) {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number) || number < 1 || number > MAX_DIMENSION) {
    throw new Error("يجب أن يكون كل بُعد بين 1 و12,000 بكسل.");
  }
  return number;
}

function updateImageMeta() {
  const width = Number($("imageStudioWidth").value);
  const height = Number($("imageStudioHeight").value);
  $("imageStudioMeta").textContent = originalWidth + " × " + originalHeight + " px  →  " + width + " × " + height + " px";
}

function setDimensions(width, height) {
  $("imageStudioWidth").value = String(width);
  $("imageStudioHeight").value = String(height);
  updateImageMeta();
}

function loadImage(file) {
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    setImageStatus("الملف المحدد ليس صورة مدعومة.", true);
    return;
  }
  if (file.size > MAX_INPUT_BYTES) {
    setImageStatus("حجم الصورة يتجاوز الحد الأقصى 50 MB.", true);
    return;
  }
  if (imageObjectUrl) URL.revokeObjectURL(imageObjectUrl);
  selectedImage = file;
  imageObjectUrl = URL.createObjectURL(file);
  const preview = $("imageStudioPreview");
  preview.onload = () => {
    originalWidth = preview.naturalWidth;
    originalHeight = preview.naturalHeight;
    if (!originalWidth || !originalHeight || originalWidth * originalHeight > MAX_PIXELS) {
      selectedImage = null;
      $("imageStudioWorkspace").hidden = true;
      setImageStatus("أبعاد الصورة كبيرة جداً لمعالجة آمنة داخل المتصفح (الحد 40 ميغابكسل).", true);
      return;
    }
    $("imageStudioWorkspace").hidden = false;
    setDimensions(originalWidth, originalHeight);
    setImageStatus("تم تحميل الصورة. اختر الأبعاد والصيغة ثم اضغط معالجة وتنزيل.");
  };
  preview.onerror = () => {
    selectedImage = null;
    $("imageStudioWorkspace").hidden = true;
    setImageStatus("تعذّر فتح الصورة. قد تكون الصيغة غير مدعومة في هذا المتصفح.", true);
  };
  preview.src = imageObjectUrl;
}

function updateWidth() {
  if (!$("imageStudioLock").checked || !originalWidth || !originalHeight) {
    updateImageMeta();
    return;
  }
  const width = clampDimension($("imageStudioWidth").value);
  setDimensions(width, Math.max(1, Math.round(width * originalHeight / originalWidth)));
}

function updateHeight() {
  if (!$("imageStudioLock").checked || !originalWidth || !originalHeight) {
    updateImageMeta();
    return;
  }
  const height = clampDimension($("imageStudioHeight").value);
  setDimensions(Math.max(1, Math.round(height * originalWidth / originalHeight)), height);
}

function resetDimensions() {
  if (originalWidth && originalHeight) setDimensions(originalWidth, originalHeight);
}

async function processImage() {
  if (!selectedImage) return;
  const button = $("imageStudioDownload");
  button.disabled = true;
  setImageStatus("جارٍ تجهيز الصورة محلياً...");
  let bitmap;
  try {
    const width = clampDimension($("imageStudioWidth").value);
    const height = clampDimension($("imageStudioHeight").value);
    if (width * height > MAX_PIXELS) throw new Error("المساحة الناتجة تتجاوز 40 ميغابكسل. قلّل العرض أو الارتفاع.");
    if (!("createImageBitmap" in window)) throw new Error("متصفحك لا يدعم معالجة الصور المطلوبة.");
    bitmap = await createImageBitmap(selectedImage);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: true });
    if (!context) throw new Error("تعذّر إنشاء مساحة معالجة الصور.");
    const format = $("imageStudioFormat").value;
    if (format === "image/jpeg") {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    const quality = Number($("imageStudioQuality").value) / 100;
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, format, quality));
    if (!blob) throw new Error("تعذّر ترميز الصورة بهذه الصيغة في متصفحك.");
    if (format !== "image/png" && blob.type !== format) throw new Error("المتصفح لا يدعم صيغة الإخراج المختارة.");
    const extension = format === "image/jpeg" ? "jpg" : format === "image/png" ? "png" : "webp";
    const baseName = selectedImage.name.replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]/g, "-").slice(0, 70) || "redro-image";
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = baseName + "-" + width + "x" + height + "." + extension;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    setImageStatus("اكتملت المعالجة: " + width + " × " + height + " px · " + (blob.size / 1024).toFixed(1) + " KB.");
  } catch (error) {
    setImageStatus(error.message || "تعذّرت معالجة الصورة.", true);
  } finally {
    bitmap?.close?.();
    button.disabled = false;
  }
}

$("imageStudioFile").addEventListener("change", (event) => loadImage(event.target.files?.[0]));
$("imageStudioWidth").addEventListener("change", () => {
  try { updateWidth(); } catch (error) { setImageStatus(error.message, true); }
});
$("imageStudioHeight").addEventListener("change", () => {
  try { updateHeight(); } catch (error) { setImageStatus(error.message, true); }
});
$("imageStudioLock").addEventListener("change", () => {
  if ($("imageStudioLock").checked) updateWidth();
});
$("imageStudioQuality").addEventListener("input", () => {
  $("imageStudioQualityValue").textContent = $("imageStudioQuality").value + "%";
});
$("imageStudioReset").addEventListener("click", resetDimensions);
$("imageStudioDownload").addEventListener("click", processImage);
window.addEventListener("beforeunload", () => {
  if (imageObjectUrl) URL.revokeObjectURL(imageObjectUrl);
});
