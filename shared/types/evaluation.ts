// Recruiter-written score + note, tied to an application.
// CANDIDATES MUST NEVER SEE THIS (prd.md §3) — the candidate side simply never
// fetches evaluations; the backend enforces it with RBAC later.

export interface Evaluation {
  id: string;
  applicationId: string;
  recruiterId: string;
  recruiterName: string;
  /** 1–10 inclusive; validated on the form and in the mock adapter. */
  score: number;
  note: string;
  /** The stage the candidate was in when this evaluation was written. */
  stageId: string;
  /** Snapshot of that stage's name, so history survives a rename. */
  stageName: string;
  createdAt: string;
}

export interface EvaluationInput {
  applicationId: string;
  score: number;
  note: string;
  stageId: string;
  stageName: string;
}

/** Max characters for a note — drives the character counter (rules.md 7.3). */
export const NOTE_MAX_LENGTH = 500;
