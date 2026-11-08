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
  | "user.password-reset"
  | "user.password-changed"
  | "user.details-updated"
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
  | "lookup.added"
  | "lookup.removed"
  | "aikey.added"
  | "aikey.removed"
  | "aikey.switched"
  | "email.account-switched"
  | "email.updates-switched"
  | "superadmin.login"
  | "superadmin.login-failed"
  | "superadmin.gate-locked"
  // The super-admin took the log out as an Excel file.
  | "audit.exported";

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

/** One row of the Excel export: the entry plus its company's name. */
export interface AuditExportRow extends AuditEntry {
  companyName: string | null;
}

/** GET /api/super/audit/export — every row that matched, newest first. */
export interface AuditExport {
  rows: AuditExportRow[];
  /** More rows matched than the export holds (AUDIT_EXPORT_MAX). */
  truncated: boolean;
}

// ---------------------------------------------------------- email outbox ---

export type EmailKind =
  | "verification-code"
  | "account-setup-code"
  // B17: forgot password — the code that lets a person choose a new one.
  | "password-reset-code"
  | "request-received"
  | "request-approved"
  | "request-rejected"
  | "request-expired"
  | "access-requested"
  | "recruiter-invited"
  | "account-disabled"
  | "password-reset"
  | "company-disabled"
  | "company-enabled"
  | "company-change-decided"
  // B15: a candidate's welcome and the hiring events.
  | "welcome"
  | "application-received"
  | "application-selected"
  | "close-requested"
  | "capacity-reached"
  | "job-closed"
  // To the super-admin: the weekly check found too few working keys or accounts.
  | "health-report";

/** The hiring-update emails, in the two groups the super-admin can switch off
 *  for everyone (2026-10-08): what a candidate gets, and what a company's admin
 *  and recruiters get. A new update email goes into one of them; an email
 *  someone needs to use their account (a code, an approval, a password reset)
 *  stays out and can never be switched off. */
export type EmailGroup = "candidate" | "company";
export const EMAIL_GROUPS = ["candidate", "company"] as const satisfies readonly EmailGroup[];
export const EMAIL_GROUP_KINDS = {
  candidate: ["application-received", "application-selected"],
  company: ["close-requested", "capacity-reached", "job-closed"],
} as const satisfies Record<EmailGroup, readonly EmailKind[]>;

/** The event emails a person can switch off (B15) — every kind of both groups.
 *  Codes, the welcome and account notices always go. */
export const EVENT_EMAIL_KINDS = [...EMAIL_GROUP_KINDS.candidate, ...EMAIL_GROUP_KINDS.company] as const satisfies readonly EmailKind[];

export const emailGroupOf = (kind: string): EmailGroup | null =>
  EMAIL_GROUPS.find((group) => (EMAIL_GROUP_KINDS[group] as readonly string[]).includes(kind)) ?? null;

// ------------------------------------------------------- one-time codes ---

export type CodePurpose = "verify-email" | "account-setup" | "password-reset";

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
  /** One row per key, in the order they are tried; a key that is switched off comes last. */
  keys: AiKeyInfo[];
  /** False when the server has no KEYS_SECRET: keys can't be added from the app. */
  canAddKeys: boolean;
  /** Scores the nightly retry still has to fill in. */
  waiting: { resumes: number; applications: number };
  settings: AiSettings;
  /** Search by meaning (B13b): its own model, budget and counters. */
  search: AiSearchUsage;
}

/** One AI key as the super-admin sees it — its last 4 characters at most. */
export interface AiKeyInfo {
  /** A fingerprint of the key (not the key). */
  id: string;
  position: number;
  provider: AiProvider;
  /** "env" = set in the server's environment; "app" = added from this screen. */
  source: "env" | "app";
  last4: string;
  state: "working" | "resting" | "off";
  until: string | null;
  /** Requests this key answered or refused today (India day). */
  calls: number;
  failures: number;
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

// ------------------------------------------------------------ email use ---

/** The super-admin's email screen: counts, sending accounts and the reason an
 *  email failed — never a recipient, a subject or a text. */
export interface EmailUsage {
  /** "log" = emails are only recorded, nothing leaves the server. */
  mode: "send" | "log";
  provider: "gmail" | "resend";
  /** What one account may send in 24 hours, per kind of email. */
  budgets: { event: number; notice: number; code: number };
  accounts: { address: string; paused: boolean; sent: number; failed: number; sentWeek: number }[];
  /** The two groups of update emails: true = they are sent, false = switched off for everyone. */
  updates: Record<EmailGroup, boolean>;
  /** The last 24 hours. `waiting` will be tried again; `lost` won't;
   *  `switchedOff` were never sent because their group is switched off. */
  day: { sent: number; failed: number; waiting: number; lost: number; logged: number; switchedOff: number };
  byKind: { kind: string; sent: number; failed: number }[];
  /** The last 7 India days, oldest first. */
  history: { day: string; label: string; sent: number; failed: number }[];
  /** The newest emails that were not delivered. */
  failures: {
    id: string;
    kind: string;
    createdAt: string;
    sender: string | null;
    tries: number;
    error: string;
    /** waiting = will be tried again · lost = given up · sent = a later try worked. */
    state: "waiting" | "lost";
  }[];
  maxTries: number;
}

// ---------------------------------------------------------- health check ---

/** working · used-up (its quota; comes back by itself) · broken (refused: needs a person). */
export type HealthState = "working" | "used-up" | "broken";

export interface HealthReport {
  ranAt: string;
  /** "auto" = the weekly run; "manual" = the button. */
  by: "auto" | "manual";
  ai: { id: string; provider: AiProvider; source: "env" | "app"; last4: string; state: HealthState | "off"; detail: string; ms: number }[];
  mail: { address: string; state: "working" | "broken" | "paused"; detail: string }[];
  /** Half or fewer of the Gemini keys / mail accounts are working. */
  shortage: { ai: boolean; mail: boolean };
  /** The report was also emailed (the weekly run with a shortage only). */
  emailed: boolean;
}

export interface HealthStatus {
  report: HealthReport | null;
  /** When the next weekly run is due (it runs with the daily sweep). */
  nextAutoAt: string | null;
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
  /** Free email providers — a flag for the reviewer only (S2 is not planned). */
  freeEmailDomains: string[];
}

// ------------------------------------- super-admin: lists and timers (B17) ---

/** The matching lists the super-admin edits. `secondLevelSuffixes` stays seed-only. */
export const LOOKUP_LISTS = ["sharedHosts", "nameStopwords", "freeEmailDomains"] as const;
export type LookupList = (typeof LOOKUP_LISTS)[number];
export type EditableLookups = Pick<MatchingLookups, LookupList>;

/** The timers on `/super/settings`. The AI limits are set on `/super/ai`. */
export const TIMER_SETTING_KEYS = [
  "otpTtlMinutes",
  "otpResendSeconds",
  "otpMaxAttempts",
  "unverifiedTtlHours",
  "pendingTtlDays",
  "rejectCooldownHours",
  "superadminMaxAttempts",
  "superadminLockMinutes",
] as const satisfies readonly (keyof PlatformSettings)[];
export type TimerSettingKey = (typeof TIMER_SETTING_KEYS)[number];
export type TimerSettings = Pick<PlatformSettings, TimerSettingKey>;
