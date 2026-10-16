// Enum mapper: API/shared spelling ⇄ Prisma's TypeScript spelling.
//
// The database stores exactly the shared strings ("full-time", "1-10",
// "recruiter-join") through @map in schema.prisma, but Prisma's generated
// TypeScript uses the enum IDENTIFIERS (full_time, size_1_10, recruiter_join),
// because identifiers can't contain "-" or "+". Every read and write of an
// enum column goes through these maps.
//
// Both directions are complete by construction: `satisfies` makes TypeScript
// fail if a shared value has no Prisma value, and `Covers` fails if a Prisma
// value has no shared one — so adding a value on one side only breaks typecheck.
import type {
  AccessRequestKind,
  AccessRequestStatus,
  AuditEntry,
  CodePurpose,
  CompanySize,
  CompanyStatus,
  ExamSource,
  ExperienceLevel,
  JobStatus,
  JobType,
  MatchedBy,
  NotificationKind,
  OutcomeStageId,
  ResumeWarning,
  Role,
  StageKind,
  StageType,
  TemplateScope,
  UserStatus,
  WorkPreference,
} from "@shared/types/index.js";
import type * as Db from "../generated/prisma/enums.js";

/** Values with no shared type yet (server-only columns). */
export type EmailStatus = "logged" | "queued" | "sent" | "failed";
export type UploadKind = "resume" | "logo" | "exam" | "photo";
export type PassFail = "pass" | "fail";

export interface EnumMap<Api extends string, Prisma extends string> {
  /** API/shared value → Prisma value (for writes and where-clauses). */
  toDb(value: Api): Prisma;
  /** Prisma value → API/shared value (for responses). */
  fromDb(value: Prisma): Api;
  /** Every API value, in declaration order. */
  readonly values: readonly Api[];
}

function enumMap<Api extends string, Prisma extends string>(pairs: Record<Api, Prisma>): EnumMap<Api, Prisma> {
  const entries = Object.entries(pairs) as [Api, Prisma][];
  const back = new Map(entries.map(([api, db]) => [db, api] as const));
  const forward = new Map(entries);
  return {
    toDb(value) {
      const db = forward.get(value);
      if (db === undefined) throw new Error(`Unknown enum value "${value}"`);
      return db;
    },
    fromDb(value) {
      const api = back.get(value);
      if (api === undefined) throw new Error(`Unknown database enum value "${value}"`);
      return api;
    },
    values: entries.map(([api]) => api),
  };
}

/** Compile-time proof that a map's Prisma side covers the whole Prisma enum:
 *  `true` when it does, `never` (so assigning `true` fails) when it doesn't. */
type Covers<Map extends Record<string, string>, Prisma extends string> = [Prisma] extends [Map[keyof Map]] ? true : never;

// --------------------------------------------------------------- the maps ---

