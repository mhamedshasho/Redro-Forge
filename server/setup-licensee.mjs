import { randomBytes } from "node:crypto";
import { readFile, writeFile, copyFile, access } from "node:fs/promises";

const args = Object.fromEntries(process.argv.slice(2).map((value) => {
  const match = value.match(/^--([^=]+)=(.*)$/);
  return match ? [match[1], match[2]] : [];
}).filter((entry) => entry.length === 2));
const publicKey = String(args["public-key"] || process.env.FORGE_LICENSE_PUBLIC_KEY || "").trim();
if (!publicKey) throw new Error("Pass the issuer public key: npm run setup:licensee -- --public-key=BASE64_PUBLIC_KEY");
const exists = async (file) => { try { await access(file); return true; } catch { return false; } };
if (!(await exists(".env"))) await copyFile(".env.example", ".env");
let envText = await readFile(".env", "utf8");
const set = (key, value) => {
  const line = key + "=" + value;
  const pattern = new RegExp("^" + key + "=.*$", "m");
  envText = pattern.test(envText) ? envText.replace(pattern, line) : envText.trimEnd() + "\n" + line + "\n";
};
set("FORGE_LICENSE_PUBLIC_KEY", publicKey);
if (!envText.match(/^FORGE_ACCESS_TOKEN=(.+)$/m)?.[1] || envText.match(/^FORGE_ACCESS_TOKEN=(.*)$/m)?.[1].startsWith("replace-")) {
  set("FORGE_ACCESS_TOKEN", randomBytes(32).toString("base64url"));
}
await writeFile(".env", envText, { mode: 0o600 });
await import("./download-ocr-data.mjs");
console.log("\nLicensee setup complete. The issuer public key is configured; no private signing key was created here.");
console.log("Add optional free-tier AI API keys to .env if you want to use the Forge AI features.");
console.log("Paste your local FORGE_ACCESS_TOKEN and the license file you received into the app.");
console.log("Start with: npm start");
