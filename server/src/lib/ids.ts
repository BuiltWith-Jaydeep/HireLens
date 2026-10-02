// Ids for NEW rows: a readable prefix + a random, unguessable tail
// (e.g. "job-9f3k2x7q1mz0"). Seeded rows keep the mock's ids (job-1, co-1…).
// The database never generates ids, so every insert gets one from here.
import { randomBytes } from "node:crypto";

/** One prefix per table, matching the mock's style. */
export const ID_PREFIX = {
  user: "u",
  company: "co",
  resume: "res",
  accessRequest: "req",
  verificationCode: "code",
  auditLog: "audit",
  emailLog: "mail",
  industry: "ind",
  template: "tpl",
  job: "job",
  application: "app",
  stageEvent: "evt",
  evaluation: "ev",
  examImport: "exi",
  examResult: "exr",
  notification: "n",
} as const;

export type IdKind = keyof typeof ID_PREFIX;

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
const TAIL_LENGTH = 14; // 36^14 ≈ 2^72 — collisions are not a practical concern

/** A fresh id such as `job-9f3k2x7q1mz0ab`. */
export function newId(kind: IdKind): string {
  const bytes = randomBytes(TAIL_LENGTH);
  let tail = "";
  // 256 % 36 = 4, so values 252–255 would skew the first 4 letters; skip them.
  for (let i = 0; tail.length < TAIL_LENGTH; i++) {
    const b = i < bytes.length ? bytes[i]! : randomBytes(1)[0]!;
    if (b < 252) tail += ALPHABET[b % 36];
  }
  return `${ID_PREFIX[kind]}-${tail}`;
}
