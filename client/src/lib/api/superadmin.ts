// Super-admin endpoints — the HireLens platform owner GOVERNS companies and
// never reads a company's hiring data (no candidates, resumes, scores,
// notes or boards).
//
//   • review company registrations and company-change requests;
//   • disable / enable a whole company (its team is signed out);
//   • manage the Industry list;
//   • platform counts and the full audit log (audit.ts);
//   • AI usage: counts, key positions and the two limits (never a key).
//
// On the server since phases.md B8 (server/src/services/superadmin.ts): every
// route checks the session cookie's user is the super-admin.

import type { AccessRequestView, AiSearchSettings, AiSettings, AiUsage, CompanyListItem, CompanyView, Industry, PlatformOverview } from "@shared/types";
import { http } from "./http";

export type { CompanyListItem, PlatformOverview };

const id = encodeURIComponent;

/** GET /api/super/overview — counts only. */
export async function getPlatformOverview(): Promise<PlatformOverview> {
  return http.get<PlatformOverview>("/super/overview");
}

/** GET /api/super/requests — company registrations and company changes
 *  waiting for review, oldest first (they expire first). */
export async function getCompanyRequests(): Promise<AccessRequestView[]> {
  return http.get<AccessRequestView[]>("/super/requests");
}

/** POST /api/super/requests/:id/approve */
export async function approveCompanyRequest(requestId: string): Promise<AccessRequestView> {
  return http.post<AccessRequestView>(`/super/requests/${id(requestId)}/approve`);
}

/** POST /api/super/requests/:id/reject — reason required, sent to the applicant. */
export async function rejectCompanyRequest(requestId: string, reason: string): Promise<AccessRequestView> {
  return http.post<AccessRequestView>(`/super/requests/${id(requestId)}/reject`, { reason });
}

/** GET /api/super/companies — every company (not rejected ones), with counts. */
export async function getCompanies(): Promise<CompanyListItem[]> {
  return http.get<CompanyListItem[]>("/super/companies");
}

/**
 * PATCH /api/super/companies/:id/status — disable (reason required) or
 * re-enable an approved company. Disabled: its jobs leave the public board,
 * no one can apply, its admin and recruiters are logged out and refused at
 * login, and its open recruiter requests are closed (the applicants are
 * emailed). Candidates keep their application records.
 */
export async function setCompanyStatus(companyId: string, status: "active" | "disabled", reason?: string): Promise<CompanyView> {
  return http.patch<CompanyView>(`/super/companies/${id(companyId)}/status`, { status, reason });
}

/** GET /api/super/industries — every industry, active or not. */
export async function getAllIndustries(): Promise<Industry[]> {
  return http.get<Industry[]>("/super/industries");
}

/** POST /api/super/industries */
export async function addIndustry(name: string): Promise<Industry> {
  return http.post<Industry>("/super/industries", { name });
}

/** PATCH /api/super/industries/:id — rename or (de)activate. Inactive
 *  industries stay on companies that use them but aren't offered at signup. */
export async function updateIndustry(industryId: string, input: { name?: string; active?: boolean }): Promise<Industry> {
  return http.patch<Industry>(`/super/industries/${id(industryId)}`, input);
}

/** GET /api/super/ai — how much AI the platform used, which keys work (by
 *  position), what waits for the nightly retry, and the two limits. */
export async function getAiUsage(): Promise<AiUsage> {
  return http.get<AiUsage>("/super/ai");
}

/** PATCH /api/super/ai/settings — the platform's daily AI calls and the
 *  resume files one candidate may have analysed in a day. */
export async function updateAiSettings(input: AiSettings): Promise<AiSettings> {
  return http.patch<AiSettings>("/super/ai/settings", input);
}
/** PATCH /api/super/ai/search-settings — the day's embedding calls and the new
 *  smart searches one person may make in an hour (B13b). */
export async function updateAiSearchSettings(input: AiSearchSettings): Promise<AiSearchSettings> {
  return http.patch<AiSearchSettings>("/super/ai/search-settings", input);
}
