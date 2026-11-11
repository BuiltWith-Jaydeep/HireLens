// Expire what nobody finished (signup-and-approval-flow.md §13) — ported from
// the mock's sweepExpired. It runs before every login, signup and code check,
// AND once a day from the cron route, so a late cron never lets an expired
// request through:
//   • unverified signups past expiresAt (unverifiedTtlHours) → account closed,
//     email (and website) free again;
//   • pending requests past expiresAt (pendingTtlDays) → expired, account
//     closed, the applicant is emailed;
//   • a pending company that expires takes its waiting recruiters with it;
//   • open company changes past expiresAt → expired (the old values stay);
//   • unverified candidates older than unverifiedTtlHours → account closed;
//   • (daily run only) uploads past their day, claimed or not → tmp/ file and
//     row deleted (a claimed one was copied out of tmp/ when it was claimed);
//   • (daily run only) rate-limit rows whose window and lock have both ended,
//     verification codes used or expired a day ago, setup tickets expired a day
//     ago, and email log rows older than EMAIL_LOG_KEEP_DAYS → deleted (F4);
//   • (daily run only) notifications that were read and are older than
//     NOTIFICATION_KEEP_DAYS → deleted. An unread one is never deleted;
//   • (daily run only) resumes and applications that were saved without an AI
//     score get one (B13), and old AI day counters are removed;
//   • (daily run only) exam files of closed jobs that the close itself didn't
//     manage to delete (B14);
//   • (daily run only) jobs and resumes that have no numbers for search by
//     meaning get them, and searches nobody repeated in 30 days are forgotten (B13b);
//   • (daily run only) emails that failed or were skipped are tried again, and
//     once a week every AI key and mail account is checked (B15b).
// Each daily step is its own try/catch (one failing step is logged and the rest
// still run) and the run has an overall time budget: the cheap clean-ups come
// first, the slow work (AI, email, health) only starts while time is left.
//
// Schedule (B19): call GET /api/internal/sweep with `Authorization: Bearer
// <CRON_SECRET>` once a day. The call is safe to repeat or to overlap: every
// delete is conditional on the row still being what was read, and the request
// expiry claims a request before it acts.
import type { AccessRequest } from "../generated/prisma/client.js";
import type { Db } from "../lib/accounts.js";
import { sweepAiCounters } from "../lib/ai.js";
import { audit } from "../lib/audit.js";
import { prisma } from "../lib/db.js";
import { EMAIL_RETRY_HOURS, retryEmails, sendEmail } from "../lib/email.js";
import { Prisma } from "../generated/prisma/client.js";
import { reportError } from "../lib/monitoring.js";
import { getSettings } from "../lib/settings.js";
import { storage } from "../lib/storage.js";
import { sweepExamFiles } from "./exams.js";
import { sweepContact } from "./contact.js";
import { sweepHealth } from "./health.js";
import { dropSignupFiles, removeFiles } from "./signupFiles.js";
import { fillEmbeddings, fillResumeTexts, sweepEmbeddings, type FillResult } from "./embeddings.js";
import { retryScores } from "./scoring.js";

const first = (name: string) => name.split(" ")[0] ?? name;

/** Close one applicant's account: it can't log in, and its email is free. */
async function closeApplicant(tx: Db, userId: string, now: Date) {
  return tx.user.update({ where: { id: userId }, data: { status: "rejected", deletedAt: now } });
}

