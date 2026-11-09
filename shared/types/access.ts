// Access requests — every self-signup that needs a human "yes", and every
// change to a company's identity fields. One table, three kinds:
//
//   company-registration  a CEO registers a company → a HireLens super-admin
//   recruiter-join        a recruiter asks to join a company → that company's admin
//   company-change        an admin asks to change name / website / LinkedIn
//                         → a HireLens super-admin
//
// Life cycle: unverified (email code not entered yet) → pending (waiting for
// the reviewer) → approved | rejected. Unverified requests expire after
// `unverifiedTtlHours`, pending ones after `pendingTtlDays` (PlatformSettings).

export type AccessRequestKind = "company-registration" | "recruiter-join" | "company-change";

export type AccessRequestStatus = "unverified" | "pending" | "approved" | "rejected" | "expired";

/** How a recruiter's company was found (docs: website → name → LinkedIn). */
export type MatchedBy = "website" | "name" | "linkedin";

/** What `POST /auth/recruiter-requests` answers beside the code's email: the
 *  company the typed details matched, for the "Matched by website · Name" stamp
 *  and the "waits until HireLens approves the company" line. Only the name,
 *  the way it was found and whether HireLens still has to approve it — the
 *  same facts anyone sees on the public board. */
export interface MatchedCompanyStamp {
  name: string;
  by: MatchedBy;
  /** True while HireLens has not yet approved the company. */
  pending: boolean;
}

/** A warning shown to the reviewer. Flags never block anything by
 *  themselves — the reviewer decides (S3-style evidence, not automation). */
export type RequestFlagCode =
  | "shared-host"
  | "website-differs"
  | "name-differs"
  | "linkedin-differs"
  | "matched-by-name"
  | "matched-by-linkedin"
  | "duplicate-name"
  | "duplicate-phone"
  | "duplicate-linkedin"
  | "personal-linkedin"
  | "similar-company-name"
  | "free-email"
  | "email-domain-differs";

export interface RequestFlag {
  code: RequestFlagCode;
  /** Plain words for the reviewer. */
  message: string;
  severity: "warning" | "info";
}

/** What the applicant typed about the company (kept for the reviewer even
 *  when the company's own profile wins — the admin's version is the truth). */
export interface SubmittedCompanyDetails {
  name: string;
  website: string;
  linkedInUrl: string;
  industryId?: string;
  industryOther?: string | null;
  size?: string;
  hqCity?: string;
  about?: string;
}

/** A company-change request's before/after values. */
export interface CompanyChange {
  name?: { from: string; to: string };
  website?: { from: string; to: string };
  linkedInUrl?: { from: string; to: string };
}

export interface AccessRequest {
  id: string;
  kind: AccessRequestKind;
  status: AccessRequestStatus;
  /** The applicant (the new user, or the admin asking for a change). */
  userId: string;
  companyId: string;
  matchedBy: MatchedBy | null;
  submitted: SubmittedCompanyDetails | null;
  changes: CompanyChange | null;
  flags: RequestFlag[];
  verifiedAt: string | null;
  reviewerId: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  /** When an unverified or pending request lapses. */
  expiresAt: string;
  createdAt: string;
}

/** A request with what the review screen needs to show. */
export interface AccessRequestView extends AccessRequest {
  applicant: {
    name: string;
    email: string;
    phone?: string;
    designation?: string;
    linkedIn?: string;
    emailVerified: boolean;
  };
  companyName: string;
  companyWebsite: string;
  /** For company-registration: the full pending company profile. */
  company?: {
    industryName: string;
    size: string;
    hqCity: string;
    foundedYear: number | null;
    about: string;
    linkedInUrl: string;
    logoUrl: string | null;
  };
}

export const MATCHED_BY_LABEL: Record<MatchedBy, string> = {
  website: "Matched by website",
  name: "Matched by company name",
  linkedin: "Matched by LinkedIn page",
};

export const ACCESS_KIND_LABEL: Record<AccessRequestKind, string> = {
  "company-registration": "New company",
  "recruiter-join": "Recruiter joining",
  "company-change": "Company details change",
};
