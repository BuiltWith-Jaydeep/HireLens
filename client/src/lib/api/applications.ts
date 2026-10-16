// Application endpoints — the core record (prd.md §5 module 3). On the server
// since phases.md B11 (server/src/services/applications.ts): the actor is the
// session cookie's user.
//
// The Kanban board is just getApplications(jobId) grouped by stage; every
// application's stage belongs to its own job's pipeline. A candidate-facing
// answer never carries the match score or a recruiter's score.

import type { Application, CandidateDetails, SimilarResume } from "@shared/types";
import { http } from "./http";

export {
  APPLICATIONS_PER_DAY,
  DECLINE_REASON_MAX,
  DEFAULT_REJECTION_REASON,
  REJECTION_REASON_MAX,
} from "@shared/validation/jobs";

const id = (value: string) => encodeURIComponent(value);

/** GET /api/jobs/:jobId/applications — the Kanban source. Only the job's
 *  owner recruiter or its company's admin may read it; anyone else gets a 404. */
export async function getApplications(jobId: string): Promise<Application[]> {
  return http.get<Application[]>(`/jobs/${id(jobId)}/applications`);
}

/** GET /api/applications/mine — the candidate's own applications (no scores). */
export async function getMyApplications(): Promise<Application[]> {
  return http.get<Application[]>("/applications/mine");
}

/** GET /api/applications/:id — the candidate's Application Detail. Anyone
 *  else's id is the same 404 as a missing one, so ids can't be probed. */
export async function getApplication(applicationId: string): Promise<Application> {
  return http.get<Application>(`/applications/${id(applicationId)}`);
}

/** GET /api/applications — every application of the signed-in recruiter's
 *  own jobs (dashboard summary). */
export async function getRecruiterApplications(): Promise<Application[]> {
  return http.get<Application[]>("/applications");
}

export interface ApplyInput {
  jobId: string;
  coverNote?: string;
  /** A checked upload (upload.ts) to send with THIS application. Left out,
   *  the resume on the candidate's profile is used. */
  resumeKey?: string;
}

/**
 * POST /api/applications — the signed-in candidate applies.
 * One application per job, only to a published job, at most
 * APPLICATIONS_PER_DAY a day. The job-match score is computed once on the
 * server and never sent back to the candidate.
 */
export async function applyToJob(input: ApplyInput): Promise<Application> {
  return http.post<Application>("/applications", input);
}

/**
 * PATCH /api/applications/:id/stage — the Kanban drag, by the job's owner.
 *
 * The same rules the board shows (shared checkMove) are enforced on the
 * server. `fromStageId` is the stage the board showed the card in: a card
 * that was moved meanwhile answers 409 instead of moving twice. `reason` is
 * optional and used for a move to Rejected or to Declined. `keepalive` lets
 * the save finish while the tab is closing.
 */
export async function updateApplicationStage(
  applicationId: string,
  stageId: string,
  opts: { reason?: string; fromStageId?: string; keepalive?: boolean } = {}
): Promise<Application> {
  return http.patch<Application>(
    `/applications/${id(applicationId)}/stage`,
    { stageId, fromStageId: opts.fromStageId, reason: opts.reason },
    { keepalive: opts.keepalive }
  );
}

/** PATCH /api/applications/:id/decline — the candidate turns the offer down
 *  (only from the job's final stage, only while the job isn't closed). */
export async function declineOffer(applicationId: string, reason?: string): Promise<Application> {
  return http.patch<Application>(`/applications/${id(applicationId)}/decline`, { reason });
}

/** PATCH /api/applications/:id/withdraw — the candidate withdraws. The record
 *  is KEPT with the Withdrawn outcome, and the job's recruiter is notified. */
export async function withdrawApplication(applicationId: string): Promise<Application> {
  return http.patch<Application>(`/applications/${id(applicationId)}/withdraw`, {});
}

/** GET /api/applications/:id/similar-resumes — other applicants of the SAME
 *  job whose resume is the same file or reads almost the same (B13e). The
 *  job's owner recruiter and its company's admin only. */
export async function getSimilarResumes(applicationId: string): Promise<SimilarResume[]> {
  return http.get<SimilarResume[]>(`/applications/${id(applicationId)}/similar-resumes`);
}

/** GET /api/applications/:id/candidate — what the candidate told us at signup
 *  (B19, D4) for the candidate panel. The job's owner recruiter and its
 *  company's admin only; never used by the AI. */
export async function getCandidateDetails(applicationId: string): Promise<CandidateDetails> {
  return http.get<CandidateDetails>(`/applications/${id(applicationId)}/candidate`);
}
