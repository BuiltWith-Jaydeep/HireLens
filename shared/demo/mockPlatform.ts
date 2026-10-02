// Seed rows for the platform tables: lookups, settings, companies, access
// requests, pipeline templates, audit log. Same rule as mockData.ts — NEVER
// import this from a page; go through lib/api/*.
//
// Every value here is a database row in the backend phase: the base rows come
// from baseData.ts (server base seed, every environment); the rest is the demo
// world (server demo seed, dev + tests only). Nothing in the UI hard-codes these lists.
//
// Demo world:
//   co-1 HireLens Labs      IT & Software      active   (Neha = admin)
//   co-2 Threadline Apparel Retail & Fashion   active   (Ritu = admin)
//   co-3 Brew & Bloom Cafe  Food & Beverage    active   (Farida = admin)
//   co-4 GreenLeaf Organics Agriculture        pending  → super-admin review
//   co-5 Sunrise Tutors     Education          pending  → flagged (Google Sites
//                                                          + Gmail + personal LinkedIn)
//   Recruiter requests at co-1: Nikhil (clean) and a fake "Amit Verma"
//   (matched by name only, Gmail, same name + mobile as the real Amit).

import type {
  AccessRequest,
  AppNotification,
  AuditEntry,
  Company,
  CompanySize,
  Industry,
  MatchingLookups,
  PipelineTemplate,
  PlatformSettings,
} from "../types/index.js";
import { companyNameKey, linkedInKey, normalizeWebsite, websiteKey } from "../company/normalize.js";
import { companyRequestFlags, recruiterRequestFlags } from "../company/matching.js";
import { daysAgo, mockUsers } from "./mockData.js";
import { BASE_INDUSTRIES, BASE_LOOKUPS, BASE_SETTINGS, GLOBAL_TEMPLATES, SUPERADMIN_ID } from "./baseData.js";

const DAY = 86400000;
const plusDays = (iso: string, days: number) => new Date(+new Date(iso) + days * DAY).toISOString();

// ------------------------------------------------- base data (every env) ---
// Settings, lookups, industries and global templates come from baseData.ts —
// the same rows the server's base seed writes in every environment.

export const mockSettings: PlatformSettings = { ...BASE_SETTINGS };

export const mockLookups: MatchingLookups = {
  sharedHosts: [...BASE_LOOKUPS.sharedHosts],
  secondLevelSuffixes: [...BASE_LOOKUPS.secondLevelSuffixes],
  nameStopwords: [...BASE_LOOKUPS.nameStopwords],
  freeEmailDomains: [...BASE_LOOKUPS.freeEmailDomains],
};

export const mockIndustries: Industry[] = BASE_INDUSTRIES.map(([id, name], order) => ({
  id,
  name,
  active: true,
  order,
  createdAt: daysAgo(400),
}));

// ------------------------------------------------------------- companies ---

interface CompanySeed {
  id: string;
  name: string;
  website: string;
  linkedInUrl: string;
  industryId: string;
  size: CompanySize;
  hqCity: string;
  foundedYear: number | null;
  about: string;
  adminUserId: string;
  status: Company["status"];
  days: number;
}

function company(s: CompanySeed): Company {
  const site = websiteKey(s.website, mockLookups)!;
  const created = daysAgo(s.days);
  return {
    id: s.id,
    name: s.name,
    website: normalizeWebsite(s.website),
    domainKey: site.key,
    sharedHost: site.sharedHost,
    linkedInUrl: s.linkedInUrl,
    linkedInKey: linkedInKey(s.linkedInUrl)?.key ?? null,
    nameKey: companyNameKey(s.name, mockLookups.nameStopwords),
    industryId: s.industryId,
    industryOther: null,
    size: s.size,
    hqCity: s.hqCity,
    foundedYear: s.foundedYear,
    about: s.about,
    logoUrl: null,
    status: s.status,
    adminUserId: s.adminUserId,
    rejectionReason: null,
    approvedAt: s.status === "active" ? plusDays(created, 1) : null,
    disabledAt: null,
    createdAt: created,
    updatedAt: created,
  };
}

