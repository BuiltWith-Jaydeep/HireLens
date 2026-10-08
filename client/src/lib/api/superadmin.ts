// Super-admin endpoints — the HireLens platform owner GOVERNS companies and
// never reads a company's hiring data (no candidates, resumes, scores,
// notes or boards).
//
//   • review company registrations and company-change requests;
//   • disable / enable a whole company (its team is signed out);
//   • manage the Industry list;
//   • platform counts and the full audit log (audit.ts);
//   • AI usage: counts, key positions and the two limits; adding, switching
//     off and removing keys (a key goes to the server once and never comes back);
//   • email use and the health check (never a recipient).
//
// On the server since phases.md B8 (server/src/services/superadmin.ts): every
// route checks the session cookie's user is the super-admin.

import type {
  AccessRequestView,
  AiProvider,
  AiSearchSettings,
  AiSettings,
  AiUsage,
  CompanyListItem,
  CompanyView,
  EmailGroup,
  EmailUsage,
  HealthStatus,
  EditableLookups,
  Industry,
  LookupList,
  PlatformOverview,
  TimerSettings,
} from "@shared/types";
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

/** POST /api/super/ai/keys — the server asks the key once, stores it sealed and
 *  answers with the usage screen (which only ever holds its last 4 characters). */
export async function addAiKey(provider: AiProvider, key: string): Promise<AiUsage> {
  return http.post<AiUsage>("/super/ai/keys", { provider, key });
}

/** PATCH /api/super/ai/keys/:id — a key that is off is never asked. */
export async function switchAiKey(keyId: string, disabled: boolean): Promise<AiUsage> {
  return http.patch<AiUsage>(`/super/ai/keys/${id(keyId)}`, { disabled });
}

/** DELETE /api/super/ai/keys/:id — only a key that was added from the app. */
export async function removeAiKey(keyId: string): Promise<AiUsage> {
  return http.delete<AiUsage>(`/super/ai/keys/${id(keyId)}`);
}

/** GET /api/super/email — sending accounts, counts and why an email failed. */
export async function getEmailUsage(): Promise<EmailUsage> {
  return http.get<EmailUsage>("/super/email");
}

/** PATCH /api/super/email/accounts — pause or resume one sending account. */
export async function setMailAccountPaused(address: string, paused: boolean): Promise<EmailUsage> {
  return http.patch<EmailUsage>("/super/email/accounts", { address, paused });
}

/** PATCH /api/super/email/updates — one group of update emails on or off for everyone. */
export async function setEmailGroupSwitch(group: EmailGroup, on: boolean): Promise<EmailUsage> {
  return http.patch<EmailUsage>("/super/email/updates", { group, on });
}

/** POST /api/super/email/retry — try the waiting emails again now. */
export async function retryEmailsNow(): Promise<{ tried: number; sent: number }> {
  return http.post<{ tried: number; sent: number }>("/super/email/retry");
}

/** GET /api/super/health — the last check of every AI key and mail account. */
export async function getHealthStatus(): Promise<HealthStatus> {
  return http.get<HealthStatus>("/super/health");
}

/** POST /api/super/health/run — run the check now (a notice, never an email). */
export async function runHealthCheck(): Promise<HealthStatus> {
  return http.post<HealthStatus>("/super/health/run");
}

// --------------------------------------------- matching lists and timers (B17) ---

/** What an edit of a list answers: the lists again, and how many companies
 *  had their stored matching keys recomputed by it. */
export interface LookupsChanged extends EditableLookups {
  companiesUpdated: number;
}

/** GET /api/super/lookups — shared website hosts, words ignored in company
 *  names and free email providers. */
export async function getLookups(): Promise<EditableLookups> {
  return http.get<EditableLookups>("/super/lookups");
}

/** POST /api/super/lookups/:list — refused when the change would make two
 *  companies look like the same one. */
export async function addLookup(list: LookupList, value: string): Promise<LookupsChanged> {
  return http.post<LookupsChanged>(`/super/lookups/${list}`, { value });
}

/** DELETE /api/super/lookups/:list?value= */
export async function removeLookup(list: LookupList, value: string): Promise<LookupsChanged> {
  return http.delete<LookupsChanged>(`/super/lookups/${list}?value=${encodeURIComponent(value)}`);
}

/** GET /api/super/settings — the eight timers (the AI limits are on /super/ai). */
export async function getTimerSettings(): Promise<TimerSettings> {
  return http.get<TimerSettings>("/super/settings");
}

/** PATCH /api/super/settings */
export async function updateTimerSettings(input: TimerSettings): Promise<TimerSettings> {
  return http.patch<TimerSettings>("/super/settings", input);
}
