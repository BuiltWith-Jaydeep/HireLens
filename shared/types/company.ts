// Companies (tenants). HireLens hosts many companies from any field — a
// clothing startup, a cafe chain, an IT firm. Every recruiter, admin and job
// belongs to exactly one company, and every company-scoped read or write is
// filtered by its id (docs/signup-and-approval-flow.md).

import type { CompanyChange } from "./access.js";
import type { EmailGroup } from "./platform.js";
//
// A company is created ONLY by its admin (CEO) signing up; a HireLens
// super-admin approves it. There is exactly one admin per company.

/**
 * pending  — registered, waiting for email verification / super-admin review.
 * active   — approved: its jobs are public and its people can log in.
 * rejected — not approved (the website is free again after the cooldown).
 * disabled — switched off by a super-admin: jobs hidden, logins refused.
 */
export type CompanyStatus = "pending" | "active" | "rejected" | "disabled";

/** Employee-count bands. Non-overlapping, lowest first. (DB enum.) */
export const COMPANY_SIZES = ["1-10", "11-50", "51-200", "201-500", "501-1000", "1000+"] as const;
export type CompanySize = (typeof COMPANY_SIZES)[number];

export const COMPANY_SIZE_LABEL: Record<CompanySize, string> = {
  "1-10": "1–10 employees",
  "11-50": "11–50 employees",
  "51-200": "51–200 employees",
  "201-500": "201–500 employees",
  "501-1000": "501–1,000 employees",
  "1000+": "1,000+ employees",
};

/** What a company admin (CEO) can call themselves. (DB enum.) */
export const ADMIN_DESIGNATIONS = [
  "Founder",
  "Co-founder",
  "CEO",
  "Owner",
  "Managing Director",
  "Director",
] as const;
export type AdminDesignation = (typeof ADMIN_DESIGNATIONS)[number];

/** A recruiter's role at their company. (DB enum.) */
export const RECRUITER_DESIGNATIONS = [
  "HR",
  "Recruiter",
  "Hiring Manager",
  "Founder",
  "Talent Acquisition",
] as const;
export type RecruiterDesignation = (typeof RECRUITER_DESIGNATIONS)[number];

/** A row of the Industry lookup table, managed by the super-admin. */
export interface Industry {
  id: string;
  name: string;
  /** Inactive industries stay on existing companies but aren't offered. */
  active: boolean;
  order: number;
  createdAt: string;
}

/** The dropdown's "Other (type it)" choice; the text goes in industryOther. */
export const OTHER_INDUSTRY_ID = "other";

export interface Company {
  id: string;
  name: string;
  /** As typed (normalised to https://…). */
  website: string;
  /** The matching key of `website` (lib/company/normalize.ts): the domain
   *  without scheme, www, sub-domains or path. Unique among pending and
   *  active companies — one admin per website. */
  domainKey: string;
  /** True when the website is on a shared host (sites.google.com,
   *  *.wixsite.com…); its key then keeps the path. */
  sharedHost: boolean;
  linkedInUrl: string;
  /** "company/<slug>" or "in/<slug>"; null when it isn't a LinkedIn URL. */
  linkedInKey: string | null;
  /** Normalised name used for matching (legal suffixes etc. removed). */
  nameKey: string;
  industryId: string;
  /** Set when industryId = OTHER_INDUSTRY_ID. */
  industryOther: string | null;
  size: CompanySize;
  hqCity: string;
  foundedYear: number | null;
  about: string;
  /** Where the logo is served: /api/files/logos/… (a B2 object behind an
   *  access check). */
  logoUrl: string | null;
  status: CompanyStatus;
  /** The company's one admin. */
  adminUserId: string;
  rejectionReason: string | null;
  approvedAt: string | null;
  disabledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What the company pages show: the row plus display names. */
export interface CompanyView extends Company {
  industryName: string;
  adminName: string;
  /** An open name/website/LinkedIn change request, if any. */
  pendingChange: CompanyChange | null;
  pendingChangeRequestId: string | null;
}

/** A row of the super-admin's company list: the company plus counts only. */
export interface CompanyListItem extends CompanyView {
  recruiters: number;
  jobs: { published: number; total: number };
}

/** The super-admin's overview — counts only, never candidate data. */
export interface PlatformOverview {
  companies: Record<CompanyStatus, number>;
  pendingCompanyRequests: number;
  pendingChangeRequests: number;
  users: { candidates: number; recruiters: number; admins: number };
  jobs: { published: number; total: number };
  /** The groups of update emails that are switched off for everyone (usually none). */
  emailUpdatesOff: EmailGroup[];
}

/** Fields a company admin may save directly. */
export interface CompanyProfileInput {
  /** The key of a logo uploaded (and checked) on the page = the new logo;
   *  null = remove the logo; left out = keep the current one. */
  logoKey?: string | null;
  size: CompanySize;
  industryId: string;
  industryOther: string | null;
  hqCity: string;
  foundedYear: number | null;
  about: string;
}

/** Fields that only change after a super-admin approves them. */
export interface CompanyKeyFieldsInput {
  name?: string;
  website?: string;
  linkedInUrl?: string;
}

export const COMPANY_STATUS_LABEL: Record<CompanyStatus, string> = {
  pending: "Pending review",
  active: "Active",
  rejected: "Rejected",
  disabled: "Disabled",
};

export const COMPANY_STATUS_COLOR: Record<CompanyStatus, string> = {
  pending: "var(--info)",
  active: "var(--success)",
  rejected: "var(--danger)",
  disabled: "var(--ink-muted)",
};