export const mockCompanies: Company[] = [
  company({
    id: "co-1",
    name: "HireLens Labs",
    website: "https://hirelens.com",
    linkedInUrl: "https://www.linkedin.com/company/hirelens-labs",
    industryId: "it-software",
    size: "11-50",
    hqCity: "Bengaluru",
    foundedYear: 2024,
    about:
      "HireLens Labs builds hiring software for small teams. We are a product company of engineers and designers who care about fair, well-run hiring.",
    adminUserId: "u-admin-1",
    status: "active",
    days: 221,
  }),
  company({
    id: "co-2",
    name: "Threadline Apparel",
    website: "threadline.in",
    linkedInUrl: "https://www.linkedin.com/company/threadline-apparel",
    industryId: "retail-fashion",
    size: "11-50",
    hqCity: "Pune",
    foundedYear: 2022,
    about:
      "Threadline is a Pune clothing label making everyday wear with local karigars. Two stores, one workshop and a growing online shop.",
    adminUserId: "u-admin-2",
    status: "active",
    days: 121,
  }),
  company({
    id: "co-3",
    name: "Brew & Bloom Cafe",
    website: "https://www.brewandbloom.in",
    linkedInUrl: "https://www.linkedin.com/company/brew-and-bloom",
    industryId: "food-beverage",
    size: "51-200",
    hqCity: "Mumbai",
    foundedYear: 2019,
    about:
      "Brew & Bloom runs six neighbourhood cafes across Mumbai — specialty coffee, fresh bakes and a lot of plants.",
    adminUserId: "u-admin-3",
    status: "active",
    days: 101,
  }),
  company({
    id: "co-4",
    name: "GreenLeaf Organics",
    website: "https://greenleaf.co.in",
    linkedInUrl: "https://www.linkedin.com/company/greenleaf-organics",
    industryId: "agriculture",
    size: "11-50",
    hqCity: "Nashik",
    foundedYear: 2021,
    about:
      "GreenLeaf works with 400 farmers around Nashik to grow and deliver certified organic vegetables and grapes to city homes.",
    adminUserId: "u-admin-4",
    status: "pending",
    days: 1,
  }),
  company({
    id: "co-5",
    name: "Sunrise Tutors",
    website: "https://sites.google.com/view/sunrise-tutors",
    linkedInUrl: "https://www.linkedin.com/in/lata-iyer",
    industryId: "education",
    size: "1-10",
    hqCity: "Chennai",
    foundedYear: null,
    about: "Home tuition classes for school students in maths and science, run from our centre in Adyar.",
    adminUserId: "u-admin-5",
    status: "pending",
    days: 2,
  }),
];

// ------------------------------------------------------- access requests ---

const userById = (id: string) => mockUsers.find((u) => u.id === id)!;
const companyById = (id: string) => mockCompanies.find((c) => c.id === id)!;

function companyRegistration(id: string, companyId: string): AccessRequest {
  const c = companyById(companyId);
  const admin = userById(c.adminUserId);
  const verifiedAt = admin.emailVerifiedAt!;
  return {
    id,
    kind: "company-registration",
    status: "pending",
    userId: admin.id,
    companyId,
    matchedBy: null,
    submitted: { name: c.name, website: c.website, linkedInUrl: c.linkedInUrl },
    changes: null,
    flags: companyRequestFlags(
      {
        applicant: { email: admin.email },
        typed: { name: c.name, website: c.website, linkedInUrl: c.linkedInUrl },
        others: mockCompanies.filter((o) => o.id !== companyId && (o.status === "active" || o.status === "pending")),
      },
      mockLookups
    ),
    verifiedAt,
    reviewerId: null,
    reviewedAt: null,
    rejectionReason: null,
    expiresAt: plusDays(verifiedAt, mockSettings.pendingTtlDays),
    createdAt: admin.createdAt,
  };
}

function recruiterJoin(
  id: string,
  userId: string,
  typed: { name: string; website: string; linkedInUrl: string },
  by: "website" | "name" | "linkedin"
): AccessRequest {
  const u = userById(userId);
  const c = companyById(u.companyId!);
  const members = mockUsers.filter((m) => m.companyId === c.id && m.id !== u.id && m.status !== "rejected");
  const verifiedAt = u.emailVerifiedAt!;
  return {
    id,
    kind: "recruiter-join",
    status: "pending",
    userId,
    companyId: c.id,
    matchedBy: by,
    submitted: { ...typed, industryId: c.industryId, size: c.size, hqCity: c.hqCity },
    changes: null,
    flags: recruiterRequestFlags(
      {
        applicant: {
          name: u.name,
          email: u.email,
          ...(u.phone ? { phone: u.phone } : {}),
          ...(u.linkedIn ? { linkedIn: u.linkedIn } : {}),
        },
        typed,
        company: c,
        by,
        members,
      },
      mockLookups
    ),
    verifiedAt,
    reviewerId: null,
    reviewedAt: null,
    rejectionReason: null,
    expiresAt: plusDays(verifiedAt, mockSettings.pendingTtlDays),
    createdAt: u.createdAt,
  };
}

