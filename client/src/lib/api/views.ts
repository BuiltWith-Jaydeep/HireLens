// Response shapes shared by access.ts, companies.ts and superadmin.ts.
// "Server side" like internal.ts — NOT exported from lib/api/index.ts.

import type { AccessRequest, AccessRequestView, Company, CompanyView } from "@shared/types";
import { OTHER_INDUSTRY_ID } from "@shared/types";
import { clone } from "./client";
import { findCompany } from "./internal";
import { db } from "./store";

export function industryName(c: Pick<Company, "industryId" | "industryOther">): string {
  if (c.industryId === OTHER_INDUSTRY_ID) return c.industryOther || "Other";
  return db.industries.find((i) => i.id === c.industryId)?.name ?? "Other";
}

/** The open company-change request of a company, if any. */
export function openChangeOf(companyId: string): AccessRequest | undefined {
  return db.accessRequests.find(
    (r) => r.companyId === companyId && r.kind === "company-change" && r.status === "pending"
  );
}

export function companyView(c: Company): CompanyView {
  const change = openChangeOf(c.id);
  return clone({
    ...c,
    industryName: industryName(c),
    adminName: db.users.find((u) => u.id === c.adminUserId)?.name ?? "—",
    pendingChange: change?.changes ?? null,
    pendingChangeRequestId: change?.id ?? null,
  });
}

export function requestView(r: AccessRequest): AccessRequestView {
  const u = db.users.find((x) => x.id === r.userId);
  const c = findCompany(r.companyId);
  return clone({
    ...r,
    applicant: {
      name: u?.name ?? "Unknown",
      email: u?.email ?? "",
      phone: u?.phone,
      designation: u?.designation,
      linkedIn: u?.linkedIn,
      emailVerified: Boolean(u?.emailVerifiedAt),
    },
    companyName: c?.name ?? "",
    companyWebsite: c?.website ?? "",
    company:
      r.kind === "company-registration" && c
        ? {
            industryName: industryName(c),
            size: c.size,
            hqCity: c.hqCity,
            foundedYear: c.foundedYear,
            about: c.about,
            linkedInUrl: c.linkedInUrl,
            logoUrl: c.logoUrl,
          }
        : undefined,
  });
}

export const REASON_MIN = 5;
export const REASON_MAX = 300;
