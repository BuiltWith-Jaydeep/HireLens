// Rate-limit / lockout counters in Postgres (the RateLimit table). Vercel
// functions share no memory, so a counter kept in the process would reset on
// every cold start and never be seen by the next instance.
import type { Request } from "express";
import { RECRUITER_CREATES_PER_HOUR } from "@shared/validation/platform.js";
import { prisma } from "./db.js";
import type { HttpError } from "./errors.js";

export interface LimitRule {
  /** Failures allowed inside one window. Reaching it locks the key. */
  limit: number;
  windowMs: number;
  lockMs: number;
}

const MINUTE = 60_000;

/** phases.md B5: 5 wrong logins for one email in 15 min → locked 15 min. */
export const LOGIN_EMAIL_RULE: LimitRule = { limit: 5, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE };
/** One address guessing across many emails. 60, not 20, since B18 (owner,
 *  2026-10-08): a college lab or an office is one address, and from the third
 *  wrong try on every login from it needs the "not a robot" check anyway. */
export const LOGIN_IP_RULE: LimitRule = { limit: 60, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE };
/** Wrong logins (for one email, or from one address) after which the next try
 *  must carry a Turnstile token (B18, owner decision 2026-10-08). */
export const LOGIN_HUMAN_AFTER = 3;
/** The hidden gate, per address — on top of its own global 3-tries lock. */
export const GATE_IP_RULE: LimitRule = { limit: 10, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE };

/** Uploads asked for by one address without an account (signup) — B6. */
export const UPLOAD_GUEST_RULE: LimitRule = { limit: 20, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE };
/** Uploads asked for by one signed-in user. */
export const UPLOAD_USER_RULE: LimitRule = { limit: 60, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE };

const HOUR = 60 * MINUTE;

// Email abuse (B7, owner decision 2026-10-03). The resend wait in lib/codes.ts
// is per ACCOUNT; a signup restarted with the same address makes a new account,
// so these are counted per INBOX and per address instead.
/** Code emails to one inbox, across every signup, login and resend. */
export const MAIL_HOUR_RULE: LimitRule = { limit: 5, windowMs: HOUR, lockMs: HOUR };
export const MAIL_DAY_RULE: LimitRule = { limit: 10, windowMs: 24 * HOUR, lockMs: 24 * HOUR };
/** Signups started by one address — 50 since B18 (a classroom signs up together). */
export const SIGNUP_IP_RULE: LimitRule = { limit: 50, windowMs: HOUR, lockMs: HOUR };
/** "Send me a code" asked by one address — 100 since B18. */
export const CODE_IP_RULE: LimitRule = { limit: 100, windowMs: HOUR, lockMs: HOUR };

/** Recruiter accounts one admin creates — each sends an email to an address the
 *  admin typed (B9, owner decision 2026-10-03). */
export const RECRUITER_CREATE_RULE: LimitRule = { limit: RECRUITER_CREATES_PER_HOUR, windowMs: HOUR, lockMs: HOUR };

/** Forgot password (B17): reset codes asked by one address. */
export const RESET_IP_RULE: LimitRule = { limit: 10, windowMs: HOUR, lockMs: HOUR };
/** "Send me a reset code" asked for one email — counted for every email, with an
 *  account or without, so the visible refusal says nothing about the email
 *  (audit GA-002). Same numbers as an inbox's own code limits. */
export const RESET_ASK_HOUR_RULE: LimitRule = MAIL_HOUR_RULE;
export const RESET_ASK_DAY_RULE: LimitRule = MAIL_DAY_RULE;
/** Wrong "current password" tries by one signed-in user. */
export const PASSWORD_CHANGE_RULE: LimitRule = { limit: 5, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE };

/** The contact form (Phase 9, owner 2026-11-11): 5 sent by one address an hour, 3 by one
 *  email a day, 200 in all a day. Counted only for a send Cloudflare confirmed. */
export const CONTACT_IP_RULE: LimitRule = { limit: 5, windowMs: HOUR, lockMs: HOUR };
export const CONTACT_EMAIL_RULE: LimitRule = { limit: 3, windowMs: 24 * HOUR, lockMs: 24 * HOUR };
export const CONTACT_ALL_RULE: LimitRule = { limit: 200, windowMs: 24 * HOUR, lockMs: HOUR };

/** Every other public write from one address (B18): entering a code, a reset,
 *  an invited setup, confirming or discarding an upload. Each has its own tighter
 *  rule too; this one only stops a flood — 300, because a classroom is one
 *  address. Signing out is never counted: refusing it would help nobody. */
export const PUBLIC_WRITE_RULE: LimitRule = { limit: 300, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE };

