// Helpers shared by the fake server's modules — the test stand-in for the
// real server's service layer (tenancy guards, notices, the audit log, the
// email outbox, one-time codes, expiry). TEST ONLY.

import type {
  AccessRequest,
  AppNotification,
  Application,
  ApplicationRecord,
  AuditEntry,
  CodePurpose,
  Company,
  EmailKind,
  Job,
  NotificationKind,
  User,
} from "@shared/types";
import {
  capacity,
  capacityMessage,
  capacityNoticeAction,
  stageInfo,
} from "@shared/pipeline";
import { ApiError } from "../../lib/api/client";
import { clone, db, nextId, type EmailMessage, type VerificationCode } from "./store";

/** Attach the derived stage info (and fresh job title) to a stored record. */
export function toApplication(record: ApplicationRecord): Application {
  const job = db.jobs.find((j) => j.id === record.jobId);
  const stage = job
    ? stageInfo(job.pipeline, record.stageId)
    : { id: record.stageId, name: record.stageId, kind: "applied" as const, position: 0, total: 0 };
  return clone({
    ...record,
    jobTitle: job?.title ?? record.jobTitle,
    company: job?.company ?? record.company,
    stage,
  });
}

/** Candidate-facing view: recruiter scores and the AI match score are
 *  stripped here, so a candidate screen can never render them by mistake. */
export function toCandidateApplication(record: ApplicationRecord): Application {
  const app = toApplication(record);
  delete app.latestScore;
  delete app.matchScore;
  delete app.matchFeedback;
  delete app.aiSummary;
  delete app.aiStrengths;
  delete app.aiGaps;
  delete app.resumeAddressesAi;
  delete app.skills;
  return app;
}

export function notify(
  userId: string,
  kind: NotificationKind,
  message: string,
  opts: { href?: string; jobId?: string } = {}
): AppNotification {
  const n: AppNotification = {
    id: nextId("n"),
    userId,
    kind,
    message,
    read: false,
    href: opts.href,
    jobId: opts.jobId,
    createdAt: new Date().toISOString(),
  };
  db.notifications.unshift(n);
  return n;
}

/** The admin(s) of one company who can act (one per company by rule; a
 *  list so callers never assume). Admins of other companies never hear about
 *  this company's jobs — tenancy starts here. */
export function companyAdmins(companyId: string | null | undefined) {
  if (!companyId) return [];
  return db.users.filter(
    (u) => u.role === "admin" && u.companyId === companyId && u.status === "active" && !u.deletedAt
  );
}

export function userName(id: string): string {
  return db.users.find((u) => u.id === id)?.name ?? "A recruiter";
}

export function jobApps(jobId: string): ApplicationRecord[] {
  return db.applications.filter((a) => a.jobId === jobId);
}

export function capacityOf(job: Job) {
  return capacity(job, jobApps(job.id).map((a) => a.stageId));
}

/**
 * Re-evaluate a job's capacity after anything that changes its confirmed
 * count or vacancies. Reaching the vacancies NEVER changes the job's status —
 * it only notifies the owner and every admin, once per crossing.
 */
export function syncCapacity(job: Job) {
  if (job.status === "closed" || job.status === "draft") return;
  const state = capacityOf(job);
  const action = capacityNoticeAction(job, state);

  if (action === "reset") {
    job.capacityNotifiedAt = null;
    return;
  }
  if (action !== "notify") return;

  job.capacityNotifiedAt = new Date().toISOString();
  const message = capacityMessage(job.title, state);
  notify(job.postedByRecruiterId, "capacity-reached", message, {
    href: `/recruiter/jobs/${job.id}/board`,
    jobId: job.id,
  });
  for (const admin of companyAdmins(job.companyId)) {
    notify(admin.id, "capacity-reached", message, {
      href: `/admin/jobs/${job.id}`,
      jobId: job.id,
    });
  }
}

/** Append a timeline event and move the record to `stageId`. */
export function moveRecord(
  record: ApplicationRecord,
  job: Job,
  stageId: string,
  label?: string
) {
  const info = stageInfo(job.pipeline, stageId);
  const at = new Date().toISOString();
  record.stageId = stageId;
  record.updatedAt = at;
  record.timeline.push({
    stageId,
    stageName: info.name,
    kind: info.kind,
    at,
    label:
      label ??
      (info.kind === "rejected"
        ? "Application closed"
        : info.kind === "withdrawn"
          ? "Application withdrawn"
          : info.kind === "declined"
            ? "Offer declined"
          : `Moved to ${info.name}`),
  });
  return info;
}

/** How many stored exam results each stage of a job has (guards edits). */
export function examResultCounts(jobId: string): Record<string, number> {
  const map: Record<string, number> = {};
  for (const r of db.examResults) {
    if (r.jobId === jobId) map[r.stageId] = (map[r.stageId] ?? 0) + 1;
  }
  return map;
}

// ------------------------------------------------------------- companies ---

