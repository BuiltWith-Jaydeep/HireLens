// A person's own password (phases.md B17).
//
//   forgot  → a 6-digit code to the account's email (never says whether the
//             email exists); the code plus a new password ends every session.
//   change  → the current password plus a new one; every OTHER session ends.
//
// Only an account that can log in gets a reset code: active, email verified,
// its company not disabled, and never the super-admin (who has no password).
// A waiting, rejected, disabled or invited account gets nothing — an invited
// recruiter asks their admin, everyone else can reset once they may log in.
import bcrypt from "bcryptjs";
import { passwordProblem, type ChangePasswordInput, type ResetPasswordInput } from "@shared/validation/auth.js";
import { companyIsDisabled, findLiveUserByEmail, findUserById, type UserWithCompany } from "../lib/accounts.js";
import { audit } from "../lib/audit.js";
import { checkCode, resendSeconds, tryIssueCode, useCode } from "../lib/codes.js";
import { prisma } from "../lib/db.js";
import { HttpError } from "../lib/errors.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import {
  limitKey,
  lockedUntil,
  PASSWORD_CHANGE_RULE,
  recordFailure,
  RESET_IP_RULE,
  RESET_TRY_RULE,
  spend,
} from "../lib/rateLimit.js";
import type { Actor } from "../middleware/requireAuth.js";

/** The account that may reset its password by email, if there is one. */
async function resettable(email: string): Promise<UserWithCompany | null> {
  const user = await findLiveUserByEmail(email);
  if (!user || user.role === "superadmin" || !user.passwordHash) return null;
  if (user.status !== "active" || !user.emailVerifiedAt || companyIsDisabled(user)) return null;
  return user;
}

/**
 * POST /api/auth/forgot-password — the answer is the same whether or not the
 * email has an account, may reset, or was just sent a code.
 */
export async function requestPasswordReset(email: string, ip: string): Promise<{ resendIn: number }> {
  await spend(
    [[limitKey.resetIp(ip), RESET_IP_RULE]],
    () => new HttpError(429, "Too many password reset requests from this network.", "Wait an hour, then try again.")
  );
  const user = await resettable(email);
  if (user) await tryIssueCode(user, "password-reset");
  return { resendIn: await resendSeconds() };
}

const weak = (problem: string) => new HttpError(400, `That password is too weak. ${problem}`, "Choose a stronger password.");

/** One answer for an unknown email, no code, an expired code and a wrong one —
 *  so a guess learns nothing about the account. */
const wrongCode = () =>
  new HttpError(400, "That code isn't right, or it has expired.", "Check the latest email, or go back and ask for a new code.");

function tooManyTries(until: Date): HttpError {
  const err = new HttpError(429, "Too many wrong tries.", "Wait 15 minutes, then ask for a new code.");
  err.retryAfter = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 1000));
  return err;
}

/** POST /api/auth/reset-password — nobody is signed in by it: the person logs
 *  in with the new password (owner decision 2026-10-08). */
export async function resetPassword(input: ResetPasswordInput): Promise<void> {
  const problem = passwordProblem(input.password);
  if (problem) throw weak(problem);

  // Counted per email whether or not it has an account, so the lock itself
  // never shows which emails exist.
  const tryKey = limitKey.resetTry(input.email);
  const locked = await lockedUntil([tryKey]);
  if (locked) throw tooManyTries(locked);

  const user = await resettable(input.email);
  let codeId: string | null = null;
  if (user) {
    try {
      codeId = await checkCode(user, "password-reset", input.code);
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
    }
  }
  if (!user || !codeId) {
    await recordFailure(tryKey, RESET_TRY_RULE);
    throw wrongCode();
  }

  if (await bcrypt.compare(input.password, user.passwordHash!)) {
    throw new HttpError(400, "That is your current password.", "Choose a new one, or go back and log in with it.");
  }
  const passwordHash = await hashPassword(input.password);
  const checked = codeId;

  // All or nothing: the code is used up, the password changes and every
  // session issued before stops working.
  await prisma.$transaction(async (tx) => {
    if (!(await useCode(tx, checked))) throw wrongCode();
    const changed = await tx.user.updateMany({
      where: { id: user.id, status: "active", deletedAt: null },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    });
    if (changed.count !== 1) throw wrongCode();
    // The person who forgot the password has usually locked the login too.
    await tx.rateLimit.deleteMany({ where: { key: { in: [limitKey.loginEmail(user.email), tryKey] } } });
    // The audit log never holds candidate data (the super-admin reads every row).
    if (user.role !== "candidate") {
      await audit(tx, user, {
        companyId: user.companyId,
        action: "user.password-reset",
        targetType: "user",
        targetId: user.id,
        summary: `${user.name} reset their own password with an email code.`,
      });
    }
  });
}

/**
 * POST /api/me/password — returns the user with the new tokenVersion; the
 * route gives THIS browser a fresh cookie, so only the other sessions end.
 */
export async function changePassword(actor: Actor, input: ChangePasswordInput): Promise<UserWithCompany> {
  const { user } = actor;
  const key = limitKey.passwordChange(user.id);
  const locked = await lockedUntil([key]);
  if (locked) {
    const err = new HttpError(429, "Too many wrong tries.", "Wait 15 minutes, then try again.");
    err.retryAfter = Math.max(1, Math.ceil((locked.getTime() - Date.now()) / 1000));
    throw err;
  }
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    await recordFailure(key, PASSWORD_CHANGE_RULE);
    throw new HttpError(400, "Your current password isn't right.", "Type the password you log in with today.");
  }
  const problem = passwordProblem(input.newPassword);
  if (problem) throw weak(problem);
  if (input.newPassword === input.currentPassword) {
    throw new HttpError(400, "That is your current password.", "Choose a different one.");
  }
  const passwordHash = await hashPassword(input.newPassword);

  await prisma.$transaction(async (tx) => {
    // Claimed on the tokenVersion: two changes at once can't both win.
    const changed = await tx.user.updateMany({
      where: { id: user.id, tokenVersion: user.tokenVersion, status: "active", deletedAt: null },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    });
    if (changed.count !== 1) throw new HttpError(401, "Please sign in to continue.", "Sign in and try again.");
    // A reset code asked for before the change is no longer needed.
    await tx.verificationCode.updateMany({
      where: { userId: user.id, purpose: "password_reset", usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.rateLimit.deleteMany({ where: { key } });
    if (user.role !== "candidate") {
      await audit(tx, user, {
        companyId: user.companyId,
        action: "user.password-changed",
        targetType: "user",
        targetId: user.id,
        summary: `${user.name} changed their own password.`,
      });
    }
  });

  const fresh = await findUserById(user.id);
  if (!fresh) throw new HttpError(401, "Please sign in to continue.", "Sign in and try again.");
  return fresh;
}
