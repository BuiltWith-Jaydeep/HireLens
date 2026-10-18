// Users and companies as the API returns them (shared/types), built from the
// database rows. Nothing secret or internal crosses this file: no password
// hash, no tokenVersion.
import { OTHER_INDUSTRY_ID } from "@shared/types/index.js";
import type { Company as ApiCompany, User as ApiUser } from "@shared/types/index.js";
import type { Company, Prisma, User } from "../generated/prisma/client.js";
import { prisma } from "./db.js";
import { enums } from "./enums.js";

/** The app's client or a transaction — every helper that writes takes one. */
export type Db = Prisma.TransactionClient;

export type UserWithCompany = User & { company: Company | null };

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export function toApiUser(u: UserWithCompany): ApiUser {
  const out: ApiUser = {
    id: u.id,
    name: u.name,
    email: u.email,
    role: enums.role.fromDb(u.role),
    status: enums.userStatus.fromDb(u.status),
    createdAt: u.createdAt.toISOString(),
    companyId: u.companyId,
    emailVerifiedAt: iso(u.emailVerifiedAt),
  };
  if (u.firstName) out.firstName = u.firstName;
  if (u.surname) out.surname = u.surname;
  if (u.phone) out.phone = u.phone;
  if (u.designation) out.designation = u.designation;
  if (u.linkedIn) out.linkedIn = u.linkedIn;
  // The display name is derived from companyId — never stored on the user.
  if (u.company) out.company = u.company.name;
  return out;
}

export function toApiCompany(c: Company): ApiCompany {
  return {
    id: c.id,
    name: c.name,
    website: c.website,
    domainKey: c.domainKey,
    sharedHost: c.sharedHost,
    linkedInUrl: c.linkedInUrl,
    linkedInKey: c.linkedInKey,
    nameKey: c.nameKey,
    industryId: c.industryId ?? OTHER_INDUSTRY_ID,
    industryOther: c.industryOther,
    size: enums.companySize.fromDb(c.size),
    hqCity: c.hqCity,
    foundedYear: c.foundedYear,
    about: c.about,
    // The logo is a B2 object; /api/files answers with a short-lived link to it.
    logoUrl: c.logoKey ? `/api/files/${c.logoKey}` : null,
    status: enums.companyStatus.fromDb(c.status),
    adminUserId: c.adminUserId,
    rejectionReason: c.rejectionReason,
    approvedAt: iso(c.approvedAt),
    disabledAt: iso(c.disabledAt),
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

/** What login, setup, the gate and /auth/me all answer. */
export interface SessionBody {
  user: ApiUser;
  company: ApiCompany | null;
}

export function sessionBody(u: UserWithCompany): SessionBody {
  return { user: toApiUser(u), company: u.company ? toApiCompany(u.company) : null };
}

/** The live (not deleted) account with this lower-case email. */
export function findLiveUserByEmail(email: string): Promise<UserWithCompany | null> {
  return prisma.user.findFirst({ where: { email, deletedAt: null }, include: { company: true } });
}

export function findUserById(id: string): Promise<UserWithCompany | null> {
  return prisma.user.findUnique({ where: { id }, include: { company: true } });
}

/** Recruiters and admins of a disabled company are locked out with it. */
export function companyIsDisabled(u: UserWithCompany): boolean {
  return (u.role === "admin" || u.role === "recruiter") && u.company?.status === "disabled";
}