export function findCompany(id: string | null | undefined): Company | undefined {
  return id ? db.companies.find((c) => c.id === id) : undefined;
}

export function companyNameOf(id: string | null | undefined): string {
  return findCompany(id)?.name ?? "";
}

/** A user as the API returns it: a copy, with the display company name
 *  filled in from companyId (never stored on its own). */
export function publicUser(u: User): User {
  const out = clone(u);
  const name = companyNameOf(u.companyId);
  if (name) out.company = name;
  else delete out.company;
  return out;
}

/** Active super-admins (they review companies). */
export function superAdmins(): User[] {
  return db.users.filter((u) => u.role === "superadmin" && u.status === "active" && !u.deletedAt);
}

const forbidden = () =>
  new ApiError("You don't have access to this.", 403, "Go back to your dashboard.");

/** The acting company admin and their company — every company-scoped admin
 *  endpoint starts here (backend: from the JWT cookie, never the body). */
export function requireAdmin(adminId: string): { admin: User; company: Company } {
  const admin = db.users.find((u) => u.id === adminId && !u.deletedAt);
  const company = findCompany(admin?.companyId);
  if (!admin || admin.role !== "admin" || admin.status !== "active" || !company || company.status !== "active") {
    throw forbidden();
  }
  return { admin, company };
}

export function requireSuperAdmin(userId: string): User {
  const u = db.users.find((x) => x.id === userId && !x.deletedAt);
  if (!u || u.role !== "superadmin" || u.status !== "active") throw forbidden();
  return u;
}

/** Recruiter or admin of an active company (templates, company reads). */
export function requireCompanyMember(userId: string): { user: User; company: Company } {
  const user = db.users.find((u) => u.id === userId && !u.deletedAt);
  const company = findCompany(user?.companyId);
  if (
    !user ||
    (user.role !== "admin" && user.role !== "recruiter") ||
    user.status !== "active" ||
    !company ||
    company.status !== "active"
  ) {
    throw forbidden();
  }
  return { user, company };
}

// ------------------------------------------------------------- audit log ---

/** Append one audit row (S16). `actor` null = the system. */
export function audit(
  actor: User | null,
  entry: Omit<AuditEntry, "id" | "actorId" | "actorName" | "actorRole" | "createdAt">
): void {
  db.auditLog.unshift({
    id: nextId("audit"),
    actorId: actor?.id ?? null,
    actorName: actor?.name ?? "HireLens",
    actorRole: actor?.role ?? "system",
    createdAt: new Date().toISOString(),
    ...entry,
  });
}

// ----------------------------------------------------------------- email ---

/** "Send" an email: it lands in `db.outbox`, where a test reads it. */
export function sendEmail(to: string, kind: EmailKind, subject: string, text: string): EmailMessage {
  const mail: EmailMessage = { id: nextId("mail"), to, kind, subject, text, createdAt: new Date().toISOString() };
  db.outbox.unshift(mail);
  return mail;
}

// ------------------------------------------------------- one-time codes ---

const minutes = (n: number) => n * 60000;
const hours = (n: number) => n * 3600000;
export const ms = { minutes, hours };

export function isoIn(msFromNow: number): string {
  return new Date(Date.now() + msFromNow).toISOString();
}

/** When a rejected email / website may apply again (rejectCooldownHours). */
export function cooldownEnd(fromIso: string): number {
  return +new Date(fromIso) + hours(db.settings.rejectCooldownHours);
}

/** A fresh 6-digit code (backend: crypto.randomInt, stored hashed). */
function sixDigits(): string {
  return String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
}

/** The newest unused code of this purpose for this user. */
export function latestCode(userId: string, purpose: CodePurpose): VerificationCode | undefined {
  return db.verificationCodes.find((c) => c.userId === userId && c.purpose === purpose && !c.usedAt);
}

