// The fake server's auth: the in-app mock bodies of the adapters that moved to
// HTTP in phases.md B5 (login, account status, invited setup, the hidden
// gate). The MSW handlers call these; the real rules live in server/src and
// are tested there with Supertest. These keep the client tests running
// without a server, on the same in-memory tables as the rest of the fake server.
//
// Passwords: accounts created in a test must use their exact password; seeded
// demo accounts accept any password of 6+ characters.

import type { User } from "@shared/types";
import { ApiError } from "../../lib/api/client";
import {
  audit,
  consumeCode,
  cooldownEnd,
  findCompany,
  isoIn,
  issueCode,
  latestSignupRequest,
  ms,
  publicUser,
  resendWait,
  superAdmins,
  sweepExpired,
} from "./internal";
import { db, nextId } from "./store";
import type { AccountStatus } from "../../lib/api/users";
import { formatDateTime } from "../../lib/utils/format";
import { passwordProblem } from "@shared/validation/auth";

/** Older demo emails still accepted by the fake login. */
const DEMO_ALIASES: Record<string, string> = {
  "recruiter@hirelens.com": "u-rec-1",
  "recruiter@example.com": "u-rec-1",
  "admin@hirelens.com": "u-admin-1",
  "admin@example.com": "u-admin-1",
  "candidate@hirelens.com": "u-cand-1",
  "candidate@example.com": "u-cand-1",
  "user@example.com": "u-cand-1",
};

const invalid = () => new ApiError("Invalid credentials.", 401, "Check your email and password, then try again.");

// ----------------------------------------------------------------- login ---

/** Refuse a login with a message that says exactly what to do next. */
function refuseForStatus(user: User): void {
  const company = findCompany(user.companyId);
  const req = latestSignupRequest(user.id);

  if (user.status === "pending") {
    if (req?.status === "unverified") {
      tryIssue(user, "verify-email");
      throw new ApiError(
        "Verify your email to finish signing up.",
        403,
        `We've sent a 6-digit code to ${user.email}.`,
        { code: "verify-email", data: { email: user.email } }
      );
    }
    throw new ApiError(
      user.role === "admin"
        ? `Your company registration for ${company?.name ?? "your company"} is waiting for HireLens review.`
        : `Your request to join ${company?.name ?? "the company"} is waiting for its admin's approval.`,
      403,
      "You'll get an email as soon as it's decided — then log in here.",
      { code: "pending-approval" }
    );
  }

  if (user.status === "rejected") {
    const until = cooldownEnd(req?.reviewedAt ?? user.createdAt);
    throw new ApiError(
      `Your ${user.role === "admin" ? "company registration" : "request to join"}${company ? ` ${company.name}` : ""} was not approved.${req?.rejectionReason ? ` Reason: ${req.rejectionReason}` : ""}`,
      403,
      until > Date.now()
        ? `You can apply again after ${formatDateTime(new Date(until).toISOString())}.`
        : "You can sign up again now.",
      { code: "request-rejected" }
    );
  }

  if (user.status === "disabled") {
    throw new ApiError(
      "This account has been disabled, so you can't log in.",
      403,
      user.role === "candidate" ? "Contact HireLens support to have it re-enabled." : "Contact your company's HireLens admin to have it re-enabled."
    );
  }

  if ((user.role === "admin" || user.role === "recruiter") && company?.status === "disabled") {
    throw new ApiError(
      `${company.name}'s HireLens account is disabled, so its team can't log in.`,
      403,
      "Your company's admin can contact HireLens support.",
      { code: "company-disabled" }
    );
  }
}

/** Send a code if the cooldown allows; a code already on its way is fine. */
function tryIssue(user: User, purpose: "verify-email" | "account-setup") {
  if (resendWait(user.id, purpose) === 0) issueCode(user, purpose);
}

