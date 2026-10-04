// Search endpoints (phases.md B13a + B13b) — server/src/services/search.ts.
// Never on the in-app mock: the actor is the session cookie's user, and WHAT
// is searched (own jobs, the company's, the public board) is decided there.
//
//   B13a  the Ctrl+K palette's job search — plain words, no AI.
//   B13b  search by meaning — the Kanban box, Find candidates, recommended and
//         similar jobs. Word matches always come first; when the AI can't be
//         asked the answer says so (`smart`) and is by words only.

import type { ApplicantSearch, CandidateSearchPage, Job, JobHit, RecommendedJobs } from "@shared/types";
import { http } from "./http";

export {
  CANDIDATES_PAGE_SIZE,
  PALETTE_Q_MAX,
  PALETTE_Q_MIN,
  PALETTE_RECENT,
  SMART_Q_MAX,
  SMART_Q_MIN,
} from "@shared/validation/search";

const id = (value: string) => encodeURIComponent(value);

/** GET /api/search/jobs?q= — up to 8 jobs this person can open, a title match first. */
export async function searchJobs(q: string, signal?: AbortSignal): Promise<JobHit[]> {
  return http.get<JobHit[]>("/search/jobs", { query: { q: q.trim() }, signal });
}

/** GET /api/search/jobs?ids= — which of these jobs the person can still open
 *  (the palette's Recent group drops the rest). */
export async function getOpenableJobs(ids: string[]): Promise<JobHit[]> {
  return http.get<JobHit[]>("/search/jobs", { query: { ids: ids.join(",") } });
}

/** GET /api/jobs/:id/applications/search?q= — the Kanban box: which of this
 *  job's applicants match the words by meaning. */
export async function searchApplicants(jobId: string, q: string): Promise<ApplicantSearch> {
  return http.get<ApplicantSearch>(`/jobs/${id(jobId)}/applications/search`, { query: { q: q.trim() } });
}

/** GET /api/search/candidates?q=&page= — Find candidates: everyone who applied
 *  to the recruiter's own jobs (an admin: the company's), one row per person. */
export async function searchCandidates(q: string, page = 1): Promise<CandidateSearchPage> {
  return http.get<CandidateSearchPage>("/search/candidates", { query: { q: q.trim(), page: page > 1 ? page : undefined } });
}

/** GET /api/me/recommended-jobs — open jobs close to the profile's resume. Jobs only, never a score. */
export async function getRecommendedJobs(): Promise<RecommendedJobs> {
  return http.get<RecommendedJobs>("/me/recommended-jobs");
}

/** GET /api/jobs/:id/similar — open jobs close in meaning to this one (public). */
export async function getSimilarJobs(jobId: string): Promise<Job[]> {
  return http.get<Job[]>(`/jobs/${id(jobId)}/similar`, { auth: false });
}
