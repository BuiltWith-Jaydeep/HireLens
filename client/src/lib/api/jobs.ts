// Job endpoints — on the server since phases.md B10
// (server/src/services/jobs.ts): the actor is the session cookie's user.
//
// Closing is a deliberate two-step, manual decision — reaching the vacancies
// never closes a job:
//   1. the owner recruiter REQUESTS the close  → status "closing"
//      (hidden from the board, no new applications, pipeline still workable,
//      the job's details locked until the request is withdrawn)
//   2. the company's admin FINALIZES it        → status "closed"
//      (open applicants are rejected; if over capacity the admin decides who
//      stays). An admin may also close any published job directly.
//
// MULTI-COMPANY: every job belongs to one company (taken from the recruiter —
// never from the form). Only the owner recruiter edits a job; the admin's
// reads and the final close are limited to the admin's own company; the
// public board shows only ACTIVE companies' published jobs.

import type { Job, JobInput, JobStatus, JobType, PublicJob, SmartSearchState, StageMoves } from "@shared/types";
import type { CapacityState, CloseChoice } from "@shared/pipeline";
import { http } from "./http";

export { JOBS_PAGE_SIZE } from "@shared/validation/jobs";

export interface JobFilters {
  /** Free-text match over title, company, location and description. */
  q?: string;
  location?: string;
  type?: JobType | "all";
  /** 1-based page of the board (JOBS_PAGE_SIZE jobs each). */
  page?: number;
  /** Also ask for jobs that match the MEANING of `q` (B13b). The server
   *  ignores it for a guest. */
  smart?: boolean;
}

/** One page of the public board. */
export interface JobPage {
  items: PublicJob[];
  /** Jobs matching the filters, across every page. */
  total: number;
  page: number;
  pageSize: number;
  /** "Did you mean…" for a search that found nothing. */
  suggestion: string | null;
  /** Set when meaning search was asked for by a signed-in person (B13b). */
  smart?: SmartSearchState;
  /** Ids on this page found by meaning — listed after the word matches. */
  related?: string[];
}

const id = (value: string) => encodeURIComponent(value);

/** GET /api/jobs — the public board; only PUBLISHED jobs of active companies. */
export async function getJobs(filters: JobFilters = {}): Promise<JobPage> {
  return http.get<JobPage>("/jobs", {
    auth: false,
    query: {
      q: filters.q?.trim() || undefined,
      location: filters.location?.trim() || undefined,
      type: filters.type && filters.type !== "all" ? filters.type : undefined,
      page: filters.page && filters.page > 1 ? filters.page : undefined,
      smart: filters.smart && filters.q?.trim() ? "1" : undefined,
    },
  });
}

/** GET /api/jobs/:id — published, closing and closed jobs for anyone; a
 *  DRAFT only for its owner or its company's admin. Anyone else gets the same
 *  404 as a missing id, so hidden postings can't be read by URL. The owner
 *  and the two internal timestamps come only to the job's own company
 *  (audit GB-016) — the pages that read them are recruiter/admin pages. */
export async function getJob(jobId: string): Promise<Job> {
  return http.get<Job>(`/jobs/${id(jobId)}`, { auth: false });
}

/** GET /api/jobs/mine — the signed-in recruiter's own postings (all statuses). */
export async function getRecruiterJobs(): Promise<Job[]> {
  return http.get<Job[]>("/jobs/mine");
}

/** GET /api/jobs/locations — powers the board's location filter. */
export async function getJobLocations(): Promise<string[]> {
  return http.get<string[]>("/jobs/locations", { auth: false });
}

/** POST /api/jobs — Save as draft or Publish. The job belongs to the
 *  recruiter's company; the form's company field is ignored (S12). */
export async function createJob(input: JobInput): Promise<Job> {
  return http.post<Job>("/jobs", input);
}

/**
 * PATCH /api/jobs/:id — the owner recruiter only.
 *
 * Removing a stage that still holds applications is refused unless
 * `stageMoves` says where each removed stage's applicants go (an open stage
 * of the NEW pipeline). Those applicants are moved and notified.
 */
export async function updateJob(jobId: string, input: Partial<JobInput>, stageMoves: StageMoves = {}): Promise<Job> {
  return http.patch<Job>(`/jobs/${id(jobId)}`, { input, stageMoves });
}

/** PATCH /api/jobs/:id/close-request — the owner asks to close. */
export async function requestJobClose(jobId: string): Promise<Job> {
  return http.patch<Job>(`/jobs/${id(jobId)}/close-request`, {});
}

/** DELETE /api/jobs/:id/close-request — the owner changes their mind. */
export async function cancelJobCloseRequest(jobId: string): Promise<Job> {
  return http.delete<Job>(`/jobs/${id(jobId)}/close-request`);
}

/**
 * PATCH /api/admin/jobs/:id/close — the admin's FINAL close. If the job is
 * over capacity, `choice` is mandatory: keep everyone, or keep exactly
 * `vacancies` confirmed candidates (the rest are rejected and notified).
 */
export async function finalizeJobClose(jobId: string, choice: CloseChoice | null): Promise<Job> {
  return http.patch<Job>(`/admin/jobs/${id(jobId)}/close`, { choice });
}

// ----------------------------------------------------------- admin views ---

/** A job plus the numbers the admin oversight screens need. */
export interface JobOverview extends Job {
  ownerName: string;
  applicants: number;
  capacity: CapacityState;
}

export interface AdminJobFilters {
  q?: string;
  status?: JobStatus | "all";
  ownerId?: string | "all";
}

/** GET /api/admin/jobs — every job of the admin's company, any status. */
export async function getAllJobs(filters: AdminJobFilters = {}): Promise<JobOverview[]> {
  return http.get<JobOverview[]>("/admin/jobs", {
    query: {
      q: filters.q?.trim() || undefined,
      status: filters.status && filters.status !== "all" ? filters.status : undefined,
      ownerId: filters.ownerId && filters.ownerId !== "all" ? filters.ownerId : undefined,
    },
  });
}

/** GET /api/admin/jobs/:id — only a job of the admin's own company. */
export async function getJobOverview(jobId: string): Promise<JobOverview> {
  return http.get<JobOverview>(`/admin/jobs/${id(jobId)}`);
}
