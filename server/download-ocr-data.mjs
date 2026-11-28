import { mkdir, access, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const directory = path.join(here, "tessdata");
await mkdir(directory, { recursive: true });
for (const language of ["eng", "ara"]) {
  const target = path.join(directory, language + ".traineddata.gz");
  try { await access(target); console.log(language + " already installed"); continue; } catch {}
  const url = "https://github.com/tesseract-ocr/tessdata_fast/raw/refs/heads/main/" + language + ".traineddata.gz";
  const response = await fetch(url);
  if (!response.ok) throw new Error("Failed to download " + language + " OCR data: " + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  await writeFile(target, bytes);
  console.log("Installed " + language + " OCR data (" + Math.round(bytes.length / 1024) + " KB)");
}
