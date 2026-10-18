// What the company-admin and super-admin screens may send (phases.md B8).
// Like signup.ts these bound the SHAPE (types, lengths, no control
// characters); the rules with their own messages — the reason's length, the
// industry, the website — are checked by the server's services, ported from
// the mock.

import { z } from "zod";
import { COMPANY_SIZES } from "../types/company.js";
import { DESIGNATION_MESSAGE, INDUSTRY_MESSAGE, LABEL_MESSAGE, MOBILE_MESSAGE, PLACE_MESSAGE, hasLetter, isLabel, isMobileOrEmpty, isPlace, isTitle } from "./fieldRules.js";
import { createRecruiterSchema } from "./formSchemas.js";
import { CONTROL_EXCEPT_NEWLINES, line } from "./signup.js";
import { uploadKey } from "./upload.js";

/** A rejection / disable reason: the applicant reads it. */
export const REASON_MIN = 5;
export const REASON_MAX = 300;

/** A company's About text. */
export const ABOUT_MIN = 50;
export const ABOUT_MAX = 1000;

export const INDUSTRY_NAME_MIN = 2;
export const INDUSTRY_NAME_MAX = 60;

/** Free text of several lines; its length rule lives in the service. */
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "That is too long.")
    .refine((v) => !CONTROL_EXCEPT_NEWLINES.test(v), "That contains characters we can't accept.");

/** Any id in a URL — a row that doesn't exist answers 404, not 400. */
export const idParamSchema = z.object({ id: z.string().min(1).max(100) });

/** POST …/requests/:id/reject */
export const rejectSchema = z.object({ reason: text(2000).default("") });

/** PATCH /api/admin/company — the fields the admin saves directly. */
export const companyProfileSchema = z.object({
  /** A checked upload = the new logo · null = remove it · left out = keep it. */
  logoKey: uploadKey.nullish(),
  size: z.enum(COMPANY_SIZES, { error: "Pick the company size." }),
  industryId: line(80, "Pick the company's industry."),
  industryOther: line(80, "Type the company's industry.").refine(hasLetter, INDUSTRY_MESSAGE).nullish(),
  hqCity: line(120, "Enter the head-office city.").refine(isPlace, PLACE_MESSAGE),
  foundedYear: z.number().int("The founding year doesn't look right.").nullish(),
  about: text(5000),
});
export type CompanyProfileBody = z.infer<typeof companyProfileSchema>;

/** POST /api/admin/company/change-requests — only what should change. */
export const companyChangeSchema = z.object({
  name: line(120, "Enter the company's new name.").refine(isLabel, LABEL_MESSAGE).optional(),
  website: line(300, "Enter the new website.").optional(),
  linkedInUrl: line(300, "Enter the LinkedIn link.").optional(),
});
export type CompanyChangeBody = z.infer<typeof companyChangeSchema>;

/** PATCH /api/super/companies/:id/status */
export const companyStatusSchema = z.object({
  status: z.enum(["active", "disabled"], { error: "Choose active or disabled." }),
  reason: text(2000).optional(),
});
export type CompanyStatusBody = z.infer<typeof companyStatusSchema>;

/** POST /api/super/industries */
export const industryCreateSchema = z.object({ name: line(200, "Enter the industry's name.").refine(hasLetter, INDUSTRY_MESSAGE) });

/** PATCH /api/super/industries/:id */
export const industryUpdateSchema = z.object({
  name: line(200, "Enter the industry's name.").refine(hasLetter, INDUSTRY_MESSAGE).optional(),
  active: z.boolean({ error: "Choose whether the industry is offered." }).optional(),
});
export type IndustryUpdateBody = z.infer<typeof industryUpdateSchema>;

// ---------------------------------------------------------------- AI use ---

export const AI_DAILY_CALLS_MAX = 100_000;
export const AI_RESUME_FILES_MAX = 50;
/** From this share of the day's budget on, only match scores still run. */
export const AI_LOW_BUDGET_SHARE = 0.8;

/** PATCH /api/super/ai/settings — the two limits the super-admin sets. */
export const aiSettingsSchema = z.object({
  aiDailyCalls: z
    .number({ error: "Enter the daily limit as a number." })
    .int("Enter a whole number.")
    .min(1, "The daily limit must be at least 1.")
    .max(AI_DAILY_CALLS_MAX, `The daily limit can be at most ${AI_DAILY_CALLS_MAX.toLocaleString("en-IN")}.`),
  aiResumeFilesPerDay: z
    .number({ error: "Enter the limit as a number." })
    .int("Enter a whole number.")
    .min(1, "A candidate must be allowed at least 1 file a day.")
    .max(AI_RESUME_FILES_MAX, `A candidate can be allowed at most ${AI_RESUME_FILES_MAX} files a day.`),
});
export type AiSettingsBody = z.infer<typeof aiSettingsSchema>;

export const AI_KEYS_MAX = 40;