async function expireRequest(request: AccessRequest, pendingTtlDays: number): Promise<void> {
  const now = new Date();
  // Files of a signup nobody verified go with it (GA-006); removed after the commit.
  const doomed: string[] = [];
  await prisma.$transaction(async (tx) => {
    // Only if it is still open: two sweeps at once expire it once.
    const claimed = await tx.accessRequest.updateMany({
      where: { id: request.id, status: request.status },
      data: { status: "expired" },
    });
    if (claimed.count !== 1) return;
    const wasPending = request.status === "pending";
    const user = await tx.user.findUnique({ where: { id: request.userId } });
    if (!user) return;

    if (request.kind !== "company_change") {
      await closeApplicant(tx, user.id, now);
      if (request.status === "unverified") await dropSignupFiles(tx, user.id, doomed);
      if (request.kind === "company_registration") {
        await tx.company.updateMany({ where: { id: request.companyId, status: "pending" }, data: { status: "rejected" } });
        // Colleagues waiting to join it can't be approved now.
        const waiting = await tx.accessRequest.findMany({
          where: { companyId: request.companyId, kind: "recruiter_join", status: { in: ["pending", "unverified"] } },
          include: { user: true },
        });
        for (const join of waiting) {
          await tx.accessRequest.update({ where: { id: join.id }, data: { status: "expired" } });
          await closeApplicant(tx, join.userId, now);
          await sendEmail(tx, {
            to: join.user.email,
            kind: "request-expired",
            audience: "recruiter",
            name: first(join.user.name),
            subject: "Your HireLens request was closed",
            text: "The company you asked to join was not approved in time, so your request was closed. Nothing else changed.\n\nYou can send a new request at any time.",
            cta: { label: "Send a new request", path: "/signup/recruiter" },
          });
        }
      }
    }
    if (wasPending) {
      const change = request.kind === "company_change";
      await sendEmail(tx, {
        to: user.email,
        kind: "request-expired",
        audience: user.role === "recruiter" ? "recruiter" : "admin",
        name: first(user.name),
        subject: "Your HireLens request has expired",
        text: `Nobody decided on your request within ${pendingTtlDays} days, so it was closed.${change ? " Your company details were not changed." : " Nothing else changed.\n\nYou can send a new request at any time."}`,
        ...(change ? {} : { cta: { label: "Send a new request", path: "/signup" } }),
      });
    }
    await audit(tx, null, {
      companyId: request.companyId,
      action: "request.expired",
      targetType: "request",
      targetId: request.id,
      summary: `${wasPending ? "An unreviewed" : "An unverified"} request from ${user.email} expired.`,
    });
  });
  await removeFiles(doomed);
}

/** Unverified candidates older than the signup TTL: account closed, and its
 *  resume and profile rows and file deleted with it (GA-006, D3). */
async function closeStaleCandidates(now: Date, unverifiedTtlHours: number): Promise<number> {
  const where = {
    role: "candidate" as const,
    deletedAt: null,
    emailVerifiedAt: null,
    createdAt: { lt: new Date(now.getTime() - unverifiedTtlHours * 3_600_000) },
  };
  const stale = await prisma.user.findMany({ where, select: { id: true } });
  if (stale.length === 0) return 0;
  const doomed: string[] = [];
  const closed = await prisma.$transaction(async (tx) => {
    // Conditional: a candidate who verified a moment ago is left alone.
    const done = await tx.user.updateMany({
      where: { ...where, id: { in: stale.map((u) => u.id) } },
      data: { status: "disabled", deletedAt: now },
    });
    for (const { id } of stale) await dropSignupFiles(tx, id, doomed);
    return done.count;
  });
  await removeFiles(doomed);
  return closed;
}

/** Uploads past their day: the tmp/ file and the row both go. A claimed upload
 *  was copied to its final key when it was claimed, so tmp/ is only a leftover
 *  (or already gone) — and the row, which holds a file name and a SHA-256, has
 *  nothing left to do (audit GD-007). One file that can't be deleted keeps its
 *  row for the next run and does not stop the others (GD-005). */
async function sweepUploads(deadline: number): Promise<number> {
  const stale = await prisma.upload.findMany({
    where: { expiresAt: { lte: new Date() } },
    select: { key: true },
    orderBy: { expiresAt: "asc" },
    take: 500,
  });
  let gone = 0;
  for (const { key } of stale) {
    if (Date.now() >= deadline) break;
    try {
      await storage().delete(key);
      await prisma.upload.deleteMany({ where: { key } });
      gone += 1;
    } catch (err) {
      console.error(`[sweep] an upload was not removed: ${err instanceof Error ? err.name : "unknown error"}`);
    }
  }
  return gone;
}

/** The longest window any limit uses (the mail day, the apply day, the daily
 *  file budget — see lib/rateLimit.ts and the services' own rules). */
export const LIMIT_LONGEST_WINDOW_MS = 24 * 3_600_000;

