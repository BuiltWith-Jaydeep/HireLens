// Search (phases.md B13a + B13b): the Ctrl+K palette's job search, and search
// by meaning — the Kanban box, Find candidates, the public board, the
// candidate's recommended jobs and a job's similar roles.
//
// PRIVACY: nothing here carries a vector, a closeness value or a score. A
// candidate-facing answer is a plain list of jobs.

import type { StageInfo } from "./application.js";
import type { JobStatus, PublicJob } from "./job.js";

/** One job in the Ctrl+K palette. */
export interface JobHit {
  id: string;
  title: string;
  location: string;
  status: JobStatus;
  companyName: string;
}

/**
 * How the "by meaning" part of a search went.
 *   used   the typed words were understood and compared
 *   busy   the AI can't be asked right now — the answer is by words only
 *   limit  this person's smart searches for the hour are used up — by words only
 */
export type SmartSearchState = "used" | "busy" | "limit";

/** GET /api/jobs/:id/applications/search — the Kanban box. */
export interface ApplicantSearch {
  /** Applications of this job that match: those whose resume contains every
   *  typed word first, then those found by meaning, closest first. */
  ids: string[];
  smart: SmartSearchState;
  /** Applicants of this job whose resume has nothing to compare (not read yet,
   *  or a scan nobody summarised) — they can't light up. */
  unsearchable: number;
}

/** One person on the Find candidates page: their best-matching application. */
export interface CandidateHit {
  candidateId: string;
  name: string;
  email: string;
  applicationId: string;
  jobId: string;
  jobTitle: string;
  stage: StageInfo;
  appliedAt: string;
  /** Their other applications within what the searcher may see. */
  otherApplications: number;
  /** Found by their name / email, by the typed words being in their resume,
   *  or by what their resume means. */
  by: "name" | "words" | "meaning";
}

export interface CandidateSearchPage {
  items: CandidateHit[];
  total: number;
  page: number;
  pageSize: number;
  smart: SmartSearchState;
}

/** GET /api/me/recommended-jobs — jobs only, never a score. */
export interface RecommendedJobs {
  jobs: PublicJob[];
  /**
   *   ok          jobs are listed
   *   no-resume   the profile has no resume
   *   not-ready   the resume hasn't been read yet, or it is a scan with no text
   *   newest      nothing is close enough yet, so these are the newest open jobs (S-004)
   *   none        nothing is open at all
   */
  reason: "ok" | "no-resume" | "not-ready" | "newest" | "none";
}
