// The company admin's own company profile.
//
// The admin owns the profile (their version wins over anything a recruiter
// typed at signup). Two kinds of fields:
//   • logo, size, industry, city, founded year, about → saved at once;
//   • name, website, LinkedIn — the fields HireLens matches and trusts —
//     can't be changed directly: they become a change request that a HireLens
//     super-admin approves. The old values stay live until then.
// Every save is written to the audit log.

import type { AccessRequest, CompanyChange, CompanyKeyFieldsInput, CompanyProfileInput, CompanyView } from "@shared/types";
import { COMPANY_SIZES, OTHER_INDUSTRY_ID } from "@shared/types";
import { companyRequestFlags } from "@shared/company/matching";
import { linkedInKey, normalizeWebsite, parseWebUrl, websiteKey } from "@shared/company/normalize";
import { ApiError, latency, maybeFail, nextId } from "./client";
import { audit, isoIn, ms, notify, requireAdmin, sendEmail, superAdmins, sweepExpired } from "./internal";
import { db } from "./store";
import { companyView, openChangeOf } from "./views";

export const ABOUT_MIN = 50;
export const ABOUT_MAX = 1000;

/** GET /api/admin/company */
export async function getMyCompany(adminId: string): Promise<CompanyView> {
  await latency();
  maybeFail("load your company profile", "Retry in a moment.");
  sweepExpired();
  const { company } = requireAdmin(adminId);
  return companyView(company);
}

/** PATCH /api/admin/company — the fields the admin may change directly. */
export async function updateCompanyProfile(adminId: string, input: CompanyProfileInput): Promise<CompanyView> {
  await latency(420, 760);
  maybeFail("save your company profile", "Your changes were kept — try again.");
  const { admin, company } = requireAdmin(adminId);

  const bad = (m: string, a: string) => new ApiError(m, 400, a);
  if (!COMPANY_SIZES.includes(input.size)) throw bad("Pick the company size.", "Choose one of the size bands.");
  if (input.industryId !== OTHER_INDUSTRY_ID && !db.industries.some((i) => i.id === input.industryId)) {
    throw bad("Pick the company's industry.", "Choose one from the list, or Other.");
  }
  if (input.industryId === OTHER_INDUSTRY_ID && !(input.industryOther ?? "").trim()) {
    throw bad("Type the company's industry.", "Fill in the Other industry field.");
  }
  if (!input.hqCity.trim()) throw bad("Enter the head-office city.", "Fill it in and save again.");
  const about = input.about.trim();
  if (about.length < ABOUT_MIN || about.length > ABOUT_MAX) {
    throw bad(`Describe the company in ${ABOUT_MIN} to ${ABOUT_MAX} characters.`, "Adjust the About field.");
  }
  if (input.foundedYear != null && (input.foundedYear < 1800 || input.foundedYear > new Date().getFullYear())) {
    throw bad("The founding year doesn't look right.", "Enter a year like 2019, or leave it empty.");
  }

  Object.assign(company, {
    logoUrl: input.logoUrl,
    size: input.size,
    industryId: input.industryId,
    industryOther: input.industryId === OTHER_INDUSTRY_ID ? (input.industryOther ?? "").trim() : null,
    hqCity: input.hqCity.trim(),
    foundedYear: input.foundedYear,
    about,
    updatedAt: new Date().toISOString(),
  });
  audit(admin, {
    companyId: company.id,
    action: "company.profile-updated",
    targetType: "company",
    targetId: company.id,
    summary: `Updated ${company.name}'s profile (logo, size, industry, city, founded year or about).`,
  });
  return companyView(company);
}

/**
 * POST /api/admin/company/change-requests — ask HireLens to change the name,
 * website and/or LinkedIn. One open request at a time; a website already
 * held by another company is refused up front.
 */
export async function requestCompanyChange(adminId: string, input: CompanyKeyFieldsInput): Promise<CompanyView> {
  await latency(420, 760);
  maybeFail("send your change request", "Your changes were kept — try again.");
  sweepExpired();
  const { admin, company } = requireAdmin(adminId);

  if (openChangeOf(company.id)) {
    throw new ApiError("A change request is already waiting for HireLens review.", 409, "Wait for that decision first.");
  }

  const changes: CompanyChange = {};
  const name = input.name?.trim();
  if (name !== undefined && name !== company.name) {
    if (name.length < 2) throw new ApiError("Enter the company's new name.", 400, "Fix it and try again.");
    changes.name = { from: company.name, to: name };
  }
  if (input.website !== undefined && normalizeWebsite(input.website) !== company.website) {
    if (!parseWebUrl(input.website)) {
      throw new ApiError("The new website doesn't look like a web address.", 400, "Use the full address, e.g. https://yourcompany.com.");
    }
    const key = websiteKey(input.website, db.lookups)!.key;
    const holder = db.companies.find(
      (c) => c.id !== company.id && c.domainKey === key && c.status !== "rejected"
    );
    if (holder) {
      throw new ApiError(`That website belongs to another company on HireLens (${holder.name}).`, 409, "Check the address.");
    }
    changes.website = { from: company.website, to: normalizeWebsite(input.website) };
  }
  const li = input.linkedInUrl?.trim();
  if (li !== undefined && li !== company.linkedInUrl) {
    if (!linkedInKey(li)) {
      throw new ApiError("That isn't a LinkedIn company page or profile link.", 400, "Paste a link like https://www.linkedin.com/company/your-company.");
    }
    changes.linkedInUrl = { from: company.linkedInUrl, to: li };
  }
  if (!Object.keys(changes).length) {
    throw new ApiError("Nothing changed.", 400, "Edit the name, website or LinkedIn first.");
  }

  const typed = {
    name: changes.name?.to ?? company.name,
    website: changes.website?.to ?? company.website,
    linkedInUrl: changes.linkedInUrl?.to ?? company.linkedInUrl,
  };
  const now = new Date().toISOString();
  const req: AccessRequest = {
    id: nextId("req"),
    kind: "company-change",
    status: "pending",
    userId: admin.id,
    companyId: company.id,
    matchedBy: null,
    submitted: typed,
    changes,
    flags: companyRequestFlags(
      {
        applicant: { email: admin.email },
        typed,
        others: db.companies.filter((c) => c.id !== company.id && (c.status === "active" || c.status === "pending")),
      },
      db.lookups
    ),
    verifiedAt: now,
    reviewerId: null,
    reviewedAt: null,
    rejectionReason: null,
    expiresAt: isoIn(ms.hours(db.settings.pendingTtlDays * 24)),
    createdAt: now,
  };
  db.accessRequests.unshift(req);

  const what = Object.keys(changes).map((k) => (k === "linkedInUrl" ? "LinkedIn" : k)).join(", ");
  for (const s of superAdmins()) {
    notify(s.id, "access-requested", `${company.name} asked to change its ${what}.`, { href: "/super/requests" });
    sendEmail(s.email, "access-requested", `Company change to review: ${company.name}`, `${admin.name} asked to change ${company.name}'s ${what}. Review it in HireLens.`);
  }
  audit(admin, {
    companyId: company.id,
    action: "company.change-requested",
    targetType: "request",
    targetId: req.id,
    summary: `Asked HireLens to change the company's ${what}.`,
  });
  return companyView(company);
}
