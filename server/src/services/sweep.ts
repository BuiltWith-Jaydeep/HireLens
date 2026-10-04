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
//   • (daily run only) uploads nobody claimed → row and file deleted;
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
import type { AccessRequest } from "../generated/prisma/client.js";
import type { Db } from "../lib/accounts.js";
import { sweepAiCounters } from "../lib/ai.js";
import { audit } from "../lib/audit.js";
import { prisma } from "../lib/db.js";
import { EMAIL_RETRY_HOURS, retryEmails, sendEmail } from "../lib/email.js";
import { Prisma } from "../generated/prisma/client.js";
import { getSettings } from "../lib/settings.js";
import { storage } from "../lib/storage.js";
import { sweepExamFiles } from "./exams.js";
import { sweepHealth } from "./health.js";
import { fillEmbeddings, fillResumeTexts, sweepEmbeddings, type FillResult } from "./embeddings.js";
import { retryScores } from "./scoring.js";

const first = (name: string) => name.split(" ")[0] ?? name;

/** Close one applicant's account: it can't log in, and its email is free. */
async function closeApplicant(tx: Db, userId: string, now: Date) {
  return tx.user.update({ where: { id: userId }, data: { status: "rejected", deletedAt: now } });
}

async function expireRequest(request: AccessRequest, pendingTtlDays: number): Promise<void> {
  const now = new Date();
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
}

/** Uploads nobody claimed in time: the row and its file both go. */
async function sweepUploads(): Promise<number> {
  const stale = await prisma.upload.findMany({
    where: { claimedAt: null, expiresAt: { lte: new Date() } },
    select: { key: true },
    take: 500,
  });
  for (const { key } of stale) {
    await storage().delete(key);
    await prisma.upload.deleteMany({ where: { key, claimedAt: null } });
  }
  return stale.length;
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
}

/** Emails a daily run tries again at most (a Vercel function has minutes, not hours). */
const SWEEP_EMAIL_RETRIES = 100;

/** Try the waiting emails again, then forget the content of the ones too old to be sent. */
async function sweepEmails(now: Date): Promise<{ tried: number; sent: number }> {
  const result = await retryEmails(SWEEP_EMAIL_RETRIES).catch(() => ({ tried: 0, sent: 0 }));
  await prisma.emailLog.updateMany({
    where: { createdAt: { lt: new Date(now.getTime() - EMAIL_RETRY_HOURS * 3_600_000) }, payload: { not: Prisma.DbNull } },
    data: { payload: Prisma.DbNull },
  });
  return result;
}

export async function sweepExpired(options: { uploads?: boolean } = {}): Promise<SweepResult> {
  const now = new Date();
  const due = await prisma.accessRequest.findMany({
    where: { status: { in: ["unverified", "pending"] }, expiresAt: { lte: now } },
    // A company before the recruiters who were waiting for it.
    orderBy: { createdAt: "asc" },
  });
  const settings = due.length > 0 || options.uploads ? await getSettings() : null;
  for (const request of due) await expireRequest(request, settings!.pendingTtlDays);

  const { unverifiedTtlHours } = settings ?? (await getSettings());
  const closed = await prisma.user.updateMany({
    where: {
      role: "candidate",
      deletedAt: null,
      emailVerifiedAt: null,
      createdAt: { lt: new Date(now.getTime() - unverifiedTtlHours * 3_600_000) },
    },
    data: { status: "disabled", deletedAt: now },
  });

  // The daily run (options.uploads) also clears what is no longer needed.
  if (options.uploads) await sweepAiCounters(now);
  const uploads = options.uploads ? await sweepUploads() : 0;
  const notifications = options.uploads ? await sweepNotifications(now) : 0;
  if (options.uploads) await sweepExamFiles();
  const scored = options.uploads ? await retryScores(now) : { resumes: 0, applications: 0 };
  // After the scores: a scanned resume is found through the summary just written.
  if (options.uploads) await sweepEmbeddings(now);
  // Resumes read before their text was kept (no AI call; nothing to do after the first run).
  if (options.uploads) await fillResumeTexts();
  const embedded = options.uploads ? await fillEmbeddings() : { jobs: 0, resumes: 0, applications: 0, busy: false };
  const emails = options.uploads ? await sweepEmails(now) : { tried: 0, sent: 0 };
  const healthChecked = options.uploads ? await sweepHealth(now) : false;
  return { requests: due.length, candidates: closed.count, uploads, notifications, scored, embedded, emails, healthChecked };
}
