import type { ResumeWarning } from "../validation/upload.js";
import type { JobStatus } from "./job.js";

export type { ResumeWarning };

// Core user identity + role model.
// Written BEFORE any page that consumes it (rules.md Part A: "Types first").
// These interfaces are the draft of the future Prisma schema (architecture.md §6).

/**
 * candidate  — a job seeker; self-registers; belongs to no company.
 * recruiter  — hires for ONE company; self-registers (a company admin approves
 *              the request) or is created by that company's admin.
 * admin      — the company's admin (its CEO / owner). Exactly one per company;
 *              registers the company, a HireLens super-admin approves it.
 * superadmin — the HireLens platform owner. Seeded, never self-registers, and
 *              logs in only through the hidden passphrase gate. Governs
 *              companies; never sees any company's candidates or boards.
 */
export type Role = "candidate" | "recruiter" | "admin" | "superadmin";

/**
 * active   — can log in.
 * invited  — a recruiter created by their company admin who hasn't finished
 *            first-login setup (email code + own password) yet.
 * pending  — a self-signup waiting for email verification and/or approval
 *            (see AccessRequest for which step).
 * rejected — the signup was not approved; can apply again after the cooldown.
 * disabled — blocked from logging in.
 */
export type UserStatus = "active" | "invited" | "pending" | "rejected" | "disabled";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** Optional avatar URL; falls back to generated initials in the UI. */
  avatarUrl?: string;
  /** invited = recruiter created by an admin who hasn't logged in yet;
   *  disabled = blocked from logging in (their published jobs stay live). */
  status: UserStatus;
  createdAt: string;
  /** Candidates: the first name and surname typed at signup (name = both joined). */
  firstName?: string;
  surname?: string;
  phone?: string;
  /** The company a recruiter or admin belongs to (null for candidates and
   *  the super-admin). Every company-scoped rule keys off this id. */
  companyId?: string | null;
  /** Display copy of the company's name, filled in by the API at read time
   *  from `companyId` — never stored or edited on its own. */
  company?: string;
  designation?: string;
  /** Recruiter's / admin's LinkedIn URL given at signup (profile or page). */
  linkedIn?: string;
  /** When the email address was proven with a one-time code. No login
   *  (any role) before this is set. */
  emailVerifiedAt?: string | null;
  /** Soft delete (UML): the row stays for history, hidden from lists. */
  deletedAt?: string | null;
}

/** A recruiter on the company admin's team screens, with their job load. */
export interface RecruiterSummary extends User {
  jobCounts: Record<JobStatus, number>;
  /** Published/closing jobs whose confirmed count reached the vacancies. */
  atCapacity: number;
  applicants: number;
}

/** What the admin types. The company is always the admin's own. */
export interface CreateRecruiterInput {
  name: string;
  email: string;
  phone?: string;
  designation?: string;
}

export interface RecruiterWithPassword {
  user: User;
  /** Shown to the admin ONCE. The server stores only its bcrypt hash; it stops
   *  working after TEMP_PASSWORD_DAYS or when the recruiter chooses their own. */
  temporaryPassword: string;
}

/** How long a candidate has worked (asked at signup — B19, D4). */
export type ExperienceLevel = "fresher" | "1-2" | "3-5" | "5+";
/** Where a candidate would like to work (B19, D4). */
export type WorkPreference = "remote" | "hybrid" | "onsite";

/** The choices as the signup wizard shows them, in order. */
export const EXPERIENCE_LEVELS: readonly { value: ExperienceLevel; label: string }[] = [
  { value: "fresher", label: "Fresher" },
  { value: "1-2", label: "1–2 years" },
  { value: "3-5", label: "3–5 years" },
  { value: "5+", label: "5+ years" },
];
export const WORK_PREFERENCES: readonly { value: WorkPreference; label: string }[] = [
  { value: "remote", label: "Remote" },
  { value: "hybrid", label: "Hybrid" },
  { value: "onsite", label: "Onsite" },
];
/** Expected salary: whole rupees a year, up to one crore (the database CHECK). */
export const MAX_EXPECTED_SALARY = 10_000_000;

/**
 * The details the candidate signup asks for besides the account (audit GA-004,
 * owner decision D4). The candidate sees and edits them on their profile; the
 * recruiters and admin of a job they applied to see them in the candidate
 * panel. Never sent to the AI.
 */
export interface CandidateDetails {
  fatherName?: string | null;
  experienceLevel?: ExperienceLevel | null;
  preferredLocation?: string | null;
  /** Whole rupees a year. */
  expectedSalary?: number | null;
  workPreference?: WorkPreference | null;
  /** Storage key of the profile photo (opened through /api/files/<key>). */
  photoKey?: string | null;
}

/** Candidate-only profile extension (Profile / Resume page). */
export interface CandidateProfile extends CandidateDetails {
  userId: string;
  headline: string;
  location: string;
  phone: string;
  skills: string[];
  linkedIn?: string;
  portfolio?: string;
  /** Current resume on file; null when the candidate has never uploaded one. */
  resume: ResumeFile | null;
}

export interface ResumeFile {
  /** Storage key — in the backend phase this is the Backblaze B2 object key. */
  key: string;
  fileName: string;
  sizeBytes: number;
  uploadedAt: string;
  /** AI general resume score (0–100), judged on the resume alone — no job
   *  context. Stored so it is shown again without re-scoring; re-computed on
   *  every upload/replace. Candidate-visible. */
  generalScore?: number | null;
  /** 2–3 short, actionable suggestions. */
  generalFeedback?: string[] | null;
  scoredAt?: string | null;
  /** Set when the upload checks had a doubt the candidate chose to ignore;
   *  shown as a badge to the candidate, recruiter and admin. */
  warning?: ResumeWarning | null;
  /** What the AI found in the file (B13d), on the candidate's OWN profile only:
   *  offered as "Found in your resume"; the candidate adds it or not. Null
   *  while the resume has no score. */
  found?: { headline: string | null; skills: string[] } | null;
}

/** Result of the (future Gemini) general resume scoring call. */
export interface ResumeScore {
  score: number;
  feedback: string[];
}

/** Human label for a role, used in nav/badges. */
export const ROLE_LABEL: Record<Role, string> = {
  candidate: "Candidate",
  recruiter: "Recruiter",
  admin: "Company admin",
  superadmin: "Super admin",
};

export const USER_STATUS_LABEL: Record<UserStatus, string> = {
  active: "Active",
  invited: "Invited",
  pending: "Pending approval",
  rejected: "Rejected",
  disabled: "Disabled",
};

export const USER_STATUS_COLOR: Record<UserStatus, string> = {
  active: "var(--success)",
  invited: "var(--warning)",
  pending: "var(--info)",
  rejected: "var(--danger)",
  disabled: "var(--ink-muted)",
};
