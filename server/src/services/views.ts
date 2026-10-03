// Response shapes shared by the review screens (company admin + super-admin)
// — ported from the mock's views.ts. Built field by field from the rows, so
// nothing internal (a password hash, a tokenVersion) can ride along.
import type {
  AccessRequestView,
  CompanyChange,
  CompanyView,
  RequestFlag,
  SubmittedCompanyDetails,
} from "@shared/types/index.js";
import type { AccessRequest, Company, Industry, User } from "../generated/prisma/client.js";
import { toApiCompany } from "../lib/accounts.js";
import { prisma } from "../lib/db.js";
import { enums } from "../lib/enums.js";
import { HttpError } from "../lib/errors.js";
import type { Actor } from "../middleware/requireAuth.js";

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** A first name for "Hi Kiran," in an email. */
export const firstName = (name: string) => name.split(" ")[0] ?? name;

/** "name", "website", "LinkedIn" — the changed fields, as people call them. */
export const changedFields = (changes: CompanyChange) =>
  Object.keys(changes)
    .map((k) => (k === "linkedInUrl" ? "LinkedIn" : k))
    .join(", ");

/** The company the actor acts for (set for every admin and recruiter). */
export function companyIdOf(actor: Actor): string {
  if (!actor.companyId) throw new HttpError(403, "You don't have access to this.", "Go back to your dashboard.");
  return actor.companyId;
}

export function industryName(c: Pick<Company, "industryOther"> & { industry: Pick<Industry, "name"> | null }): string {
  return c.industry?.name ?? (c.industryOther || "Other");
}

// --------------------------------------------------------------- requests ---

export const requestInclude = { user: true, company: { include: { industry: true } } } as const;
export type RequestRow = AccessRequest & { user: User; company: Company & { industry: Industry | null } };

/** A request with what the review screen needs to show. */
export function requestView(r: RequestRow): AccessRequestView {
  const kind = enums.accessRequestKind.fromDb(r.kind);
  const { user: u, company: c } = r;
  const view: AccessRequestView = {
    id: r.id,
    kind,
    status: enums.accessRequestStatus.fromDb(r.status),
    userId: r.userId,
    companyId: r.companyId,
    matchedBy: r.matchedBy ? enums.matchedBy.fromDb(r.matchedBy) : null,
    submitted: (r.submitted as SubmittedCompanyDetails | null) ?? null,
    changes: (r.changes as CompanyChange | null) ?? null,
    flags: (r.flags as unknown as RequestFlag[]) ?? [],
    verifiedAt: iso(r.verifiedAt),
    reviewerId: r.reviewerId,
    reviewedAt: iso(r.reviewedAt),
    rejectionReason: r.rejectionReason,
    expiresAt: r.expiresAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
    applicant: { name: u.name, email: u.email, emailVerified: Boolean(u.emailVerifiedAt) },
    companyName: c.name,
    companyWebsite: c.website,
  };
  if (u.phone) view.applicant.phone = u.phone;
  if (u.designation) view.applicant.designation = u.designation;
  if (u.linkedIn) view.applicant.linkedIn = u.linkedIn;
  // A new company: the reviewer reads the whole profile it registered with.
  if (kind === "company-registration") {
    view.company = {
      industryName: industryName(c),
      size: enums.companySize.fromDb(c.size),
      hqCity: c.hqCity,
      foundedYear: c.foundedYear,
      about: c.about,
      linkedInUrl: c.linkedInUrl,
      logoUrl: c.logoKey ? `/api/files/${c.logoKey}` : null,
    };
  }
  return view;
}

export async function loadRequestView(id: string): Promise<AccessRequestView> {
  const row = await prisma.accessRequest.findUnique({ where: { id }, include: requestInclude });
  if (!row) throw new HttpError(404, "We couldn't find that request.", "Refresh the list.");
  return requestView(row);
}

// -------------------------------------------------------------- companies ---

export const companyInclude = { industry: true, admin: { select: { name: true } } } as const;
export type CompanyRow = Company & { industry: Industry | null; admin: { name: string } };

/** The open name / website / LinkedIn change of each of these companies. */
export async function openChanges(companyIds: string[]): Promise<Map<string, AccessRequest>> {
  if (companyIds.length === 0) return new Map();
  const rows = await prisma.accessRequest.findMany({
    where: { companyId: { in: companyIds }, kind: "company_change", status: "pending" },
  });
  return new Map(rows.map((r) => [r.companyId, r]));
}

/** What the company pages show: the row plus display names. */
export function companyView(c: CompanyRow, change: AccessRequest | undefined): CompanyView {
  return {
    ...toApiCompany(c),
    industryName: industryName(c),
    adminName: c.admin.name,
    pendingChange: (change?.changes as CompanyChange | null | undefined) ?? null,
    pendingChangeRequestId: change?.id ?? null,
  };
}

export async function loadCompanyView(companyId: string): Promise<CompanyView> {
  const row = await prisma.company.findUnique({ where: { id: companyId }, include: companyInclude });
  if (!row) throw new HttpError(404, "We couldn't find that company.", "Refresh the list.");
  return companyView(row, (await openChanges([companyId])).get(companyId));
}
