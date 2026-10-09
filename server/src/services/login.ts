// POST /api/auth/login — the rules of signup-and-approval-flow.md §8.1, ported
// from the mock's signInWithPassword (same order, same messages):
//   1. unknown email, the super-admin and a wrong password all get the SAME
//      "Invalid credentials" (and take the same time);
//   2. only after the password matched is the account's state revealed.
import { createHash, randomBytes } from "node:crypto";
import type { LoginInput } from "@shared/validation/auth.js";
import { TEMP_PASSWORD_DAYS } from "@shared/validation/platform.js";
import { companyIsDisabled, findLiveUserByEmail, type UserWithCompany } from "../lib/accounts.js";
import { tryIssueCode } from "../lib/codes.js";
import { prisma } from "../lib/db.js";
import { HttpError } from "../lib/errors.js";
import { verifyPassword } from "../lib/password.js";
import {
  clearFailures,
  countTry,
  limitKey,
  lockedUntil,
  LOGIN_EMAIL_RULE,
  LOGIN_HUMAN_AFTER,
  LOGIN_IP_RULE,
  refund,
  uncount,
} from "../lib/rateLimit.js";
import { getSettings } from "../lib/settings.js";
import { isHuman } from "../lib/turnstile.js";
import { sweepExpired } from "./sweep.js";

const SETUP_TICKET_MINUTES = 30;

/** `needsHuman`: this was the third wrong try (or later), so the form must show
 *  the "not a robot" check before the next one. */
const invalid = (needsHuman = false) =>
  new HttpError(
    401,
    "Invalid credentials.",
    "Check your email and password, then try again.",
    needsHuman ? "human-check" : undefined
  );

const humanCheck = () =>
  new HttpError(
    400,
    "Confirm you're not a robot to log in.",
    "Wait for the check under the password to finish, then press Log In again.",
    "human-check"
  );

function tooManyAttempts(until: Date): HttpError {
  const seconds = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 1000));
  const minutes = Math.ceil(seconds / 60);
  const err = new HttpError(
    429,
    "Too many failed login attempts.",
    `Wait ${minutes} minute${minutes === 1 ? "" : "s"}, then try again.`
  );
  err.retryAfter = seconds;
  return err;
}

/** Dates in messages are written for the people who read them: India. */
const dateTime = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});
export const formatDateTime = (d: Date) => `${dateTime.format(d)} IST`;

/** The user's newest signup request (not company changes). */
export function latestSignupRequest(userId: string) {
  return prisma.accessRequest.findFirst({
    where: { userId, kind: { not: "company_change" } },
    orderBy: { createdAt: "desc" },
  });
}