/**
 * The counter's name for an address (audit GE-004). An IPv6 home or phone
 * connection owns a whole /64 and can pick a new address inside it at will, so
 * counting the raw address would give it billions of fresh allowances: IPv6 is
 * counted per /64. An IPv4 address (also when written as ::ffff:1.2.3.4) is
 * counted as itself.
 */
export function network(ip: string): string {
  const bare = ip.split("%")[0]!.toLowerCase();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(bare);
  if (mapped) return mapped[1]!;
  if (!bare.includes(":")) return bare;
  const [head = "", tail] = bare.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(":")}::/64`;
}

export const limitKey = {
  publicWrite: (ip: string) => `public:ip:${network(ip)}`,
  resetIp: (ip: string) => `reset:ip:${network(ip)}`,
  resetAskHour: (email: string) => `reset:ask-hour:${email}`,
  resetAskDay: (email: string) => `reset:ask-day:${email}`,
  passwordChange: (userId: string) => `password:user:${userId}`,
  recruiterCreate: (adminId: string) => `recruiter-create:user:${adminId}`,
  loginEmail: (email: string) => `login:email:${email}`,
  loginIp: (ip: string) => `login:ip:${network(ip)}`,
  gateIp: (ip: string) => `gate:ip:${network(ip)}`,
  uploadIp: (ip: string) => `upload:ip:${network(ip)}`,
  uploadUser: (userId: string) => `upload:user:${userId}`,
  mailHour: (email: string) => `mail:hour:${email}`,
  mailDay: (email: string) => `mail:day:${email}`,
  signupIp: (ip: string) => `signup:ip:${network(ip)}`,
  codeIp: (ip: string) => `code:ip:${network(ip)}`,
  contactIp: (ip: string) => `contact:ip:${network(ip)}`,
  contactEmail: (email: string) => `contact:email:${email}`,
  contactAll: () => "contact:all",
};

/** The caller's address. `trust proxy` is on only behind Vercel (app.ts), so a
 *  hand-written X-Forwarded-For can't pick its own counter. */
export function clientIp(req: Request): string {
  return req.ip ?? req.socket.remoteAddress ?? "unknown";
}

/** When the lock on any of these keys ends, or null if none is locked. */
export async function lockedUntil(keys: string[]): Promise<Date | null> {
  const rows = await prisma.rateLimit.findMany({
    where: { key: { in: keys }, lockedUntil: { gt: new Date() } },
    select: { lockedUntil: true },
  });
  let latest: Date | null = null;
  for (const row of rows) {
    if (row.lockedUntil && (!latest || row.lockedUntil > latest)) latest = row.lockedUntil;
  }
  return latest;
}

/**
 * Count one failure. One atomic statement, so simultaneous requests can't
 * slip past the limit: a stale window restarts at 1, and the failure that
 * reaches the limit locks the key and restarts the count (a limit of 1 locks
 * on the very first one).
 */
export async function recordFailure(key: string, rule: LimitRule): Promise<void> {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - rule.windowMs);
  const lockUntil = new Date(now.getTime() + rule.lockMs);
  await prisma.$executeRaw`
    INSERT INTO "RateLimit" AS r ("key", "count", "windowStart", "lockedUntil", "updatedAt")
    VALUES (${key}, CASE WHEN ${rule.limit}::int <= 1 THEN 0 ELSE 1 END, ${now}::timestamptz,
            CASE WHEN ${rule.limit}::int <= 1 THEN ${lockUntil}::timestamptz ELSE NULL END, ${now}::timestamptz)
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE
        WHEN (CASE WHEN r."windowStart" <= ${staleBefore}::timestamptz THEN 1 ELSE r."count" + 1 END) >= ${rule.limit}::int THEN 0
        WHEN r."windowStart" <= ${staleBefore}::timestamptz THEN 1
        ELSE r."count" + 1 END,
      "windowStart" = CASE
        WHEN r."windowStart" <= ${staleBefore}::timestamptz THEN ${now}::timestamptz
        WHEN r."count" + 1 >= ${rule.limit}::int THEN ${now}::timestamptz
        ELSE r."windowStart" END,
      "lockedUntil" = CASE
        WHEN (CASE WHEN r."windowStart" <= ${staleBefore}::timestamptz THEN 1 ELSE r."count" + 1 END) >= ${rule.limit}::int THEN ${lockUntil}::timestamptz
        ELSE r."lockedUntil" END,
      "updatedAt" = ${now}::timestamptz`;
}

/**
 * Count one try BEFORE it is looked at (B18) — unless the key is locked, when
 * nothing is counted and `counted` is false. One atomic statement: of many
 * tries sent at the same instant only as many as the limit allows get through
 * (counting after the check let every one of them be checked first).
 * `tries` = how many are now counted in this window (the limit itself for the
 * try that just locked the key).
 */
export async function countTry(key: string, rule: LimitRule): Promise<{ counted: boolean; tries: number }> {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - rule.windowMs);
  const lockUntil = new Date(now.getTime() + rule.lockMs);
  const rows = await prisma.$queryRaw<{ count: number; locked: boolean }[]>`
    INSERT INTO "RateLimit" AS r ("key", "count", "windowStart", "lockedUntil", "updatedAt")
    VALUES (${key}, CASE WHEN ${rule.limit}::int <= 1 THEN 0 ELSE 1 END, ${now}::timestamptz,
            CASE WHEN ${rule.limit}::int <= 1 THEN ${lockUntil}::timestamptz ELSE NULL END, ${now}::timestamptz)
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE
        WHEN (CASE WHEN r."windowStart" <= ${staleBefore}::timestamptz THEN 1 ELSE r."count" + 1 END) >= ${rule.limit}::int THEN 0
        WHEN r."windowStart" <= ${staleBefore}::timestamptz THEN 1
        ELSE r."count" + 1 END,
      "windowStart" = CASE
        WHEN r."windowStart" <= ${staleBefore}::timestamptz THEN ${now}::timestamptz
        WHEN r."count" + 1 >= ${rule.limit}::int THEN ${now}::timestamptz
        ELSE r."windowStart" END,
      "lockedUntil" = CASE
        WHEN (CASE WHEN r."windowStart" <= ${staleBefore}::timestamptz THEN 1 ELSE r."count" + 1 END) >= ${rule.limit}::int THEN ${lockUntil}::timestamptz
        ELSE NULL END,
      "updatedAt" = ${now}::timestamptz
    WHERE r."lockedUntil" IS NULL OR r."lockedUntil" <= ${now}::timestamptz
    RETURNING "count", ("lockedUntil" IS NOT NULL AND "lockedUntil" > ${now}::timestamptz) AS "locked"`;
  const row = rows[0];
  if (!row) return { counted: false, tries: rule.limit };
  return { counted: true, tries: row.locked ? rule.limit : row.count };
}

/** Take one counted try back without touching a lock — for a try that was
 *  counted and then turned away before it was looked at. */
export async function uncount(key: string): Promise<void> {
  const now = new Date();
  await prisma.$executeRaw`
    UPDATE "RateLimit" SET "count" = GREATEST("count" - 1, 0), "updatedAt" = ${now}::timestamptz
    WHERE "key" = ${key} AND ("lockedUntil" IS NULL OR "lockedUntil" <= ${now}::timestamptz)`;
}

/**
 * Count one use against each key, or refuse with `tooMany` (429 + Retry-After)
 * when any of them is already used up. Each key is counted by `countTry` — one
 * atomic statement — so a burst sent at the same instant can't all pass a check
 * before the first use locks the key (B18 follow-up, audit GB-001). When one
 * key refuses, the uses already counted on the others are given back.
 */
export async function spend(uses: [key: string, rule: LimitRule][], tooMany: () => HttpError): Promise<void> {
  const tries = await Promise.all(uses.map(([key, rule]) => countTry(key, rule)));
  if (tries.every((t) => t.counted)) return;
  await Promise.all(uses.map(([key, rule], i) => (tries[i]!.counted ? refund(key, rule) : null)));
  const until = await lockedUntil(uses.map(([key]) => key));
  const error = tooMany();
  error.retryAfter = Math.max(1, Math.ceil(((until?.getTime() ?? Date.now() + 1000) - Date.now()) / 1000));
  throw error;
}

/**
 * Give one use back — for an action that was counted by `spend` and then
 * didn't happen. A use that had just locked the key unlocks it again, one
 * short of the limit.
 */
export async function refund(key: string, rule: LimitRule): Promise<void> {
  const now = new Date();
  await prisma.$executeRaw`
    UPDATE "RateLimit" SET
      "count" = CASE WHEN "lockedUntil" > ${now}::timestamptz THEN ${rule.limit - 1}::int ELSE GREATEST("count" - 1, 0) END,
      "lockedUntil" = CASE WHEN "lockedUntil" > ${now}::timestamptz THEN NULL ELSE "lockedUntil" END,
      "updatedAt" = ${now}::timestamptz
    WHERE "key" = ${key}`;
}

/** Forget a key's failures (a successful login). A running lock is left alone. */
export async function clearFailures(key: string): Promise<void> {
  await prisma.rateLimit.updateMany({ where: { key }, data: { count: 0 } });
}
