// One-time 6-digit codes (signup-and-approval-flow.md §7). Only a hash is
// stored; the code itself exists in the email and nowhere else.
//
// Rules, all from PlatformSetting: valid for `otpTtlMinutes`, `otpMaxAttempts`
// wrong tries per code, a new one only after `otpResendSeconds`, one active
// code per user and purpose (a new one retires the old).
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { CodePurpose, PlatformSettings } from "@shared/types/index.js";
import { config } from "../config.js";
import type { User } from "../generated/prisma/client.js";
import type { Db } from "./accounts.js";
import { prisma } from "./db.js";
import { assertCodeBudget, sendEmail } from "./email.js";
import { enums } from "./enums.js";
import { HttpError } from "./errors.js";
import { newId } from "./ids.js";
import { limitKey, lockedUntil, MAIL_DAY_RULE, MAIL_HOUR_RULE, spend, type LimitRule } from "./rateLimit.js";
import { getSettings } from "./settings.js";

type CodeUser = Pick<User, "id" | "email" | "name" | "role">;

/** Keyed with the server's secret and the row's id, so a leaked table can't be
 *  matched against the million possible codes without the secret. */
function hashCode(codeId: string, code: string): string {
  return createHmac("sha256", config.jwtSecret).update(`${codeId}:${code}`).digest("hex");
}

function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

function activeCode(userId: string, purpose: CodePurpose) {
  return prisma.verificationCode.findFirst({
    where: { userId, purpose: enums.codePurpose.toDb(purpose), usedAt: null },
  });
}

/** What the email of each purpose says. */
function codeEmail(purpose: CodePurpose, code: string, minutes: number, signupHours: number) {
  const once = `The code works for ${minutes} minutes and can be used once.`;
  if (purpose === "verify-email") {
    return {
      kind: "verification-code" as const,
      subject: `Your HireLens code: ${code}`,
      // True for every case that sends this mail: nothing is usable until the
      // code AND the password are entered (audit GA-001 / GA-024).
      text: `Enter this code on the verification page, together with your HireLens password, to confirm this email.\n\n${once} If you didn't sign up or ask for it, ignore this email — the code does nothing without the password, nobody can sign in until it is entered, and a signup nobody finishes is deleted within ${signupHours} hours.`,
      cta: { label: "Enter the code", path: "/verify-email" },
    };
  }
  if (purpose === "account-setup") {
    return {
      kind: "account-setup-code" as const,
      subject: `Your HireLens setup code: ${code}`,
      text: `Enter this code to confirm your email and choose your own password.\n\n${once}`,
      cta: { label: "Finish setting up", path: "/setup-account" },
    };
  }
  return {
    kind: "password-reset-code" as const,
    subject: `Your HireLens password reset code: ${code}`,
    text: `Enter this code on the reset page and choose a new password.\n\n${once} If you didn't ask for it, ignore this email — your password stays as it is.`,
    cta: { label: "Reset your password", path: "/forgot-password" },
  };
}

/** Seconds until a new code may be sent (0 = now). */
function secondsLeft(sentAt: Date | undefined, settings: PlatformSettings): number {
  if (!sentAt) return 0;
  const left = settings.otpResendSeconds * 1000 - (Date.now() - sentAt.getTime());
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

function justSent(wait: number): HttpError {
  return new HttpError(
    429,
    `A code was just sent. You can ask for a new one in ${wait} second${wait === 1 ? "" : "s"}.`,
    "Check your inbox (and spam folder) for the last code."
  );
}

const tooManyCodes = () =>
  new HttpError(429, "Too many codes were sent to this email address.", "Wait a while, then ask for a new code.");

const inboxLimits = (email: string): [string, LimitRule][] => [
  [limitKey.mailHour(email), MAIL_HOUR_RULE],
  [limitKey.mailDay(email), MAIL_DAY_RULE],
];

/**
 * Refuses when this inbox has had its share of codes, or no email can go out
 * at all. A signup asks BEFORE it creates anything, so a flood leaves no rows.
 */
export async function assertCanEmailCode(email: string): Promise<void> {
  const until = await lockedUntil(inboxLimits(email).map(([key]) => key));
  if (until) {
    const error = tooManyCodes();
    error.retryAfter = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 1000));
    throw error;
  }
  await assertCodeBudget();
}

/**
 * Issue (and email) a new code, retiring any older one. Refused while the
 * resend wait runs, and once the inbox has had its share for the hour or the
 * day — so nobody can flood an inbox, however many signups they restart.
 */