export const mockAccessRequests: AccessRequest[] = [
  companyRegistration("req-1", "co-4"),
  companyRegistration("req-2", "co-5"),
  recruiterJoin(
    "req-3",
    "u-rec-7",
    { name: "HireLens Labs", website: "https://careers.hirelens.com", linkedInUrl: "https://www.linkedin.com/company/hirelens-labs" },
    "website"
  ),
  recruiterJoin(
    "req-4",
    "u-rec-8",
    { name: "HireLens Labs Pvt Ltd", website: "https://hirelens-careers.com", linkedInUrl: "https://www.linkedin.com/in/amit-verma-hr" },
    "name"
  ),
];

// ------------------------------------------------------------ templates ---

export const mockTemplates: PipelineTemplate[] = [
  ...GLOBAL_TEMPLATES.map(
    (t): PipelineTemplate => ({
      id: t.id,
      name: t.name,
      description: t.description,
      stages: [...t.stages],
      ...(t.examStages ? { examStages: [...t.examStages] } : {}),
      scope: "global",
      companyId: null,
      createdById: SUPERADMIN_ID,
      ...(t.isDefault ? { isDefault: true } : {}),
      createdAt: daysAgo(300),
    })
  ),
  // A company's own template (only Brew & Bloom Cafe sees it).
  {
    id: "tpl-co3-crew",
    name: "Cafe crew",
    description: "Our usual hiring for baristas and floor staff.",
    stages: ["Applied", "Phone call", "Trial shift", "Hired"],
    scope: "company",
    companyId: "co-3",
    createdById: "u-rec-6",
    createdAt: daysAgo(50),
  },
];

// ------------------------------------------------------------ audit log ---

const seededAudit: AuditEntry[] = [
  ...mockCompanies
    .filter((c) => c.status === "active")
    .map((c): AuditEntry => ({
      id: `audit-approve-${c.id}`,
      actorId: "u-super-1",
      actorName: "Rhea Menon",
      actorRole: "superadmin",
      companyId: c.id,
      action: "company.approved",
      targetType: "company",
      targetId: c.id,
      summary: `Approved the company ${c.name} (${c.website}).`,
      createdAt: c.approvedAt!,
    })),
  {
    id: "audit-rec-3",
    actorId: "u-admin-1",
    actorName: "Neha Kapoor",
    actorRole: "admin",
    companyId: "co-1",
    action: "recruiter.created",
    targetType: "user",
    targetId: "u-rec-3",
    summary: "Created the recruiter account Rajesh Nair (rajesh@hirelens.com).",
    createdAt: daysAgo(4),
  },
  {
    id: "audit-rec-4",
    actorId: "u-admin-1",
    actorName: "Neha Kapoor",
    actorRole: "admin",
    companyId: "co-1",
    action: "user.disabled",
    targetType: "user",
    targetId: "u-rec-4",
    summary: "Disabled Farhan Ali (farhan@hirelens.com).",
    createdAt: daysAgo(20),
  },
  ...mockAccessRequests.map((r): AuditEntry => {
    const u = userById(r.userId);
    return {
      id: `audit-${r.id}`,
      actorId: u.id,
      actorName: u.name,
      actorRole: u.role,
      companyId: r.companyId,
      action: r.kind === "company-registration" ? "company.registered" : "recruiter.requested",
      targetType: "request",
      targetId: r.id,
      summary:
        r.kind === "company-registration"
          ? `Registered ${companyById(r.companyId).name} and verified ${u.email}.`
          : `Asked to join ${companyById(r.companyId).name} as a recruiter (${u.email}).`,
      createdAt: r.verifiedAt!,
    };
  }),
];

export const mockAuditLog: AuditEntry[] = seededAudit.sort(
  (a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)
);

// --------------------------------------------------------- notifications ---

export const mockPlatformNotifications: AppNotification[] = mockAccessRequests.map((r): AppNotification => {
  const u = userById(r.userId);
  const c = companyById(r.companyId);
  return r.kind === "company-registration"
    ? {
        id: `n-${r.id}`,
        userId: "u-super-1",
        kind: "access-requested",
        message: `${u.name} registered ${c.name} (${c.website}) and is waiting for review.`,
        read: false,
        href: "/super/requests",
        createdAt: r.verifiedAt!,
      }
    : {
        id: `n-${r.id}`,
        userId: c.adminUserId,
        kind: "access-requested",
        message: `${u.name} (${u.email}) asked to join ${c.name} as a recruiter.`,
        read: false,
        href: "/admin/recruiters?tab=requests",
        createdAt: r.verifiedAt!,
      };
});
