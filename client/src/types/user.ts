// Core user identity + role model.
// Written BEFORE any page that consumes it (rules.md Part A: "Types first").
// These interfaces are the draft of the future Prisma schema (architecture.md §6).

export type Role = "candidate" | "recruiter" | "admin";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** Optional avatar URL; falls back to generated initials in the UI. */
  avatarUrl?: string;
  /** Account state — Admin can see this in User Management. */
  status: "active" | "invited" | "disabled";
  createdAt: string;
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
}

/** Human label for a role, used in nav/badges. */
export const ROLE_LABEL: Record<Role, string> = {
  candidate: "Candidate",
  recruiter: "Recruiter",
  admin: "Admin",
};
