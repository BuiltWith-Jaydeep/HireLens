// Email verification (signup-and-approval-flow.md §7) — ported from the mock's
// sendVerificationCode / verifyEmail.
//
// The code AND the account's password are both required (audit GA-001).
//
//   candidate, or an existing user who had to re-verify → signed in
//   company or recruiter signup → the request becomes PENDING and its
//   reviewers are told (in-app + email)
import { createHash, randomBytes } from "node:crypto";
import type { UserWithCompany } from "../lib/accounts.js";
import { findLiveUserByEmail, findUserById } from "../lib/accounts.js";
import { audit } from "../lib/audit.js";
import { runInBackground } from "../lib/background.js";
import { checkCode, resendSeconds, tryIssueCode, useCode } from "../lib/codes.js";
import { prisma } from "../lib/db.js";
import { sendEmail } from "../lib/email.js";
import { HttpError } from "../lib/errors.js";
import { notify } from "../lib/notify.js";
import { verifyPassword } from "../lib/password.js";
import { CODE_IP_RULE, limitKey, spend } from "../lib/rateLimit.js";
import { getSettings } from "../lib/settings.js";
import { formatDateTime, latestSignupRequest } from "./login.js";
import { embedResume } from "./embeddings.js";
import { scoreStoredResume } from "./scoring.js";
import { sweepExpired } from "./sweep.js";

const first = (name: string) => name.split(" ")[0] ?? name;

/** The account that may still prove this email, if there is one. */
async function needsVerification(email: string): Promise<UserWithCompany | null> {
  const user = await findLiveUserByEmail(email);
  if (!user || user.role === "superadmin" || user.status === "invited" || user.emailVerifiedAt) return null;
  if (user.status === "active") return user;
  if (user.status === "pending" && (await latestSignupRequest(user.id))?.status === "unverified") return user;
  return null;
}

/**
 * POST /api/auth/verify-email/send — (re)send a code. The answer is the same
 * whether or not the email exists, is already verified, or has just been sent
 * a code: nothing here tells an account from thin air.
 */
export async function sendVerificationCode(email: string, ip: string): Promise<{ resendIn: number }> {
  await spend(
    [[limitKey.codeIp(ip), CODE_IP_RULE]],
    () => new HttpError(429, "Too many code requests from this network.", "Wait an hour, then try again.")
  );
  await sweepExpired();
  const user = await needsVerification(email);
  if (user) await tryIssueCode(user, "verify-email");
  return { resendIn: await resendSeconds() };
}

export type VerifyResult =
  | { outcome: "signed-in"; user: UserWithCompany }
  | {
      outcome: "awaiting-approval";
      reviewer: "hirelens" | "company-admin";
      companyName: string;
      companyPending?: boolean;
      /** BUG-007: a one-time token for POST /auth/request-status. Only its hash is stored. */
      ticket: string;
    };

/** The id a status ticket is stored under: the hash of the token the browser holds. */
export function statusTicketId(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}


/** The one answer for every way this step can fail (audit GA-018): an unknown
 *  email, an account with nothing to verify, no live code, an expired, wrong or
 *  used-up code, a wrong password — nobody learns which. */
const notRight = () =>
  new HttpError(
    400,
    "That code or password isn't right, or the code has expired.",
    "Check the latest email and the password you chose at signup, or ask for a new code."
  );

/**
 * POST /api/auth/verify-email — needs the emailed code AND the account's
 * password (audit GA-001). The code proves the inbox; the password proves the
 * person who typed it at signup. Neither alone is enough, so a stranger who
 * signs up with someone else's email can never become a session for them (the
 * owner of the inbox has the code, not the password) or for themselves (they
 * have the password, not the code).
 */
