// Password hashing (bcryptjs — pure JS, so it runs the same on bun and on
// Vercel's Node runtime).
import bcrypt from "bcryptjs";

/** bcrypt cost (phases.md B5). */
export const BCRYPT_COST = 12;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

let dummyHash: Promise<string> | undefined;

/**
 * True when `password` matches `hash`. With no hash (unknown email, the
 * super-admin) it still does one full bcrypt comparison against a throw-away
 * hash, so "no such account" takes as long as "wrong password".
 */
export async function verifyPassword(password: string, hash: string | null | undefined): Promise<boolean> {
  if (!hash) {
    dummyHash ??= bcrypt.hash("no-such-account", BCRYPT_COST);
    await bcrypt.compare(password, await dummyHash);
    return false;
  }
  return bcrypt.compare(password, hash);
}
