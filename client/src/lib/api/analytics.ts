// Analytics endpoints — on the server since phases.md B12
// (server/src/services/analytics.ts). ROLE-SCOPED IN THE QUERY, never in the
// UI: the server reads who is asking from the session cookie, so a recruiter
// receives only their own jobs' numbers and an admin only their company's.
//
// Jobs have different pipelines, so cross-job numbers are counted by progress
// bucket; getJobPipelineAnalytics shows one job's real stages.

import type { JobPipelineAnalytics, OrgAnalytics, RecruiterAnalytics } from "@shared/types";
import { http } from "./http";

/** GET /api/analytics/recruiter — the signed-in recruiter's own jobs. */
export async function getRecruiterAnalytics(): Promise<RecruiterAnalytics> {
  return http.get<RecruiterAnalytics>("/analytics/recruiter");
}

/** GET /api/analytics/jobs/:id — one job's real stages, for its owner
 *  recruiter and its company's admin. */
export async function getJobPipelineAnalytics(jobId: string): Promise<JobPipelineAnalytics> {
  return http.get<JobPipelineAnalytics>(`/analytics/jobs/${encodeURIComponent(jobId)}`);
}

/** GET /api/analytics/org — the signed-in admin's own company. */
export async function getOrgAnalytics(): Promise<OrgAnalytics> {
  return http.get<OrgAnalytics>("/analytics/org");
}