/** POST /api/auth/login */
export function fakeSignIn(email: string, password: string): User {
  sweepExpired();
  const norm = String(email).trim().toLowerCase();
  const aliasId = DEMO_ALIASES[norm];
  const user = db.users.find((u) => !u.deletedAt && (aliasId ? u.id === aliasId : u.email.toLowerCase() === norm));
  // The super-admin never logs in here: same answer as a wrong password.
  if (!user || user.role === "superadmin") throw invalid();

  const stored = db.passwords[user.id];
  if (stored != null ? password !== stored : String(password).length < 6) throw invalid();

  // Checked only after the password matched, so an account's state never
  // leaks to a bad guess (UML 3.2.2).
  refuseForStatus(user);

  // An invited recruiter proves their email and picks a password first.
  if (user.status === "invited") {
    const ticket = nextId("setup");
    db.setupTickets[ticket] = { userId: user.id, expiresAt: isoIn(ms.minutes(30)) };
    tryIssue(user, "account-setup");
    throw new ApiError(
      "Finish setting up your account.",
      403,
      `We've sent a 6-digit code to ${user.email}. Enter it and choose your own password.`,
      { code: "setup-account", data: { email: user.email, ticket } }
    );
  }

  if (!user.emailVerifiedAt) {
    tryIssue(user, "verify-email");
    throw new ApiError(
      "Verify your email before logging in.",
      403,
      `We've sent a 6-digit code to ${user.email}.`,
      { code: "verify-email", data: { email: user.email } }
    );
  }

  return publicUser(user);
}

/** GET /api/auth/me — the live row of the signed-in user. */
export function fakeCurrentUser(userId: string): User {
  const user = db.users.find((u) => u.id === userId && !u.deletedAt);
  if (!user) throw new ApiError("Please sign in to continue.", 401, "Sign in and try again.");
  return publicUser(user);
}

// --------------------------------------------------------- account status ---

/** GET /api/me/account-status — is this account still allowed in? */
export function fakeAccountStatus(userId: string): AccountStatus {
  const user = db.users.find((u) => u.id === userId);
  if (!user) return "missing";
  if (user.deletedAt) return "deleted";
  if ((user.role === "admin" || user.role === "recruiter") && findCompany(user.companyId)?.status === "disabled") {
    return "company-disabled";
  }
  return user.status;
}

// ------------------------------------------------ invited first-login setup ---

function ticketUser(ticket: string): User {
  const t = db.setupTickets[ticket];
  const user = t && db.users.find((u) => u.id === t.userId && !u.deletedAt);
  if (!t || !user || +new Date(t.expiresAt) < Date.now() || user.status !== "invited") {
    throw new ApiError("This setup link has expired.", 400, "Log in again with your temporary password to get a new code.");
  }
  return user;
}

/** POST /api/auth/setup/resend */
export function fakeResendSetupCode(ticket: string): { resendIn: number } {
  issueCode(ticketUser(ticket), "account-setup");
  return { resendIn: db.settings.otpResendSeconds };
}

/** POST /api/auth/setup */
export function fakeCompleteSetup(input: { ticket: string; code: string; password: string }): User {
  const user = ticketUser(input.ticket);
  const problem = passwordProblem(input.password);
  if (problem) throw new ApiError(`That password is too weak. ${problem}`, 400, "Choose a stronger password.");
  if (input.password === db.passwords[user.id]) {
    throw new ApiError("Choose a new password — not the temporary one.", 400, "Pick something only you know.");
  }
  consumeCode(user, "account-setup", input.code);
  db.passwords[user.id] = input.password;
  user.status = "active";
  user.emailVerifiedAt = new Date().toISOString();
  delete db.setupTickets[input.ticket];
  audit(user, {
    companyId: user.companyId ?? null,
    action: "user.setup-completed",
    targetType: "user",
    targetId: user.id,
    summary: `${user.name} verified ${user.email} and set their own password.`,
  });
  return publicUser(user);
}

// --------------------------------------------------- hidden super-admin ---

/** The passphrase the fake gate accepts. null = no hash configured: it never opens. */
let gatePassphrase: string | null = null;

export function setFakeGatePassphrase(passphrase: string | null) {
  gatePassphrase = passphrase;
}

/** POST /api/auth/superadmin — every failure looks the same, and after
 *  `superadminMaxAttempts` failures the gate stays shut for
 *  `superadminLockMinutes`, even for the right passphrase. */
