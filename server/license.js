import { createPublicKey, verify } from "node:crypto";

export function verifyLicenseToken(token, encodedPublicKey) {
  if (!token || typeof token !== "string" || !encodedPublicKey) return { valid: false, reason: "License verification is not configured." };
  const parts = token.split(".");
  if (parts.length !== 2) return { valid: false, reason: "Invalid license format." };
  try {
    const payloadBytes = Buffer.from(parts[0], "base64url");
    const signature = Buffer.from(parts[1], "base64url");
    const publicKey = createPublicKey({ key: Buffer.from(encodedPublicKey, "base64"), format: "der", type: "spki" });
    if (!verify(null, payloadBytes, publicKey, signature)) return { valid: false, reason: "License signature is invalid." };
    const payload = JSON.parse(payloadBytes.toString("utf8"));
    if (payload.product !== "REDRO-FORGE" || payload.version !== 1) return { valid: false, reason: "License is for a different product." };
    if (!payload.licenseId || !payload.licensee || !Array.isArray(payload.features)) return { valid: false, reason: "License payload is incomplete." };
    if (payload.expiresAt && Date.now() > Date.parse(payload.expiresAt)) return { valid: false, reason: "License has expired." };
    if (payload.revoked === true) return { valid: false, reason: "License is revoked." };
    return { valid: true, license: payload };
  } catch {
    return { valid: false, reason: "License could not be verified." };
  }
}