/** Seconds until a new code may be sent (0 = now). */
export function resendWait(userId: string, purpose: CodePurpose): number {
  const prev = latestCode(userId, purpose);
  if (!prev) return 0;
  const left = db.settings.otpResendSeconds * 1000 - (Date.now() - +new Date(prev.sentAt));
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

/**
 * Issue (and email) a new code, replacing any older one. Refused while the
 * resend cooldown runs, so nobody can flood an inbox.
 */
export function issueCode(user: User, purpose: CodePurpose): VerificationCode {
  const wait = resendWait(user.id, purpose);
  if (wait > 0) {
    throw new ApiError(
      `A code was just sent. You can ask for a new one in ${wait} second${wait === 1 ? "" : "s"}.`,
      429,
      "Check your inbox (and spam folder) for the last code."
    );
  }
  const { otpTtlMinutes } = db.settings;
  db.verificationCodes = db.verificationCodes.filter(
    (c) => !(c.userId === user.id && c.purpose === purpose && !c.usedAt)
  );
  const code: VerificationCode = {
    id: nextId("code"),
    userId: user.id,
    email: user.email,
    purpose,
    code: sixDigits(),
    expiresAt: isoIn(minutes(otpTtlMinutes)),
    attempts: 0,
    sentAt: new Date().toISOString(),
    usedAt: null,
  };
  db.verificationCodes.unshift(code);
  const first = user.name.split(" ")[0];
  sendEmail(
    user.email,
    purpose === "verify-email" ? "verification-code" : purpose === "account-setup" ? "account-setup-code" : "password-reset-code",
    purpose === "verify-email"
      ? `Your HireLens code: ${code.code}`
      : purpose === "account-setup"
        ? `Finish setting up your HireLens account: ${code.code}`
        : `Your HireLens password reset code: ${code.code}`,
    `Hi ${first},\n\nYour HireLens code is ${code.code}. It expires in ${otpTtlMinutes} minutes.\n\nIf you didn't ask for this, ignore this email — nothing happens without the code.`
  );
  return code;
}

/**
 * Check a code. Wrong codes count towards the attempt limit; an expired or
 * used-up code must be re-sent. On success the code is used up.
 */
export function consumeCode(user: User, purpose: CodePurpose, entered: string): void {
  const code = latestCode(user.id, purpose);
  const { otpMaxAttempts } = db.settings;
  if (!code) {
    throw new ApiError("There's no active code for this email.", 400, "Ask for a new code.");
  }
  if (+new Date(code.expiresAt) < Date.now()) {
    throw new ApiError("This code has expired.", 400, "Ask for a new code — each code works for a few minutes.");
  }
  if (code.attempts >= otpMaxAttempts) {
    throw new ApiError("Too many wrong tries for this code.", 429, "Ask for a new code.");
  }
  if (code.code !== entered.trim()) {
    code.attempts += 1;
    const left = otpMaxAttempts - code.attempts;
    throw new ApiError(
      "That code isn't right.",
      400,
      left > 0
        ? `Check the latest email and try again (${left} ${left === 1 ? "try" : "tries"} left).`
        : "Ask for a new code."
    );
  }
  code.usedAt = new Date().toISOString();
}

// ---------------------------------------------------------------- expiry ---

/** The user's newest signup request (not company changes). */
export function latestSignupRequest(userId: string): AccessRequest | undefined {
  return db.accessRequests.find((r) => r.userId === userId && r.kind !== "company-change");
}

/**
 * Expire what nobody finished (backend: a daily Vercel cron PLUS this same
 * check on every read, so a late cron never lets an expired request through):
 *   • unverified signups past expiresAt (unverifiedTtlHours) → account
 *     closed, email freed;
 *   • pending requests past expiresAt (pendingTtlDays) → expired, account
 *     closed, the applicant is emailed;
 *   • open company changes past expiresAt → expired (the old values stay);
 *   • unverified candidates older than unverifiedTtlHours → account closed.
 */
export function sweepExpired(): void {
  const now = Date.now();
  for (const r of db.accessRequests) {
    if ((r.status !== "unverified" && r.status !== "pending") || +new Date(r.expiresAt) > now) continue;
    const wasPending = r.status === "pending";
    r.status = "expired";
    const user = db.users.find((u) => u.id === r.userId);
    if (!user) continue;
    if (r.kind !== "company-change") {
      user.deletedAt = new Date().toISOString();
      user.status = "rejected";
      if (r.kind === "company-registration") {
        const c = findCompany(r.companyId);
        if (c && c.status === "pending") c.status = "rejected";
        // Colleagues waiting to join it can't be approved now (B10).
        for (const j of db.accessRequests) {
          if (j.companyId !== r.companyId || j.kind !== "recruiter-join" || (j.status !== "pending" && j.status !== "unverified")) continue;
          j.status = "expired";
          const ju = db.users.find((x) => x.id === j.userId);
          if (ju) {
            ju.status = "rejected";
            ju.deletedAt = new Date().toISOString();
            sendEmail(ju.email, "request-expired", "Your HireLens request was closed", `Hi ${ju.name.split(" ")[0]},\n\nThe company you asked to join was not approved in time, so your request was closed. You can sign up again at any time.`);
          }
        }
      }
    }
    if (wasPending) {
      sendEmail(
        user.email,
        "request-expired",
        "Your HireLens request expired",
        `Hi ${user.name.split(" ")[0]},\n\nNobody reviewed your request within ${db.settings.pendingTtlDays} days, so it has expired.${r.kind === "company-change" ? " Your company details were not changed." : " You can sign up again at any time."}`
      );
    }
    audit(null, {
      companyId: r.companyId,
      action: "request.expired",
      targetType: "request",
      targetId: r.id,
      summary: `${wasPending ? "An unreviewed" : "An unverified"} request from ${user.email} expired.`,
    });
  }
  const cutoff = now - hours(db.settings.unverifiedTtlHours);
  for (const u of db.users) {
    if (u.role === "candidate" && !u.deletedAt && !u.emailVerifiedAt && +new Date(u.createdAt) < cutoff) {
      u.deletedAt = new Date().toISOString();
      u.status = "disabled";
    }
  }
}