/**
 * Rate-limit rows that no longer limit anybody (audit GE-001): the window has
 * ended under every rule and no lock is running. Deleting one is exactly what a
 * first try would create, so nobody notices. Never touched: `ai:day:*` (usage
 * history, aged out by sweepAiCounters) and any row still locked (a resting AI
 * key, a locked login).
 */
async function sweepRateLimits(now: Date): Promise<number> {
  const gone = await prisma.rateLimit.deleteMany({
    where: {
      NOT: { key: { startsWith: "ai:day:" } },
      windowStart: { lt: new Date(now.getTime() - LIMIT_LONGEST_WINDOW_MS) },
      OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
    },
  });
  return gone.count;
}

/** A used or expired code, and an expired setup ticket, are kept this long (owner, 2026-10-11). */
export const CODE_KEEP_HOURS = 24;

/** Codes and tickets that can never work again (audit GE-011). Each holds an
 *  email address. A live code or ticket is never touched. */
async function sweepCodes(now: Date): Promise<{ codes: number; tickets: number }> {
  const before = new Date(now.getTime() - CODE_KEEP_HOURS * 3_600_000);
  const codes = await prisma.verificationCode.deleteMany({
    where: { OR: [{ usedAt: { lt: before } }, { usedAt: null, expiresAt: { lt: before } }] },
  });
  const tickets = await prisma.setupTicket.deleteMany({ where: { expiresAt: { lt: before } } });
  return { codes: codes.count, tickets: tickets.count };
}

/** An email log row is kept this long (owner, 2026-10-11). The super-admin's
 *  email page shows 7 days and the budget and retries look at 24 hours. */
export const EMAIL_LOG_KEEP_DAYS = 30;

async function sweepEmailLog(now: Date): Promise<number> {
  const gone = await prisma.emailLog.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - EMAIL_LOG_KEEP_DAYS * 86_400_000) } } });
  return gone.count;
}

/** A read notification is kept this long (counted from when it was written). */
export const NOTIFICATION_KEEP_DAYS = 90;

async function sweepNotifications(now: Date): Promise<number> {
  const gone = await prisma.notification.deleteMany({
    where: { read: true, createdAt: { lt: new Date(now.getTime() - NOTIFICATION_KEEP_DAYS * 86_400_000) } },
  });
  return gone.count;
}

export interface SweepResult {
  requests: number;
  candidates: number;
  uploads: number;
  notifications: number;
  /** Scores the daily run filled in (B13). */
  scored: { resumes: number; applications: number };
  /** Jobs and resumes the daily run read for search by meaning (B13b). */
  embedded: FillResult;
  /** Emails the daily run tried again (B15b). */
  emails: { tried: number; sent: number };
  /** The weekly health check ran with this sweep. */
  healthChecked: boolean;
  /** Rows the daily run deleted that nobody needed any more (F4). */
  cleaned: { rateLimits: number; codes: number; tickets: number; emailLog: number };
  /** Daily steps that threw (logged; the others still ran). */
  failed: string[];
  /** Daily steps that did not start because the time budget was used up. */
  skipped: string[];
}

/** The daily run's overall time budget. The cheap clean-ups come first; a slow
 *  step only starts while time is left. A step that has started can still run
 *  past it (the AI and email steps keep their own limits), so the platform's
 *  function limit (B19) must be above this by that much. */
export const SWEEP_BUDGET_MS = 240_000;

/** Emails a daily run tries again at most (a Vercel function has minutes, not hours). */
const SWEEP_EMAIL_RETRIES = 100;
/** …in batches of this many, so the time budget is looked at between them. */
const EMAIL_RETRY_CHUNK = 10;

/** Try the waiting emails again, then forget the content of the ones too old to be sent. */
async function sweepEmails(now: Date, deadline: number): Promise<{ tried: number; sent: number }> {
  const result = { tried: 0, sent: 0 };
  try {
    for (let left = SWEEP_EMAIL_RETRIES; left > 0 && Date.now() < deadline; left -= EMAIL_RETRY_CHUNK) {
      const chunk = Math.min(EMAIL_RETRY_CHUNK, left);
      const done = await retryEmails(chunk);
      result.tried += done.tried;
      result.sent += done.sent;
      if (done.tried < chunk) break;
    }
  } catch {
    // The next run tries again.
  }
  await prisma.emailLog.updateMany({
    where: { createdAt: { lt: new Date(now.getTime() - EMAIL_RETRY_HOURS * 3_600_000) }, payload: { not: Prisma.DbNull } },
    data: { payload: Prisma.DbNull },
  });
  return result;
}

