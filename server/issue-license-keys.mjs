import { generateKeyPairSync } from "node:crypto";
import { writeFile } from "node:fs/promises";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const publicDer = publicKey.export({ type: "spki", format: "der" });
const privatePem = privateKey.export({ type: "pkcs8", format: "pem" });
await writeFile("license-private.pem", privatePem, { flag: "wx", mode: 0o600 });
const encodedPublicKey = publicDer.toString("base64");
console.log("Add this line to server/.env:");
console.log("FORGE_LICENSE_PUBLIC_KEY=" + encodedPublicKey);
console.log("Private key saved to server/license-private.pem. Keep it offline and never commit or share it.");
