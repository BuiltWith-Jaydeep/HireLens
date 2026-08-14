// Recruiter-written score + note, tied to an application.
// CANDIDATES MUST NEVER SEE THIS (prd.md §3) — the candidate side simply never
// fetches evaluations; the backend enforces it with RBAC later.

import type { Stage } from "./application";

export interface Evaluation {
  id: string;
  applicationId: string;
  recruiterId: string;
  recruiterName: string;
  /** 1–10 inclusive; validated on the form and in the mock adapter. */
  score: number;
  note: string;
  /** The stage the candidate was in when this evaluation was written. */
  stage: Stage;
  createdAt: string;
}

export interface EvaluationInput {
  applicationId: string;
  score: number;
  note: string;
  stage: Stage;
}

/** Max characters for a note — drives the character counter (rules.md 7.3). */
export const NOTE_MAX_LENGTH = 500;
