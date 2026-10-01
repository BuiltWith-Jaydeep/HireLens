// Company matching and reviewer flags — pure, unit-tested (company.test.ts).
//
// A recruiter's signup is matched to an ACTIVE company in this order
// (docs/signup-and-approval-flow.md §4):
//   1. website  — same domain key. The website wins over everything else.
//   2. name     — same normalised name (only when exactly one company has it).
//   3. LinkedIn — same company page.
// No match → the signup is refused ("ask your company's admin to register it
// first"). Nothing is ever created for an unknown company by a recruiter.
//
// Flags never decide anything. They are evidence on the reviewer's screen.

import type {
  MatchedBy,
  MatchingLookups,
  RequestFlag,
  User,
} from "../types/index.js";
import {
  companyNameKey,
  emailDomain,
  linkedInKey,
  personNameKey,
  phoneKey,
  registrableDomain,
  websiteKey,
} from "./normalize.js";

/** The fields matching needs from a Company row. */
export interface MatchableCompany {
  id: string;
  name: string;
  website: string;
  domainKey: string;
  nameKey: string;
  linkedInKey: string | null;
}

export interface CompanyDetailsInput {
  name: string;
  website: string;
  linkedInUrl: string;
}

export type MatchResult<C> =
  | { status: "matched"; company: C; by: MatchedBy }
  | { status: "ambiguous"; candidates: C[] }
  | { status: "none" };

export function matchCompany<C extends MatchableCompany>(
  input: CompanyDetailsInput,
  companies: C[],
  lookups: MatchingLookups
): MatchResult<C> {
  const site = websiteKey(input.website, lookups);
  if (site) {
    const hit = companies.find((c) => c.domainKey === site.key);
    if (hit) return { status: "matched", company: hit, by: "website" };
  }

  const nameKey = companyNameKey(input.name, lookups.nameStopwords);
  const byName = companies.filter((c) => c.nameKey === nameKey);
  if (byName.length === 1) return { status: "matched", company: byName[0]!, by: "name" };

  const li = linkedInKey(input.linkedInUrl);
  if (li?.kind === "company") {
    const hit = companies.find((c) => c.linkedInKey === li.key);
    if (hit) return { status: "matched", company: hit, by: "linkedin" };
  }

  if (byName.length > 1) return { status: "ambiguous", candidates: byName };
  return { status: "none" };
}

// ---------------------------------------------------------------- flags ---

const warn = (code: RequestFlag["code"], message: string): RequestFlag => ({ code, message, severity: "warning" });
const info = (code: RequestFlag["code"], message: string): RequestFlag => ({ code, message, severity: "info" });

/** Flags about the applicant's own email and LinkedIn. */
function contactFlags(
  applicant: { email: string; linkedIn?: string },
  companyDomainKey: string | null,
  lookups: MatchingLookups
): RequestFlag[] {
  const flags: RequestFlag[] = [];
  const domain = emailDomain(applicant.email);
  if (lookups.freeEmailDomains.includes(domain)) {
    flags.push(info("free-email", `Uses a free email address (${domain}), not a company address.`));
  } else if (companyDomainKey && registrableDomain(domain, lookups.secondLevelSuffixes) !== companyDomainKey) {
    flags.push(info("email-domain-differs", `Email domain (${domain}) is not the company's website domain (${companyDomainKey}).`));
  }
  const li = applicant.linkedIn ? linkedInKey(applicant.linkedIn) : null;
  if (li?.kind === "person") {
    flags.push(info("personal-linkedin", "The LinkedIn link is a personal profile, not a company page."));
  }
  return flags;
}

export interface RecruiterFlagInput {
  applicant: { name: string; email: string; phone?: string; linkedIn?: string };
  typed: CompanyDetailsInput;
  company: MatchableCompany;
  by: MatchedBy;
  /** The company's current people (and other open requests' applicants),
   *  for the duplicate-person check (S14). */
  members: Pick<User, "id" | "name" | "email" | "phone" | "linkedIn">[];
}