export function fakeUnlockSuperAdmin(passphrase: string): User {
  const gate = db.superadminGate;
  const nope = () => new ApiError("Not available.", 401);
  if (gate.lockedUntil && +new Date(gate.lockedUntil) > Date.now()) throw nope();

  const ok = gatePassphrase !== null && passphrase === gatePassphrase;
  const user = superAdmins()[0];
  if (!ok || !user) {
    gate.failures += 1;
    if (gate.failures >= db.settings.superadminMaxAttempts) {
      gate.lockedUntil = isoIn(ms.minutes(db.settings.superadminLockMinutes));
      gate.failures = 0;
    }
    throw nope();
  }
  gate.failures = 0;
  gate.lockedUntil = null;
  audit(user, { companyId: null, action: "superadmin.login", targetType: "session", targetId: user.id, summary: "Opened the super-admin panel." });
  return publicUser(user);
}

// ------------------------------------------------ passwords (phases.md B17) ---

/** The account that may reset its password by email: one that can log in. */
function resettable(email: string): User | undefined {
  const norm = String(email).trim().toLowerCase();
  const user = db.users.find((u) => !u.deletedAt && u.email.toLowerCase() === norm);
  if (!user || user.role === "superadmin" || user.status !== "active" || !user.emailVerifiedAt) return undefined;
  if (user.companyId && findCompany(user.companyId)?.status === "disabled") return undefined;
  return user;
}

/** POST /api/auth/forgot-password — the same answer for every email. */
export function fakeRequestPasswordReset(email: string): { resendIn: number } {
  const user = resettable(email);
  if (user) {
    try {
      issueCode(user, "password-reset");
    } catch (err) {
      // A code already on its way is fine: the answer stays the same.
      if (!(err instanceof ApiError && err.status === 429)) throw err;
    }
  }
  return { resendIn: db.settings.otpResendSeconds };
}

const wrongResetCode = () =>
  new ApiError("That code isn't right, or it has expired.", 400, "Check the latest email, or go back and ask for a new code.");

/** POST /api/auth/reset-password — nobody is signed in by it. */
export function fakeResetPassword(input: { email: string; code: string; password: string }): { reset: true } {
  const problem = passwordProblem(input.password);
  if (problem) throw new ApiError(`That password is too weak. ${problem}`, 400, "Choose a stronger password.");
  const user = resettable(input.email);
  if (!user) throw wrongResetCode();
  if (input.password === db.passwords[user.id]) {
    throw new ApiError("That is your current password.", 400, "Choose a new one, or go back and log in with it.");
  }
  try {
    consumeCode(user, "password-reset", input.code);
  } catch (err) {
    if (err instanceof ApiError) throw wrongResetCode();
    throw err;
  }
  db.passwords[user.id] = input.password;
  return { reset: true };
}

/** POST /api/me/password — the current password plus a new one. */
export function fakeChangePassword(userId: string, input: { currentPassword: string; newPassword: string }): User {
  const user = db.users.find((u) => u.id === userId && !u.deletedAt);
  if (!user || user.role === "superadmin") throw new ApiError("You don't have access to this.", 403, "Go back to your dashboard.");
  const stored = db.passwords[user.id];
  if (stored != null ? input.currentPassword !== stored : String(input.currentPassword).length < 6) {
    throw new ApiError("Your current password isn't right.", 400, "Type the password you log in with today.");
  }
  const problem = passwordProblem(input.newPassword);
  if (problem) throw new ApiError(`That password is too weak. ${problem}`, 400, "Choose a stronger password.");
  if (input.newPassword === input.currentPassword) throw new ApiError("That is your current password.", 400, "Choose a different one.");
  db.passwords[user.id] = input.newPassword;
  if (user.role !== "candidate") {
    audit(user, {
      companyId: user.companyId ?? null,
      action: "user.password-changed",
      targetType: "user",
      targetId: user.id,
      summary: `${user.name} changed their own password.`,
    });
  }
  return publicUser(user);
}
