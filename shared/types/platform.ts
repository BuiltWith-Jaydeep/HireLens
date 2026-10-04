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
  | "exam.imported"
  | "exam.import-removed"
  | "request.expired"
  | "industry.added"
  | "industry.updated"
  | "template.created"
  | "template.updated"
  | "template.deleted"
  | "settings.updated"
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
  targetType: "company" | "user" | "request" | "job" | "industry" | "template" | "session" | "setting";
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
  /** AI calls the whole platform may make in one India day (B13). */
  aiDailyCalls: number;
  /** New resume files one candidate may have analysed in a day. */
  aiResumeFilesPerDay: number;
  /** Embedding calls the whole platform may make in one India day (B13b) —
   *  its own budget, so searching can never use up the scoring budget. */
  aiDailyEmbeds: number;
  /** New searches by meaning one person may make in an hour. */
  aiSearchesPerHour: number;
}

// ---------------------------------------------------------------- AI use ---

/** What an AI call was for. Listed in the order they are kept alive when the
 *  day's budget runs low: match scores last longest. */
export type AiFeature = "match" | "general" | "vision";
export type AiProvider = "gemini" | "groq";

/** The super-admin's AI usage screen — counts and key positions only: never a
 *  key, a resume or a candidate. */
export interface AiUsage {
  /** The model each provider is asked with. Groq is the backup. */
  models: Record<AiProvider, string>;
  /** The India date the counters below belong to. */
  day: string;
  calls: number;
  failures: number;
  byFeature: Record<AiFeature, number>;
  /** The last 7 India days, oldest first. */
  history: { day: string; label: string; calls: number; failures: number }[];
  /** One row per configured key, in the order they are tried. */
  keys: { position: number; provider: AiProvider; state: "working" | "resting"; until: string | null }[];
  /** Scores the nightly retry still has to fill in. */
  waiting: { resumes: number; applications: number };
  settings: AiSettings;
  /** Search by meaning (B13b): its own model, budget and counters. */
  search: AiSearchUsage;
}

export type AiSettings = Pick<PlatformSettings, "aiDailyCalls" | "aiResumeFilesPerDay">;

/** What an embedding call was for: a search someone typed, or a job / resume
 *  stored once. When the day's budget runs low, typed searches stop first. */
export type EmbedUse = "search" | "store";

export interface AiSearchUsage {
  model: string;
  /** Today's embedding calls. */
  calls: number;
  failures: number;
  byUse: Record<EmbedUse, number>;
  /** Gemini keys that can be asked for an embedding right now, out of all of them. */
  keys: { working: number; total: number };
  /** Jobs and resumes the nightly run still has to read. */
  waiting: number;
  settings: AiSearchSettings;
}

export type AiSearchSettings = Pick<PlatformSettings, "aiDailyEmbeds" | "aiSearchesPerHour">;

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