const role = { candidate: "candidate", recruiter: "recruiter", admin: "admin", superadmin: "superadmin" } as const satisfies Record<Role, Db.Role>;
const userStatus = { active: "active", invited: "invited", pending: "pending", rejected: "rejected", disabled: "disabled" } as const satisfies Record<UserStatus, Db.UserStatus>;
const companyStatus = { pending: "pending", active: "active", rejected: "rejected", disabled: "disabled" } as const satisfies Record<CompanyStatus, Db.CompanyStatus>;
const companySize = {
  "1-10": "size_1_10",
  "11-50": "size_11_50",
  "51-200": "size_51_200",
  "201-500": "size_201_500",
  "501-1000": "size_501_1000",
  "1000+": "size_1000_plus",
} as const satisfies Record<CompanySize, Db.CompanySize>;
const accessRequestKind = {
  "company-registration": "company_registration",
  "recruiter-join": "recruiter_join",
  "company-change": "company_change",
} as const satisfies Record<AccessRequestKind, Db.AccessRequestKind>;
const accessRequestStatus = {
  unverified: "unverified",
  pending: "pending",
  approved: "approved",
  rejected: "rejected",
  expired: "expired",
} as const satisfies Record<AccessRequestStatus, Db.AccessRequestStatus>;
const matchedBy = { website: "website", name: "name", linkedin: "linkedin" } as const satisfies Record<MatchedBy, Db.MatchedBy>;
const codePurpose = { "verify-email": "verify_email", "account-setup": "account_setup", "password-reset": "password_reset" } as const satisfies Record<CodePurpose, Db.CodePurpose>;
const actorRole = {
  candidate: "candidate",
  recruiter: "recruiter",
  admin: "admin",
  superadmin: "superadmin",
  system: "system",
} as const satisfies Record<AuditEntry["actorRole"], Db.ActorRole>;
const auditTargetType = {
  company: "company",
  user: "user",
  request: "request",
  job: "job",
  industry: "industry",
  template: "template",
  session: "session",
  setting: "setting",
} as const satisfies Record<AuditEntry["targetType"], Db.AuditTargetType>;
const emailStatus = { logged: "logged", queued: "queued", sent: "sent", failed: "failed" } as const satisfies Record<EmailStatus, Db.EmailStatus>;
const templateScope = { global: "global", company: "company" } as const satisfies Record<TemplateScope, Db.TemplateScope>;
const uploadKind = { resume: "resume", logo: "logo", exam: "exam", photo: "photo" } as const satisfies Record<UploadKind, Db.UploadKind>;
const experienceLevel = { fresher: "fresher", "1-2": "y1_2", "3-5": "y3_5", "5+": "y5_plus" } as const satisfies Record<
  ExperienceLevel,
  Db.ExperienceLevel
>;
const workPreference = { remote: "remote", hybrid: "hybrid", onsite: "onsite" } as const satisfies Record<WorkPreference, Db.WorkPreference>;
const resumeWarning = {
  scanned: "scanned",
  "not-resume": "not_resume",
  "several-people": "several_people",
} as const satisfies Record<ResumeWarning, Db.ResumeWarning>;
const jobType = {
  "full-time": "full_time",
  "part-time": "part_time",
  internship: "internship",
  contract: "contract",
} as const satisfies Record<JobType, Db.JobType>;
const jobStatus = { draft: "draft", published: "published", closing: "closing", closed: "closed" } as const satisfies Record<JobStatus, Db.JobStatus>;
const stageType = { normal: "normal", exam: "exam" } as const satisfies Record<StageType, Db.StageType>;
const applicationOutcome = { rejected: "rejected", withdrawn: "withdrawn", declined: "declined" } as const satisfies Record<OutcomeStageId, Db.ApplicationOutcome>;
const stageKind = {
  applied: "applied",
  active: "active",
  final: "final",
  rejected: "rejected",
  withdrawn: "withdrawn",
  declined: "declined",
} as const satisfies Record<StageKind, Db.StageKind>;
const examSource = { excel: "excel", csv: "csv", "pdf-text": "pdf_text", ocr: "ocr" } as const satisfies Record<ExamSource, Db.ExamSource>;
const passFail = { pass: "pass", fail: "fail" } as const satisfies Record<PassFail, Db.PassFail>;
const notificationKind = {
  "stage-change": "stage_change",
  "new-applicant": "new_applicant",
  "application-withdrawn": "application_withdrawn",
  "offer-declined": "offer_declined",
  "job-closed": "job_closed",
  "capacity-reached": "capacity_reached",
  "close-requested": "close_requested",
  "close-cancelled": "close_cancelled",
  "candidate-hired": "candidate_hired",
  "job-reassigned": "job_reassigned",
  "access-requested": "access_requested",
  account: "account",
  platform: "platform",
} as const satisfies Record<NotificationKind, Db.NotificationKind>;

