// The core application record: one per (job, candidate) pair.
// The Kanban board is a VIEW over this data grouped by `stage` — not a
// separate model (prd.md §5).

import type { ResumeFile } from "./user";

export type Stage =
  | "applied"
  | "screening"
  | "interview"
  | "offer"
  | "hired"
  | "rejected";

export interface Application {
  id: string;
  jobId: string;
  candidateId: string;
  /** Denormalized for display so a card/row never needs a second fetch. */
  jobTitle: string;
  company: string;
  candidateName: string;
  candidateEmail: string;
  stage: Stage;
  resume: ResumeFile | null;
  coverNote?: string;
  /** Stage transition history — powers the candidate's Application Detail timeline. */
  timeline: StageEvent[];
  /** Latest evaluation score, denormalized so Kanban cards can show it. */
  latestScore?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface StageEvent {
  stage: Stage;
  at: string;
  /** Human note shown on the timeline, e.g. "Moved to Screening". */
  label: string;
}

/** The pipeline order. Kanban columns render in exactly this sequence. */
export const STAGE_ORDER: Stage[] = [
  "applied",
  "screening",
  "interview",
  "offer",
  "hired",
  "rejected",
];

export const STAGE_LABEL: Record<Stage, string> = {
  applied: "Applied",
  screening: "Screening",
  interview: "Interview",
  offer: "Offer",
  hired: "Hired",
  rejected: "Rejected",
};

/**
 * Stage colors from design.md §2. Paired ALWAYS with a text label in the UI —
 * never color alone (design.md §8 accessibility).
 */
export const STAGE_COLOR: Record<Stage, string> = {
  applied: "var(--stage-applied)",
  screening: "var(--stage-screening)",
  interview: "var(--stage-interview)",
  offer: "var(--stage-offer)",
  hired: "var(--stage-hired)",
  rejected: "var(--stage-rejected)",
};