export async function sweepExpired(options: { uploads?: boolean; budgetMs?: number } = {}): Promise<SweepResult> {
  const now = new Date();
  const daily = options.uploads === true;
  const deadline = now.getTime() + (options.budgetMs ?? SWEEP_BUDGET_MS);
  const failed: string[] = [];
  const skipped: string[] = [];

  /** One daily step: logged and left behind on an error, not started once the budget is gone. */
  async function step<T>(name: string, fallback: T, work: () => Promise<T>): Promise<T> {
    if (!daily) return fallback;
    if (Date.now() >= deadline) {
      skipped.push(name);
      return fallback;
    }
    try {
      return await work();
    } catch (err) {
      failed.push(name);
      console.error(`[sweep] the "${name}" step failed: ${err instanceof Error ? err.name : "unknown error"}`);
      reportError(err, { sweep: name });
      return fallback;
    }
  }

  // What every call does: expire the requests and signups nobody finished. On a
  // login or signup an error here is the caller's error (an expired request must
  // never get through); in the daily run it must not stop the clean-up below.
  const expire = async () => {
    const due = await prisma.accessRequest.findMany({
      where: { status: { in: ["unverified", "pending"] }, expiresAt: { lte: now } },
      // A company before the recruiters who were waiting for it.
      orderBy: { createdAt: "asc" },
    });
    const settings = due.length > 0 || daily ? await getSettings() : null;
    for (const request of due) await expireRequest(request, settings!.pendingTtlDays);

    const { unverifiedTtlHours } = settings ?? (await getSettings());
    const candidates = await closeStaleCandidates(now, unverifiedTtlHours);
    return { requests: due.length, candidates };
  };
  let core = { requests: 0, candidates: 0 };
  if (daily) {
    try {
      core = await expire();
    } catch (err) {
      failed.push("requests");
      console.error(`[sweep] the "requests" step failed: ${err instanceof Error ? err.name : "unknown error"}`);
      reportError(err, { sweep: "requests" });
    }
  } else {
    core = await expire();
  }

  // The daily run also clears what is no longer needed — the cheap database and
  // storage clean-ups first, so a slow AI or email step can't starve them.
  await step("ai counters", 0, () => sweepAiCounters(now));
  const rateLimits = await step("rate limits", 0, () => sweepRateLimits(now));
  const swept = await step("codes", { codes: 0, tickets: 0 }, () => sweepCodes(now));
  const uploads = await step("uploads", 0, () => sweepUploads(deadline));
  const notifications = await step("notifications", 0, () => sweepNotifications(now));
  await step("exam files", 0, () => sweepExamFiles());
  const emailLog = await step("email log", 0, () => sweepEmailLog(now));
  await step("contact messages", { copied: 0, removed: 0 }, () => sweepContact(now, deadline));

  const scored = await step("scores", { resumes: 0, applications: 0 }, () => retryScores(now));
  // After the scores: a scanned resume is found through the summary just written.
  await step("search words", 0, () => sweepEmbeddings(now));
  // Resumes read before their text was kept (no AI call; nothing to do after the first run).
  await step("resume texts", 0, () => fillResumeTexts());
  const embedded = await step<FillResult>("embeddings", { jobs: 0, resumes: 0, applications: 0, busy: false }, () => fillEmbeddings());
  const emails = await step("emails", { tried: 0, sent: 0 }, () => sweepEmails(now, deadline));
  const healthChecked = await step("health", false, () => sweepHealth(now));

  return {
    ...core,
    uploads,
    notifications,
    scored,
    embedded,
    emails,
    healthChecked,
    cleaned: { rateLimits, codes: swept.codes, tickets: swept.tickets, emailLog },
    failed,
    skipped,
  };
}