// Fails to compile if any Prisma enum value has no shared spelling.
export const enumMapsCoverPrisma: {
  role: Covers<typeof role, Db.Role>;
  userStatus: Covers<typeof userStatus, Db.UserStatus>;
  companyStatus: Covers<typeof companyStatus, Db.CompanyStatus>;
  companySize: Covers<typeof companySize, Db.CompanySize>;
  accessRequestKind: Covers<typeof accessRequestKind, Db.AccessRequestKind>;
  accessRequestStatus: Covers<typeof accessRequestStatus, Db.AccessRequestStatus>;
  matchedBy: Covers<typeof matchedBy, Db.MatchedBy>;
  codePurpose: Covers<typeof codePurpose, Db.CodePurpose>;
  actorRole: Covers<typeof actorRole, Db.ActorRole>;
  auditTargetType: Covers<typeof auditTargetType, Db.AuditTargetType>;
  emailStatus: Covers<typeof emailStatus, Db.EmailStatus>;
  templateScope: Covers<typeof templateScope, Db.TemplateScope>;
  uploadKind: Covers<typeof uploadKind, Db.UploadKind>;
  resumeWarning: Covers<typeof resumeWarning, Db.ResumeWarning>;
  jobType: Covers<typeof jobType, Db.JobType>;
  jobStatus: Covers<typeof jobStatus, Db.JobStatus>;
  stageType: Covers<typeof stageType, Db.StageType>;
  applicationOutcome: Covers<typeof applicationOutcome, Db.ApplicationOutcome>;
  stageKind: Covers<typeof stageKind, Db.StageKind>;
  examSource: Covers<typeof examSource, Db.ExamSource>;
  passFail: Covers<typeof passFail, Db.PassFail>;
  notificationKind: Covers<typeof notificationKind, Db.NotificationKind>;
  experienceLevel: Covers<typeof experienceLevel, Db.ExperienceLevel>;
  workPreference: Covers<typeof workPreference, Db.WorkPreference>;
} = {
  role: true,
  userStatus: true,
  companyStatus: true,
  companySize: true,
  accessRequestKind: true,
  accessRequestStatus: true,
  matchedBy: true,
  codePurpose: true,
  actorRole: true,
  auditTargetType: true,
  emailStatus: true,
  templateScope: true,
  uploadKind: true,
  resumeWarning: true,
  jobType: true,
  jobStatus: true,
  stageType: true,
  applicationOutcome: true,
  stageKind: true,
  examSource: true,
  passFail: true,
  notificationKind: true,
  experienceLevel: true,
  workPreference: true,
};

export const enums = {
  role: enumMap<Role, Db.Role>(role),
  userStatus: enumMap<UserStatus, Db.UserStatus>(userStatus),
  companyStatus: enumMap<CompanyStatus, Db.CompanyStatus>(companyStatus),
  companySize: enumMap<CompanySize, Db.CompanySize>(companySize),
  accessRequestKind: enumMap<AccessRequestKind, Db.AccessRequestKind>(accessRequestKind),
  accessRequestStatus: enumMap<AccessRequestStatus, Db.AccessRequestStatus>(accessRequestStatus),
  matchedBy: enumMap<MatchedBy, Db.MatchedBy>(matchedBy),
  codePurpose: enumMap<CodePurpose, Db.CodePurpose>(codePurpose),
  actorRole: enumMap<AuditEntry["actorRole"], Db.ActorRole>(actorRole),
  auditTargetType: enumMap<AuditEntry["targetType"], Db.AuditTargetType>(auditTargetType),
  emailStatus: enumMap<EmailStatus, Db.EmailStatus>(emailStatus),
  templateScope: enumMap<TemplateScope, Db.TemplateScope>(templateScope),
  uploadKind: enumMap<UploadKind, Db.UploadKind>(uploadKind),
  resumeWarning: enumMap<ResumeWarning, Db.ResumeWarning>(resumeWarning),
  jobType: enumMap<JobType, Db.JobType>(jobType),
  jobStatus: enumMap<JobStatus, Db.JobStatus>(jobStatus),
  stageType: enumMap<StageType, Db.StageType>(stageType),
  applicationOutcome: enumMap<OutcomeStageId, Db.ApplicationOutcome>(applicationOutcome),
  stageKind: enumMap<StageKind, Db.StageKind>(stageKind),
  examSource: enumMap<ExamSource, Db.ExamSource>(examSource),
  passFail: enumMap<PassFail, Db.PassFail>(passFail),
  notificationKind: enumMap<NotificationKind, Db.NotificationKind>(notificationKind),
  experienceLevel: enumMap<ExperienceLevel, Db.ExperienceLevel>(experienceLevel),
  workPreference: enumMap<WorkPreference, Db.WorkPreference>(workPreference),
} as const;