/** Flags on a recruiter's request to join `company`. */
export function recruiterRequestFlags(input: RecruiterFlagInput, lookups: MatchingLookups): RequestFlag[] {
  const { applicant, typed, company, by, members } = input;
  const flags: RequestFlag[] = [];
  const site = websiteKey(typed.website, lookups);

  if (by === "name") {
    flags.push(warn("matched-by-name", `Found by company name only — the website they typed (${typed.website}) is not ${company.name}'s (${company.website}).`));
  }
  if (by === "linkedin") {
    flags.push(warn("matched-by-linkedin", `Found by LinkedIn page only — the website and name they typed don't match ${company.name}.`));
  }
  if (by !== "website" && site) {
    flags.push(warn("website-differs", `Typed website ${typed.website}; ${company.name}'s website is ${company.website}.`));
  }
  if (by === "website" && companyNameKey(typed.name, lookups.nameStopwords) !== company.nameKey) {
    flags.push(info("name-differs", `Typed the company name "${typed.name}"; the company is "${company.name}".`));
  }
  const li = linkedInKey(typed.linkedInUrl);
  if (li?.kind === "company" && company.linkedInKey && li.key !== company.linkedInKey) {
    flags.push(info("linkedin-differs", "The LinkedIn company page they gave is not the company's own page."));
  }
  if (site?.sharedHost) {
    flags.push(warn("shared-host", `The website is on a shared host (${typed.website}), which anyone can create.`));
  }

  // S14 — the same person may already be here (or someone is posing as them).
  const name = personNameKey(applicant.name);
  const phone = phoneKey(applicant.phone);
  const liKey = applicant.linkedIn ? linkedInKey(applicant.linkedIn)?.key : undefined;
  for (const m of members) {
    if (m.email.toLowerCase() === applicant.email.toLowerCase()) continue;
    if (name && personNameKey(m.name) === name) {
      flags.push(warn("duplicate-name", `Same name as an existing person here: ${m.name} (${m.email}).`));
    }
    if (phone && phoneKey(m.phone) === phone) {
      flags.push(warn("duplicate-phone", `Same mobile number as ${m.name} (${m.email}).`));
    }
    if (liKey && m.linkedIn && linkedInKey(m.linkedIn)?.key === liKey) {
      flags.push(warn("duplicate-linkedin", `Same LinkedIn profile as ${m.name} (${m.email}).`));
    }
  }

  flags.push(...contactFlags({ email: applicant.email, linkedIn: applicant.linkedIn ?? typed.linkedInUrl }, company.domainKey, lookups));
  return flags;
}

export interface CompanyFlagInput {
  applicant: { email: string };
  typed: CompanyDetailsInput;
  /** Other pending/active companies (not this one). */
  others: MatchableCompany[];
}

/** Flags on a company registration (for the super-admin). */
export function companyRequestFlags(input: CompanyFlagInput, lookups: MatchingLookups): RequestFlag[] {
  const { applicant, typed, others } = input;
  const flags: RequestFlag[] = [];
  const site = websiteKey(typed.website, lookups);
  const nameKey = companyNameKey(typed.name, lookups.nameStopwords);

  for (const c of others.filter((o) => o.nameKey === nameKey)) {
    flags.push(warn("similar-company-name", `A company with the same name is already on HireLens: ${c.name} (${c.website}).`));
  }
  const li = linkedInKey(typed.linkedInUrl);
  if (li?.kind === "company") {
    const owner = others.find((o) => o.linkedInKey === li.key);
    if (owner) flags.push(warn("duplicate-linkedin", `This LinkedIn page already belongs to ${owner.name}.`));
  }
  if (site?.sharedHost) {
    flags.push(warn("shared-host", `The website is on a shared host (${typed.website}), which anyone can create.`));
  }
  flags.push(...contactFlags({ email: applicant.email, linkedIn: typed.linkedInUrl }, site && !site.sharedHost ? site.key : null, lookups));
  return flags;
}