/** POST /api/super/ai/keys — the key is checked once, stored encrypted and never sent back. */
export const aiKeyAddSchema = z
  .object({
    provider: z.enum(["gemini", "groq"], { error: "Choose Gemini or Groq." }),
    key: z
      .string({ error: "Paste the key." })
      .trim()
      .min(20, "That doesn't look like a full key.")
      .max(300, "That is too long for a key.")
      .regex(/^[!-~]+$/, "A key has no spaces or special characters."),
  })
  .strict();
export type AiKeyAddBody = z.infer<typeof aiKeyAddSchema>;

/** PATCH /api/super/ai/keys/:id */
export const aiKeySwitchSchema = z.object({ disabled: z.boolean({ error: "Choose on or off." }) }).strict();

/** PATCH /api/super/email/accounts — pause or resume one sending account. */
export const mailAccountSchema = z
  .object({ address: z.string().trim().toLowerCase().min(3).max(254), paused: z.boolean({ error: "Choose paused or sending." }) })
  .strict();
export type MailAccountBody = z.infer<typeof mailAccountSchema>;

/** PATCH /api/super/email/updates — one group of update emails on or off for everyone. */
export const emailGroupSwitchSchema = z
  .object({ group: z.enum(["candidate", "company"], { error: "Choose candidate or company updates." }), on: z.boolean({ error: "Choose on or off." }) })
  .strict();
export type EmailGroupSwitchBody = z.infer<typeof emailGroupSwitchSchema>;

// ------------------------------------------------------------- templates ---

export const TEMPLATE_NAME_MAX = 40;
export const TEMPLATE_DESCRIPTION_MAX = 120;
/** A company's own saved templates (global ones are not counted). */
export const COMPANY_TEMPLATE_LIMIT = 20;

/** POST /api/templates · PATCH /api/templates/:id — the name, description and
 *  pipeline rules have their own messages in the service. */
export const templateSchema = z.object({
  name: line(200, "Name the template.").refine(isLabel, LABEL_MESSAGE),
  description: line(500, "Describe the template.").default(""),
  stages: z.array(line(200, "Give every stage a name.").refine(isLabel, LABEL_MESSAGE), { error: "Add the template's stages." }).max(50, "That is too many stages."),
  examStages: z.array(line(200, "Give every stage a name.").refine(isLabel, LABEL_MESSAGE)).max(50, "That is too many stages.").optional(),
});
export type TemplateBody = z.infer<typeof templateSchema>;

// ------------------------------------------------------------- audit log ---

/** The audit pages show the newest rows only. */
export const AUDIT_PAGE = 200;

/** The Excel export holds every matching row, up to this many. */
export const AUDIT_EXPORT_MAX = 10_000;

/** Who did it — the five kinds of actor a row can name. */
export const AUDIT_ACTOR_ROLES = ["candidate", "recruiter", "admin", "superadmin", "system"] as const;

/** What kind of action: a filter over the action codes' prefixes (company.*,
 *  user.* …). The labels are what the screens show. */
export const AUDIT_KINDS = [
  { id: "companies", label: "Companies", prefixes: ["company."] },
  { id: "people", label: "Recruiters and accounts", prefixes: ["recruiter.", "user.", "jobs."] },
  { id: "hiring", label: "Jobs and exams", prefixes: ["job.", "exam."] },
  { id: "requests", label: "Requests and expiries", prefixes: ["request."] },
  { id: "platform", label: "Platform settings", prefixes: ["industry.", "template.", "settings.", "lookup.", "aikey.", "email.", "audit."] },
  { id: "signins", label: "Super-admin sign-ins", prefixes: ["superadmin."] },
] as const;
export type AuditKindId = (typeof AUDIT_KINDS)[number]["id"];

/** How far back, counted from now. */
export const AUDIT_PERIODS = [
  { id: "day", label: "Last 24 hours", hours: 24 },
  { id: "week", label: "Last 7 days", hours: 24 * 7 },
  { id: "month", label: "Last 30 days", hours: 24 * 30 },
] as const;
export type AuditPeriodId = (typeof AUDIT_PERIODS)[number]["id"];

/** GET /api/audit and GET /api/super/audit/export — the same filters. A company
 *  admin's rows are always their own company's; `companyId` narrows the
 *  super-admin's view only. */
