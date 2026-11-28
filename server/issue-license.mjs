import { readFile, writeFile } from "node:fs/promises";
import { createPrivateKey, sign, randomUUID } from "node:crypto";

const args = Object.fromEntries(process.argv.slice(2).map((value) => {
  const match = value.match(/^--([^=]+)=(.*)$/);
  return match ? [match[1], match[2]] : [value.replace(/^--/, ""), "true"];
}));
const licensee = String(args.licensee || "").trim();
if (!licensee) {
  console.error('Usage: npm run license:issue -- --licensee="Name" [--days=365] [--features=forge,pdf]');
  process.exit(1);
}
const privatePath = process.env.FORGE_LICENSE_PRIVATE_KEY_FILE || "./license-private.pem";
const privateKey = createPrivateKey(await readFile(privatePath));
const days = args.days === "never" ? null : Math.max(1, Math.min(Number(args.days || 365), 3650));
const issuedAt = new Date();
const payload = {
  version: 1,
  product: "REDRO-FORGE",
  licenseId: randomUUID(),
  licensee,
  issuedAt: issuedAt.toISOString(),
  expiresAt: days === null ? null : new Date(issuedAt.getTime() + days * 86400000).toISOString(),
  features: String(args.features || "forge,pdf").split(",").map((x) => x.trim()).filter(Boolean)
};
const payloadPart = Buffer.from(JSON.stringify(payload)).toString("base64url");
const signature = sign(null, Buffer.from(payloadPart, "base64url"), privateKey).toString("base64url");
const token = payloadPart + "." + signature;
const output = "REDRO-FORGE-LICENSE\n" + token + "\n";
const safeName = licensee.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40) || "license";
await writeFile("license-" + safeName + ".txt", output, { flag: "wx", mode: 0o600 });
console.log("License created: license-" + safeName + ".txt");
console.log("Licensee: " + licensee);
console.log("Features: " + payload.features.join(", "));
console.log("Expires: " + (payload.expiresAt || "never"));
