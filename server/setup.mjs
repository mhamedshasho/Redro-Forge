import { randomBytes, generateKeyPairSync, createPrivateKey, createPublicKey, sign, randomUUID } from "node:crypto";
import { readFile, writeFile, copyFile, access } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const exists = async (file) => { try { await access(file); return true; } catch { return false; } };
if (!(await exists(".env"))) await copyFile(".env.example", ".env");
let envText = await readFile(".env", "utf8");
const get = (key) => envText.split(/\r?\n/).find((line) => line.startsWith(key + "="))?.slice(key.length + 1) || "";
const set = (key, value) => {
  const line = key + "=" + value;
  const pattern = new RegExp("^" + key + "=.*$", "m");
  envText = pattern.test(envText) ? envText.replace(pattern, line) : envText.trimEnd() + "\n" + line + "\n";
};
let privateKey;
if (await exists("./license-private.pem")) {
  privateKey = createPrivateKey(await readFile("./license-private.pem"));
} else {
  const pair = generateKeyPairSync("ed25519");
  privateKey = pair.privateKey;
  await writeFile("./license-private.pem", privateKey.export({ type: "pkcs8", format: "pem" }), { flag: "wx", mode: 0o600 });
}
const publicKey = createPublicKey(privateKey).export({ type: "spki", format: "der" }).toString("base64");
set("FORGE_LICENSE_PUBLIC_KEY", publicKey);
if (!get("FORGE_ACCESS_TOKEN") || get("FORGE_ACCESS_TOKEN").startsWith("replace-")) set("FORGE_ACCESS_TOKEN", randomBytes(32).toString("base64url"));
set("FORGE_LICENSE_PRIVATE_KEY_FILE", "./license-private.pem");
await writeFile(".env", envText, { mode: 0o600 });
const rl = createInterface({ input, output });
const owner = (await rl.question("License owner name: ")).trim();
rl.close();
if (!owner) throw new Error("Owner name is required.");
const issuedAt = new Date();
const payload = {
  version: 1,
  product: "REDRO-FORGE",
  licenseId: randomUUID(),
  licensee: owner,
  issuedAt: issuedAt.toISOString(),
  expiresAt: null,
  features: ["forge", "pdf"]
};
const payloadPart = Buffer.from(JSON.stringify(payload)).toString("base64url");
const signature = sign(null, Buffer.from(payloadPart, "base64url"), privateKey).toString("base64url");
const license = "REDRO-FORGE-LICENSE\n" + payloadPart + "." + signature + "\n";
await writeFile("./license-owner.txt", license, { flag: "w", mode: 0o600 });
await import("./download-ocr-data.mjs");
console.log("\nSetup complete.");
console.log("Owner license: server/license-owner.txt");
console.log("Local access token: copy FORGE_ACCESS_TOKEN from server/.env");
console.log("Owner license key: copy the token line from server/license-owner.txt");
console.log("Optional: add free-tier AI provider API keys to server/.env. Ollama can be used without API keys.");
console.log("Start the local engine with: npm start");
