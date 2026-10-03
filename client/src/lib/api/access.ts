// Recruiter access requests — the company admin's review queue.
//
// A recruiter's self-signup lands here only after (1) it matched the company
// and (2) the recruiter proved their email with a code. The company's admin —
// nobody else — approves or rejects it. The flags on each request
// (shared/company/matching.ts) are evidence, never a decision.
//
// Approve → the recruiter can log in. Reject (reason required) → they are
// emailed the reason and may apply again after the cooldown. Unreviewed
// requests expire after `pendingTtlDays`.
//
// On the server since phases.md B8: the actor is the session cookie's user and
// the company is always their own (server/src/services/recruiterRequests.ts).

import type { AccessRequestView } from "@shared/types";
import { http } from "./http";

/** GET /api/admin/recruiter-requests — pending requests to join the admin's
 *  company, newest first. */
export async function getRecruiterRequests(): Promise<AccessRequestView[]> {
  return http.get<AccessRequestView[]>("/admin/recruiter-requests");
}

/** POST /api/admin/recruiter-requests/:id/approve */
export async function approveRecruiterRequest(requestId: string): Promise<AccessRequestView> {
  return http.post<AccessRequestView>(`/admin/recruiter-requests/${encodeURIComponent(requestId)}/approve`);
}

/** POST /api/admin/recruiter-requests/:id/reject — a reason is required and
 *  is sent to the applicant. */
export async function rejectRecruiterRequest(requestId: string, reason: string): Promise<AccessRequestView> {
  return http.post<AccessRequestView>(`/admin/recruiter-requests/${encodeURIComponent(requestId)}/reject`, { reason });
}
