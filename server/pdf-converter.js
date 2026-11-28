import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir, access, writeFile } from "node:fs/promises";
import { createCanvas } from "@napi-rs/canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { createWorker } from "tesseract.js";
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from "docx";

const here = path.dirname(fileURLToPath(import.meta.url));
const tessdata = path.join(here, "tessdata");
let workerPromise;

async function getOcrWorker(languages) {
  if (!workerPromise) {
    workerPromise = (async () => {
      await mkdir(tessdata, { recursive: true });
      const requestedLanguages = [...new Set(String(languages).split("+"))];
      if (!requestedLanguages.length || requestedLanguages.some((lang) => !["ara", "eng"].includes(lang))) throw new Error("Only Arabic and English OCR are supported.");
      const languageFiles = requestedLanguages.map((lang) => ({ lang, file: path.join(tessdata, lang + ".traineddata.gz") }));
      for (const item of languageFiles) {
        try { await access(item.file); }
        catch {
          const url = "https://github.com/tesseract-ocr/tessdata_fast/raw/refs/heads/main/" + item.lang + ".traineddata.gz";
          const response = await fetch(url);
          if (!response.ok) throw new Error("تعذّر تجهيز ملفات OCR تلقائياً. تحقق من اتصال الإنترنت وحاول مجدداً.");
          await writeFile(item.file, Buffer.from(await response.arrayBuffer()));
        }
      }
      const worker = await createWorker(languages, 1, {
        langPath: tessdata,
        cachePath: path.join(here, ".tesseract-cache"),
        gzip: true
      });
      await worker.setParameters({ preserve_interword_spaces: "1" });
      return worker;
    })().catch((error) => { workerPromise = null; throw error; });
  }
  return workerPromise;
}

function cleanText(value) {
  return String(value || "").replace(/\u0000/g, "").replace(/[ \t]+\n/g, "\n").trim();
}

async function extractPdfPages(buffer, { ocr = "auto", languages = "ara+eng", onProgress = () => {} } = {}) {
  const pdf = await getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, disableFontFace: true }).promise;
  if (pdf.numPages > 500) throw new Error("PDF exceeds the 500-page safety limit.");
  const pages = [];
  let worker = null;
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const nativeText = cleanText(content.items.map((item) => item.str + (item.hasEOL ? "\n" : " ")).join(""));
      let text = nativeText;
      let method = "text";
      if ((ocr === "always" || (ocr === "auto" && nativeText.replace(/\s/g, "").length < 18))) {
        if (!worker) worker = await getOcrWorker(languages);
        const viewport = page.getViewport({ scale: 1.65 });
        const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        const context = canvas.getContext("2d");
        await page.render({ canvasContext: context, viewport }).promise;
        const result = await worker.recognize(canvas.toBuffer("image/png"));
        const recognized = cleanText(result.data.text);
        if (recognized.length > nativeText.length) {
          text = recognized;
          method = "ocr";
        }
      }
      pages.push({ page: pageNumber, text, method });
      onProgress({ page: pageNumber, total: pdf.numPages, method });
      page.cleanup();
    }
  } finally {
    await pdf.destroy();
  }
  return pages;
}

export async function convertPdf(buffer, format, options = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8 || buffer.subarray(0, 5).toString() !== "%PDF-") {
    throw new Error("The uploaded file is not a valid PDF.");
  }
  if (!["docx", "txt"].includes(format)) throw new Error("Supported PDF output formats are DOCX and TXT.");
  const pages = await extractPdfPages(buffer, options);
  const text = pages.map((page) => page.text || "").join("\n\n");
  if (!text.trim()) throw new Error("No readable text was found. Try OCR with Arabic and English language data installed.");
  if (format === "txt") return { buffer: Buffer.from(pages.map((page) => "----- Page " + page.page + " · " + page.method.toUpperCase() + " -----\n" + page.text).join("\n\n"), "utf8"), contentType: "text/plain; charset=utf-8", extension: "txt", pages };
  const children = [];
  pages.forEach((page, index) => {
    children.push(new Paragraph({ text: "Page " + page.page + (page.method === "ocr" ? " · OCR" : ""), heading: HeadingLevel.HEADING_2, bidirectional: true }));
    const lines = (page.text || "").split(/\n+/).map((line) => line.trim()).filter(Boolean);
    if (!lines.length) children.push(new Paragraph({ text: "" }));
    for (const line of lines) children.push(new Paragraph({ children: [new TextRun({ text: line, rightToLeft: /[\u0600-\u06FF]/.test(line) })], bidirectional: /[\u0600-\u06FF]/.test(line), spacing: { after: 100 } }));
    if (index < pages.length - 1) children.push(new Paragraph({ children: [new TextRun({ text: "", break: 1 })], pageBreakBefore: true }));
  });
  const document = new Document({ sections: [{ properties: {}, children }] });
  const output = await Packer.toBuffer(document);
  return { buffer: output, contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", extension: "docx", pages };
}
