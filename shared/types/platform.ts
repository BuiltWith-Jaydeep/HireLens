// Platform-level records: audit log, email outbox, one-time codes, lookup
// tables and tunable settings. Each is a database table in the backend phase
// (docs/architecture.md §6) — nothing here is a constant in a component.

import type { Role } from "./user.js";

// ------------------------------------------------------------- audit log ---

export type AuditAction =
  | "company.registered"
  | "company.approved"
  | "company.rejected"
  | "company.disabled"
  | "company.enabled"
  | "company.profile-updated"
  | "company.change-requested"
  | "company.change-approved"
  | "company.change-rejected"
  | "recruiter.requested"
  | "recruiter.approved"
  | "recruiter.rejected"
  | "recruiter.created"
  | "recruiter.updated"
  | "recruiter.password-reset"
  | "recruiter.deleted"
  | "user.disabled"
  | "user.enabled"
  | "user.email-verified"
  | "user.setup-completed"
  | "jobs.reassigned"
  | "job.published"
  | "job.close-requested"
  | "job.close-withdrawn"
  | "job.closed"
  | "request.expired"
  | "industry.added"
  | "industry.updated"
  | "template.created"
  | "template.updated"
  | "template.deleted"
  | "superadmin.login"
  | "superadmin.login-failed"
  | "superadmin.gate-locked";

/** One append-only audit row (S16): who did what, to what, when. Company
 *  admins read their company's rows; super-admins read all rows. Rows never
 *  hold candidate data (resumes, scores, notes). */
export interface AuditEntry {
  id: string;
  /** null = the system (e.g. an expiry sweep). */
  actorId: string | null;
  actorName: string;
  actorRole: Role | "system";
  companyId: string | null;
  action: AuditAction;
  targetType: "company" | "user" | "request" | "job" | "industry" | "template" | "session";
  targetId: string;
  summary: string;
  createdAt: string;
}

// ---------------------------------------------------------- email outbox ---

export type EmailKind =
  | "verification-code"
  | "account-setup-code"
  | "request-received"
  | "request-approved"
  | "request-rejected"
  | "request-expired"
  | "access-requested"
  | "recruiter-invited"
  | "account-disabled"
  | "password-reset"
  | "company-disabled"
  | "company-change-decided";

/** Every email the platform sends. Mock: shown in the Dev inbox. Backend:
 *  the EmailLog table, sent through Gmail SMTP / Resend. */
export interface EmailMessage {
  id: string;
  to: string;
  subject: string;
  text: string;
  kind: EmailKind;
  createdAt: string;
}

// ------------------------------------------------------- one-time codes ---

export type CodePurpose = "verify-email" | "account-setup";

/** A 6-digit one-time code. The backend stores only a hash of `code`. */
export interface VerificationCode {
  id: string;
  userId: string;
  email: string;
  purpose: CodePurpose;
  code: string;
  expiresAt: string;
  attempts: number;
  sentAt: string;
  usedAt: string | null;
}

// ------------------------------------------------------ settings/lookups ---

/** Tunable platform rules (a PlatformSetting key/value table). */
export interface PlatformSettings {
  otpTtlMinutes: number;
  otpResendSeconds: number;
  otpMaxAttempts: number;
  /** An unverified signup is deleted after this, freeing its email. */
  unverifiedTtlHours: number;
  /** A verified request nobody reviewed expires after this. */
  pendingTtlDays: number;
  /** After a rejection, the same email / website may apply again after this. */
  rejectCooldownHours: number;
  /** Hidden super-admin gate: wrong tries before it goes quiet. */
  superadminMaxAttempts: number;
  superadminLockMinutes: number;
}

/** Word lists used by company matching (lib/company). Each is a table the
 *  super-admin can extend without a code change. */
export interface MatchingLookups {
  /** Hosts where many unrelated sites live (sites.google.com, wixsite.com…). */
  sharedHosts: string[];
  /** Two-part public suffixes such as co.in, org.in, co.uk. */
  secondLevelSuffixes: string[];
  /** Words ignored when comparing company names (pvt, ltd, technologies…). */
  nameStopwords: string[];
  /** Free email providers (flag only — S2 domain rules are not enforced yet). */
  freeEmailDomains: string[];
}
