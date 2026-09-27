// Core user identity + role model.
// Written BEFORE any page that consumes it (rules.md Part A: "Types first").
// These interfaces are the draft of the future Prisma schema (architecture.md §6).

export type Role = "candidate" | "recruiter" | "admin";

export type UserStatus = "active" | "invited" | "disabled";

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
  /** Recruiter basics captured by the admin (UML "company basics"). */
  phone?: string;
  company?: string;
  designation?: string;
  /** Soft delete (UML): the row stays for history, hidden from lists. */
  deletedAt?: string | null;
}

/** Candidate-only profile extension (Profile / Resume page). */
export interface CandidateProfile {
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
  /** Storage key — in the backend phase this is the Cloudflare R2 object key. */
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
  admin: "Admin",
};

export const USER_STATUS_LABEL: Record<UserStatus, string> = {
  active: "Active",
  invited: "Invited",
  disabled: "Disabled",
};

export const USER_STATUS_COLOR: Record<UserStatus, string> = {
  active: "var(--success)",
  invited: "var(--warning)",
  disabled: "var(--ink-muted)",
};