/** The id a setup ticket is stored under: the hash of the token the browser holds. */
export function setupTicketId(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Refuse a login with a message that says exactly what to do next. */
async function refuseForStatus(user: UserWithCompany): Promise<void> {
  const company = user.company;

  if (user.status === "pending") {
    const req = await latestSignupRequest(user.id);
    if (req?.status === "unverified") {
      await tryIssueCode(user, "verify-email");
      throw new HttpError(
        403,
        "Verify your email to finish signing up.",
        `We've sent a 6-digit code to ${user.email}.`,
        "verify-email",
        { email: user.email }
      );
    }
    throw new HttpError(
      403,
      user.role === "admin"
        ? `Your company registration for ${company?.name ?? "your company"} is waiting for HireLens review.`
        : `Your request to join ${company?.name ?? "the company"} is waiting for its admin's approval.`,
      "You'll get an email as soon as it's decided — then log in here.",
      "pending-approval"
    );
  }

  if (user.status === "rejected") {
    const req = await latestSignupRequest(user.id);
    const { rejectCooldownHours } = await getSettings();
    const until = new Date((req?.reviewedAt ?? user.createdAt).getTime() + rejectCooldownHours * 3_600_000);
    throw new HttpError(
      403,
      `Your ${user.role === "admin" ? "company registration" : "request to join"}${company ? ` ${company.name}` : ""} was not approved.${req?.rejectionReason ? ` Reason: ${req.rejectionReason}` : ""}`,
      until.getTime() > Date.now() ? `You can apply again after ${formatDateTime(until)}.` : "You can sign up again now.",
      "request-rejected"
    );
  }

  if (user.status === "disabled") {
    throw new HttpError(
      403,
      "This account has been disabled, so you can't log in.",
      user.role === "candidate"
        ? "Contact HireLens support to have it re-enabled."
        : "Contact your company's HireLens admin to have it re-enabled."
    );
  }

  if (companyIsDisabled(user)) {
    throw new HttpError(
      403,
      `${company!.name}'s HireLens account is disabled, so its team can't log in.`,
      "Your company's admin can contact HireLens support.",
      "company-disabled"
    );
  }
}

/**
 * Checks the credentials and the account's state. Returns the user who may
 * be signed in; every other outcome is an HttpError.
 */
export async function login(input: LoginInput, ip: string): Promise<UserWithCompany> {
  const emailKey = limitKey.loginEmail(input.email);
  const ipKey = limitKey.loginIp(ip);

  // A locked email or address is refused before the password is even looked at
  // — the right password too, until the lock ends.
  const locked = await lockedUntil([emailKey, ipKey]);
  if (locked) throw tooManyAttempts(locked);
  // Every try is counted BEFORE the password is looked at (B18): of many tries
  // sent at the same instant only as many as the limit allows are ever checked.
  // A right password gives its count back below.
  const [byEmail, byIp] = await Promise.all([countTry(emailKey, LOGIN_EMAIL_RULE), countTry(ipKey, LOGIN_IP_RULE)]);
  if (!byEmail.counted || !byIp.counted) {
    // Locked a moment ago by a try that arrived with this one.
    await Promise.all([byEmail.counted ? uncount(emailKey) : null, byIp.counted ? uncount(ipKey) : null]);
    throw tooManyAttempts((await lockedUntil([emailKey, ipKey])) ?? new Date(Date.now() + LOGIN_EMAIL_RULE.lockMs));
  }
  // After three wrong tries for this email or from this address, every further
  // try must come from a person. Asked before the password is looked at, so the
  // answer says nothing about it — and a try turned away here is not a wrong try.
  if (
    (byEmail.tries > LOGIN_HUMAN_AFTER || byIp.tries > LOGIN_HUMAN_AFTER) &&
    !(await isHuman(input.turnstileToken, ip))
  ) {
    // A try that just hit the limit has locked the key: only `refund` unlocks it.
    await Promise.all([
      byEmail.tries >= LOGIN_EMAIL_RULE.limit ? refund(emailKey, LOGIN_EMAIL_RULE) : uncount(emailKey),
      byIp.tries >= LOGIN_IP_RULE.limit ? refund(ipKey, LOGIN_IP_RULE) : uncount(ipKey),
    ]);
    throw humanCheck();
  }
  // A late cron must never let an expired signup or request log in.
  await sweepExpired();

  const found = await findLiveUserByEmail(input.email);
  // The super-admin never logs in here: the hidden gate is its only door.
  const user = found && found.role !== "superadmin" ? found : null;
  const matches = await verifyPassword(input.password, user?.passwordHash);
  if (!user || !matches) {
    // Counted (above) for unknown emails too, so the lockout never shows which exist.
    throw invalid(byEmail.tries >= LOGIN_HUMAN_AFTER || byIp.tries >= LOGIN_HUMAN_AFTER);
  }
  // The password was right: this try is not a failure, and the email's earlier ones are forgotten.
  await Promise.all([refund(emailKey, LOGIN_EMAIL_RULE), refund(ipKey, LOGIN_IP_RULE)]);
  await clearFailures(emailKey);

  // Checked only after the password matched, so an account's state never
  // leaks to a bad guess.
  await refuseForStatus(user);

  // An invited recruiter proves their email and picks a password first.
  if (user.status === "invited") {
    // A temporary password nobody used in time is dead: the admin issues a new one.
    const issued = user.tempPasswordIssuedAt;
    if (issued && Date.now() - issued.getTime() > TEMP_PASSWORD_DAYS * 86_400_000) {
      throw new HttpError(
        403,
        "Your temporary password has expired.",
        "Ask your company's HireLens admin to reset your password — you'll get a new temporary one."
      );
    }
    const token = randomBytes(32).toString("hex");
    const now = new Date();
    await prisma.setupTicket.create({
      data: {
        id: setupTicketId(token),
        userId: user.id,
        createdAt: now,
        expiresAt: new Date(now.getTime() + SETUP_TICKET_MINUTES * 60_000),
      },
    });
    await tryIssueCode(user, "account-setup");
    throw new HttpError(
      403,
      "Finish setting up your account.",
      `We've sent a 6-digit code to ${user.email}. Enter it and choose your own password.`,
      "setup-account",
      { email: user.email, ticket: token }
    );
  }

  if (!user.emailVerifiedAt) {
    await tryIssueCode(user, "verify-email");
    throw new HttpError(
      403,
      "Verify your email before logging in.",
      `We've sent a 6-digit code to ${user.email}.`,
      "verify-email",
      { email: user.email }
    );
  }

  return user;
}