export async function issueCode(user: CodeUser, purpose: CodePurpose): Promise<void> {
  const settings = await getSettings();
  const wait = secondsLeft((await activeCode(user.id, purpose))?.sentAt, settings);
  if (wait > 0) throw justSent(wait);
  await assertCodeBudget();
  await spend(inboxLimits(user.email), tooManyCodes);

  const id = newId("verificationCode");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const now = new Date();
  const dbPurpose = enums.codePurpose.toDb(purpose);
  try {
    await prisma.$transaction(async (tx) => {
      // One at a time per person (B18): two requests at the same moment both saw
      // "no recent code" above, and the second retired the first one's code and
      // sent another. With the person's row locked, the second finds the code
      // the first just wrote and is told to wait.
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE`;
      const newest = await tx.verificationCode.findFirst({
        where: { userId: user.id, purpose: dbPurpose, usedAt: null },
        select: { sentAt: true },
      });
      const stillWaiting = secondsLeft(newest?.sentAt, settings);
      if (stillWaiting > 0) throw justSent(stillWaiting);
      await tx.verificationCode.updateMany({
        where: { userId: user.id, purpose: dbPurpose, usedAt: null },
        data: { usedAt: now },
      });
      await tx.verificationCode.create({
        data: {
          id,
          userId: user.id,
          email: user.email,
          purpose: dbPurpose,
          codeHash: hashCode(id, code),
          sentAt: now,
          expiresAt: new Date(now.getTime() + settings.otpTtlMinutes * 60_000),
        },
      });
      await sendEmail(tx, {
        to: user.email,
        audience: user.role === "candidate" ? "candidate" : user.role === "recruiter" ? "recruiter" : "admin",
        name: user.name.split(" ")[0] ?? user.name,
        code,
        ...codeEmail(purpose, code, settings.otpTtlMinutes, settings.unverifiedTtlHours),
      });
    });
  } catch (err) {
    // Two "send code" requests at once: the unique index lets one through.
    if ((err as { code?: string }).code === "P2002") throw justSent(settings.otpResendSeconds);
    throw err;
  }
  // With EMAIL_MODE=log nothing leaves the server, so local development reads the code here.
  if (config.nodeEnv === "development" && !config.email.send) {
    console.log(`[dev] ${purpose} code for ${user.email}: ${code}`);
  }
}

/** Send a code if the limits allow; a code already on its way (or an inbox
 *  that has had enough for now) is fine — the caller's answer stays the same. */
export async function tryIssueCode(user: CodeUser, purpose: CodePurpose): Promise<void> {
  try {
    await issueCode(user, purpose);
  } catch (err) {
    if (!(err instanceof HttpError && (err.status === 429 || err.status === 503))) throw err;
  }
}

/** How long the caller must wait before asking for another code. */
export async function resendSeconds(): Promise<number> {
  return (await getSettings()).otpResendSeconds;
}

/**
 * Check a code WITHOUT using it up: returns the id of the matching active
 * code, which the caller marks used inside its own transaction (useCode).
 * A wrong code counts towards the attempt limit.
 */
export async function checkCode(user: CodeUser, purpose: CodePurpose, entered: string): Promise<string> {
  const settings = await getSettings();
  const code = await activeCode(user.id, purpose);
  if (!code) throw new HttpError(400, "There's no active code for this email.", "Ask for a new code.");
  if (code.expiresAt.getTime() < Date.now()) {
    throw new HttpError(400, "This code has expired.", "Ask for a new code — each code works for a few minutes.");
  }
  const tooMany = () => new HttpError(429, "Too many wrong tries for this code.", "Ask for a new code.");
  // Counted BEFORE the code is compared (B18), in one atomic statement: of many
  // guesses sent at the same instant only `otpMaxAttempts` are ever compared.
  // (Counting after the comparison let every one of them be compared first.)
  const counted = await prisma.verificationCode.updateMany({
    where: { id: code.id, attempts: { lt: settings.otpMaxAttempts } },
    data: { attempts: { increment: 1 } },
  });
  if (counted.count === 0) throw tooMany();
  if (sameHash(code.codeHash, hashCode(code.id, entered))) return code.id;
  const left = settings.otpMaxAttempts - (code.attempts + 1);
  throw new HttpError(
    400,
    "That code isn't right.",
    left > 0 ? `Check the latest email and try again (${left} ${left === 1 ? "try" : "tries"} left).` : "Ask for a new code."
  );
}

/** Use a checked code up. False when another request used it first. */
export async function useCode(db: Db, codeId: string): Promise<boolean> {
  const used = await db.verificationCode.updateMany({ where: { id: codeId, usedAt: null }, data: { usedAt: new Date() } });
  return used.count === 1;
}