export const auditQuerySchema = z.object({
  q: line(100, "Type what to search for.").optional(),
  role: z.enum(AUDIT_ACTOR_ROLES, { error: "Pick who did it from the list." }).optional(),
  kind: z.enum(AUDIT_KINDS.map((k) => k.id) as [AuditKindId, ...AuditKindId[]], { error: "Pick the kind of action from the list." }).optional(),
  period: z.enum(AUDIT_PERIODS.map((p) => p.id) as [AuditPeriodId, ...AuditPeriodId[]], { error: "Pick the period from the list." }).optional(),
  companyId: line(60, "Pick the company from the list.").optional(),
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;

// ---------------------------------------------------------- notifications ---

/** The bell and the notifications page show the newest rows only. */
export const NOTIFICATION_PAGE = 100;

/** POST /api/notifications/unread */
export const notificationIdsSchema = z.object({
  ids: z.array(z.string().min(1).max(100), { error: "Choose the notifications." }).max(NOTIFICATION_PAGE, "That is too many at once."),
});

// ------------------------------------------------------- team management ---

/** A temporary password (Create recruiter, Reset password) works this long. */
export const TEMP_PASSWORD_DAYS = 7;
/** Recruiter accounts one admin may create in an hour (each one sends an email). */
export const RECRUITER_CREATES_PER_HOUR = 20;
/** User management lists the whole team plus the newest candidates only. */
export const USERS_CANDIDATE_PAGE = 200;

/** POST /api/admin/recruiters · PATCH /api/admin/recruiters/:id — the form's
 *  own rules; the role and the company are never part of the body. */
export const recruiterInputSchema = z.object({
  name: createRecruiterSchema.shape.name.refine((v) => !CONTROL_EXCEPT_NEWLINES.test(v), "That contains characters we can't accept."),
  email: z
    .string({ error: "Enter a work email address." })
    .trim()
    .toLowerCase()
    .min(1, "Enter a work email address.")
    .max(254, "That email address is too long.")
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "That doesn't look like a valid email address."),
  designation: line(60, "Enter the designation.").refine(isTitle, DESIGNATION_MESSAGE).optional(),
  phone: z.string().trim().max(20, MOBILE_MESSAGE).refine(isMobileOrEmpty, MOBILE_MESSAGE).optional(),
});
export type RecruiterInputBody = z.infer<typeof recruiterInputSchema>;

/** PATCH /api/admin/users/:id/status */
/** PATCH /api/me/email-updates (B15). */
export const emailUpdatesSchema = z.object({ enabled: z.boolean() }).strict();

export const userStatusSchema = z.object({
  status: z.enum(["active", "disabled"], { error: "Choose active or disabled." }),
  reassignToId: z.string().min(1).max(100).optional(),
});
export type UserStatusBody = z.infer<typeof userStatusSchema>;

/** DELETE /api/admin/recruiters/:id?reassignTo= */
export const reassignQuerySchema = z.object({ reassignTo: z.string().min(1).max(100).optional() });

// ------------------------------------- super-admin: lists and timers (B17) ---

/** The smallest and largest value each timer may take — one table for the
 *  form and the route. Nothing may be 0: a zero would switch a limit off. */
export const TIMER_LIMITS = {
  otpTtlMinutes: { min: 1, max: 60, label: "A code works for", unit: "minutes" },
  otpResendSeconds: { min: 15, max: 600, label: "A new code can be asked after", unit: "seconds" },
  otpMaxAttempts: { min: 3, max: 10, label: "Wrong tries allowed per code", unit: "tries" },
  unverifiedTtlHours: { min: 1, max: 168, label: "A signup without a verified email is removed after", unit: "hours" },
  pendingTtlDays: { min: 1, max: 30, label: "A request nobody reviewed expires after", unit: "days" },
  rejectCooldownHours: { min: 1, max: 168, label: "After a rejection, the same email or website may apply again after", unit: "hours" },
  // Never below 3 tries or above an hour (audit GE-007): one typo must not be able
  // to shut the only super-admin door for a day, and a single try can't lock it.
  superadminMaxAttempts: { min: 3, max: 10, label: "Wrong passphrase tries before the gate goes quiet", unit: "tries" },
  superadminLockMinutes: { min: 1, max: 60, label: "The gate stays quiet for", unit: "minutes" },
} as const satisfies Record<string, { min: number; max: number; label: string; unit: string }>;

/** The one message for a value outside a timer's range. */
export const timerRange = (key: keyof typeof TIMER_LIMITS) =>
  `Enter a number from ${TIMER_LIMITS[key].min} to ${TIMER_LIMITS[key].max.toLocaleString("en-IN")}.`;

const timer = (key: keyof typeof TIMER_LIMITS) => {
  const range = timerRange(key);
  const { min, max } = TIMER_LIMITS[key];
  return z.number({ error: "Enter a whole number." }).int("Enter a whole number.").min(min, range).max(max, range);
};

/** PATCH /api/super/settings — all eight timers, every time. */
export const timerSettingsSchema = z.object({
  otpTtlMinutes: timer("otpTtlMinutes"),
  otpResendSeconds: timer("otpResendSeconds"),
  otpMaxAttempts: timer("otpMaxAttempts"),
  unverifiedTtlHours: timer("unverifiedTtlHours"),
  pendingTtlDays: timer("pendingTtlDays"),
  rejectCooldownHours: timer("rejectCooldownHours"),
  superadminMaxAttempts: timer("superadminMaxAttempts"),
  superadminLockMinutes: timer("superadminLockMinutes"),
});
export type TimerSettingsBody = z.infer<typeof timerSettingsSchema>;

/** A matching list holds at most this many values. */
export const LOOKUP_LIST_MAX = 500;

export const lookupListParamSchema = z.object({
  list: z.enum(["sharedHosts", "nameStopwords", "freeEmailDomains"], { error: "We don't know that list." }),
});

/** POST /api/super/lookups/:list (body) and DELETE …/:list (query). The value's
 *  own rule — a host name or a single word — is checked by the service. */
export const lookupValueSchema = z.object({ value: line(120, "Type a value.") });
