// The company admin's own company profile.
//
// The admin owns the profile (their version wins over anything a recruiter
// typed at signup). Two kinds of fields:
//   • logo, size, industry, city, founded year, about → saved at once;
//   • name, website, LinkedIn — the fields HireLens matches and trusts —
//     can't be changed directly: they become a change request that a HireLens
//     super-admin approves. The old values stay live until then.
// Every save is written to the audit log.
//
// On the server since phases.md B8 (server/src/services/company.ts): the
// company is always the signed-in admin's own.

import type { CompanyKeyFieldsInput, CompanyProfileInput, CompanyView } from "@shared/types";
import { http } from "./http";

export { ABOUT_MAX, ABOUT_MIN } from "@shared/validation/platform";

/** GET /api/admin/company */
export async function getMyCompany(): Promise<CompanyView> {
  return http.get<CompanyView>("/admin/company");
}

/** PATCH /api/admin/company — the fields the admin may change directly.
 *  `logoKey`: the key of a logo uploaded on the page = the new logo, null =
 *  remove it, left out = keep the current one. */
export async function updateCompanyProfile(input: CompanyProfileInput): Promise<CompanyView> {
  return http.patch<CompanyView>("/admin/company", input);
}

/**
 * POST /api/admin/company/change-requests — ask HireLens to change the name,
 * website and/or LinkedIn. One open request at a time; a website already
 * held by another company is refused up front.
 */
export async function requestCompanyChange(input: CompanyKeyFieldsInput): Promise<CompanyView> {
  return http.post<CompanyView>("/admin/company/change-requests", input);
}
