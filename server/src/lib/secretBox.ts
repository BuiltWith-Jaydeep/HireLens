// Secrets kept in the database (B15b: the AI keys the super-admin adds) are
// stored sealed with KEYS_SECRET — AES-256-GCM, a fresh nonce each time. A
// sealed value is useless without the server's environment.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { config } from "../config.js";

const keyOf = (secret: string) => createHash("sha256").update(secret).digest();

export const canSeal = (): boolean => config.keysSecret !== null;

/** "v1.<nonce>.<tag>.<data>", each part base64url. Throws when no KEYS_SECRET is set. */
export function seal(plain: string): string {
  if (!config.keysSecret) throw new Error("KEYS_SECRET is not set");
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyOf(config.keysSecret), nonce);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", ...[nonce, cipher.getAuthTag(), data].map((part) => part.toString("base64url"))].join(".");
}

/** The plain value, or null when it can't be read (no secret, another secret, a changed row). */
export function unseal(sealed: string): string | null {
  const [version, nonce, tag, data] = sealed.split(".");
  if (version !== "v1" || !nonce || !tag || !data || !config.keysSecret) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", keyOf(config.keysSecret), Buffer.from(nonce, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