export async function verifyEmail(email: string, entered: string, password: string): Promise<VerifyResult> {
  await sweepExpired();
  const user = await needsVerification(email);
  // The code is checked (and counted) first; a wrong password costs a try too.
  let codeId: string | null = null;
  if (user) {
    try {
      codeId = await checkCode(user, "verify-email", entered);
    } catch (err) {
      if (!(err instanceof HttpError && (err.status === 400 || err.status === 429))) throw err;
    }
  }
  // Always one bcrypt comparison, so "no such signup" takes as long as "wrong password".
  const passwordMatches = await verifyPassword(password, user?.passwordHash);
  if (!user || !codeId || !passwordMatches) throw notRight();
  const req = await latestSignupRequest(user.id);
  const awaiting = user.status === "pending" && req?.status === "unverified" ? req : null;
  const company = awaiting ? await prisma.company.findUnique({ where: { id: awaiting.companyId } }) : null;
  const { pendingTtlDays } = await getSettings();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + pendingTtlDays * 24 * 3_600_000);
  const expires = formatDateTime(expiresAt);
  // Generated whether or not it ends up used — one call either way, same cost.
  const statusTicket = randomBytes(32).toString("hex");

  // All or nothing: the code is used up, the email is verified, the request
  // moves on and its reviewers are told — or none of it.
  await prisma.$transaction(async (tx) => {
    if (!(await useCode(tx, codeId))) throw notRight();
    await tx.user.update({ where: { id: user.id }, data: { emailVerifiedAt: now } });
    // The audit log never holds candidate data — and the super-admin reads
    // every row — so a candidate's verification leaves none (owner decision).
    if (user.role !== "candidate") {
      await audit(tx, user, {
        companyId: user.companyId,
        action: "user.email-verified",
        targetType: "user",
        targetId: user.id,
        summary: `Verified ${user.email}.`,
      });
    }
    if (!awaiting || !company) {
      // A candidate's account is ready the moment the code is accepted (B15).
      if (user.role === "candidate") {
        await sendEmail(tx, {
          to: user.email,
          kind: "welcome",
          audience: "candidate",
          name: first(user.name),
          subject: `Welcome to HireLens, ${first(user.name)}`,
          text: "Your email is confirmed and your account is ready.\n\nHere is what you can do now:",
          facts: [
            { label: "1. Complete your profile", value: "Add your resume once" },
            { label: "2. Find a role", value: "Search jobs by words or meaning" },
            { label: "3. Follow it", value: "See every stage as it happens" },
          ],
          cta: { label: "Browse open jobs", path: "/jobs" },
          link: { label: "Complete your profile", path: "/app/profile" },
        });
      }
      return;
    }

    const moved = await tx.accessRequest.updateMany({
      where: { id: awaiting.id, status: "unverified" },
      data: { status: "pending", verifiedAt: now, expiresAt, statusTicketHash: statusTicketId(statusTicket) },
    });
    if (moved.count !== 1) return;

    if (awaiting.kind === "company_registration") {
      const reviewers = await tx.user.findMany({ where: { role: "superadmin", status: "active", deletedAt: null } });
      for (const reviewer of reviewers) {
        await notify(
          tx,
          reviewer.id,
          "access-requested",
          `${user.name} registered ${company.name} (${company.website}) and is waiting for review.`,
          "/super/requests"
        );
        await sendEmail(tx, {
          to: reviewer.email,
          kind: "access-requested",
          audience: "superadmin",
          subject: `A new company is waiting: ${company.name}`,
          text: `A company registered on HireLens and its admin confirmed their email. It needs your review before ${expires}.`,
          facts: [
            { label: "Company", value: company.name },
            { label: "Website", value: company.website },
            { label: "Registered by", value: `${user.name} (${user.email})` },
          ],
          cta: { label: "Open requests", path: "/super/requests" },
        });
      }
      await sendEmail(tx, {
        to: user.email,
        kind: "request-received",
        audience: "admin",
        name: first(user.name),
        subject: "We received your company registration",
        text: `Thanks for registering ${company.name} on HireLens. Your email is confirmed.\n\nOur team reviews every new company. You'll get an email as soon as there is a decision; the request stays open until ${expires}. You can't sign in until then.`,
        facts: [
          { label: "Company", value: company.name },
          { label: "Website", value: company.website },
          { label: "Status", value: "Waiting for review" },
        ],
      });
      return;
    }

    // A pending company's admin can't log in yet: they're told when HireLens
    // approves the company (B8).
    const admins = await tx.user.findMany({
      where: { role: "admin", companyId: company.id, status: "active", deletedAt: null },
    });
    for (const admin of admins) {
      await notify(
        tx,
        admin.id,
        "access-requested",
        `${user.name} (${user.email}) asked to join ${company.name} as a recruiter.`,
        "/admin/recruiters?tab=requests"
      );
      await sendEmail(tx, {
        to: admin.email,
        kind: "access-requested",
        audience: "admin",
        name: first(admin.name),
        subject: `${user.name} asked to join ${company.name}`,
        text: `A recruiter asked to join your company on HireLens and is waiting for your decision. The request closes by itself on ${expires}.`,
        facts: [
          { label: "Name", value: user.name },
          { label: "Email", value: user.email },
        ],
        cta: { label: "Review the request", path: "/admin/recruiters?tab=requests" },
      });
    }
    await sendEmail(tx, {
      to: user.email,
      kind: "request-received",
      audience: "recruiter",
      name: first(user.name),
      subject: `Your request to join ${company.name} was sent`,
      text: `Your email is confirmed. ${
        company.status === "pending"
          ? `${company.name} is still being reviewed by HireLens; its admin will see your request as soon as the company is approved.`
          : `${company.name}'s admin will review your request.`
      }\n\nYou'll get an email with the decision; the request stays open until ${expires}. You can't sign in until then.`,
    });
  });

  if (!awaiting || !company) {
    const signedIn = await findUserById(user.id);
    if (!signedIn) throw notRight();
    // The resume that came with the signup is analysed now that the email is
    // proved — after the answer, so verifying never waits for the AI (B13).
    if (signedIn.role === "candidate") {
      const profile = await prisma.candidateProfile.findUnique({ where: { userId: signedIn.id }, select: { resumeId: true } });
      const resumeId = profile?.resumeId;
      if (resumeId) {
        runInBackground("signup resume score", async () => {
          // A file both checks reject is removed: only one that stays is read for search (B13b).
          if ((await scoreStoredResume(resumeId, { countUser: true })) !== "removed") await embedResume(resumeId);
        });
      }
    }
    return { outcome: "signed-in", user: signedIn };
  }
  if (awaiting.kind === "company_registration") {
    return { outcome: "awaiting-approval", reviewer: "hirelens", companyName: company.name, ticket: statusTicket };
  }
  return {
    outcome: "awaiting-approval",
    reviewer: "company-admin",
    companyName: company.name,
    companyPending: company.status === "pending",
    ticket: statusTicket,
  };
}

// ----------------------------------------------------- BUG-007: live status ---

export type RequestStatusResult =
  | { status: "pending" }
  | { status: "approved"; companyName: string }
  | { status: "rejected"; companyName: string };

/**
 * POST /api/auth/request-status — the one-time ticket verify-email handed the
 * browser is the only credential; nobody without it learns anything (not even
 * whether the ticket is real). A decided answer (approved/rejected) is only
 * ever handed back once: the ticket is cleared as soon as it is read, so a
 * copied link can't be replayed to watch the same decision twice. A pending
 * answer never clears it — polling while nothing has happened costs nothing.
 */
export async function requestStatus(ticket: string): Promise<RequestStatusResult> {
  await sweepExpired();
  const hash = statusTicketId(ticket);
  const req = await prisma.accessRequest.findFirst({
    where: { statusTicketHash: hash },
    include: { company: true },
  });
  // An unknown, already-read or expired ticket looks exactly like "pending" —
  // the only safe answer when nothing proves who is asking.
  if (!req) return { status: "pending" };
  if (req.status !== "approved" && req.status !== "rejected") return { status: "pending" };

  // Cleared atomically with the read: of two requests at the same moment,
  // only the one whose update actually matched (count === 1) gets to see the
  // decision — the other finds the hash already gone and gets "pending".
  const cleared = await prisma.accessRequest.updateMany({ where: { id: req.id, statusTicketHash: hash }, data: { statusTicketHash: null } });
  if (cleared.count !== 1) return { status: "pending" };
  return { status: req.status, companyName: req.company.name };
}
