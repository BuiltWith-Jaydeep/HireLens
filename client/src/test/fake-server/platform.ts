// The fake server's approvals, company profile and super-admin screens: the
// in-app mock bodies of the adapters that moved to HTTP in phases.md B8
// (lib/api/{access,companies,superadmin}.ts) and their response shapes (the
// old lib/api/views.ts). The MSW handlers call these with the fake session's
// user as the actor; the real rules live in
// server/src/services/{recruiterRequests,company,superadmin,views}.ts and are
// tested there with Supertest.

import type {
  AccessRequest,
  AccessRequestView,
  AiKeyInfo,
  AiSearchSettings,
  AiSettings,
  AiUsage,
  Company,
  CompanyChange,
  CompanyKeyFieldsInput,
  CompanyListItem,
  CompanyProfileInput,
  CompanyStatus,
  CompanyView,
  EmailGroup,
  EmailUsage,
  HealthReport,
  HealthStatus,
  Industry,
  PlatformOverview,
} from "@shared/types";
import { COMPANY_SIZES, LOOKUP_LISTS, OTHER_INDUSTRY_ID, TIMER_SETTING_KEYS } from "@shared/types";
import type { EditableLookups, LookupList, TimerSettings } from "@shared/types";
import { trendDays } from "@shared/analytics";
import { companyRequestFlags } from "@shared/company/matching";
import { companyNameKey, linkedInKey, normalizeWebsite, parseCompanyWebsite, parseWebUrl, websiteKey } from "@shared/company/normalize";
import { ABOUT_MAX, ABOUT_MIN, REASON_MAX, REASON_MIN, aiKeyAddSchema, aiSettingsSchema, timerSettingsSchema } from "@shared/validation/platform";
import { aiSearchSettingsSchema } from "@shared/validation/search";
import { ApiError } from "../../lib/api/client";
import {
  audit,
  findCompany,
  isoIn,
  ms,
  notify,
  requireAdmin,
  requireSuperAdmin,
  sendEmail,
  superAdmins,
  sweepExpired,
} from "./internal";
import { clone, db, nextId } from "./store";
import { fakeClaimUpload } from "./uploads";

// ------------------------------------------------------- response shapes ---

function industryName(c: Pick<Company, "industryId" | "industryOther">): string {
  if (c.industryId === OTHER_INDUSTRY_ID) return c.industryOther || "Other";
  return db.industries.find((i) => i.id === c.industryId)?.name ?? "Other";
}

/** The open company-change request of a company, if any. */
function openChangeOf(companyId: string): AccessRequest | undefined {
  return db.accessRequests.find((r) => r.companyId === companyId && r.kind === "company-change" && r.status === "pending");
}

function companyView(c: Company): CompanyView {
  const change = openChangeOf(c.id);
  return clone({
    ...c,
    industryName: industryName(c),
    adminName: db.users.find((u) => u.id === c.adminUserId)?.name ?? "—",
    pendingChange: change?.changes ?? null,
    pendingChangeRequestId: change?.id ?? null,
  });
}

function requestView(r: AccessRequest): AccessRequestView {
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

const first = (name: string) => name.split(" ")[0];

function cleanReason(reason: string | undefined, action: string): string {
  const text = (reason ?? "").trim();
  if (text.length < REASON_MIN || text.length > REASON_MAX) {
    throw new ApiError(`Give a reason of ${REASON_MIN}–${REASON_MAX} characters.`, 400, action);
  }
  return text;
}

// ---------------------------------------------- recruiter access requests ---

/** GET /api/admin/recruiter-requests */
export function fakeGetRecruiterRequests(adminId: string): AccessRequestView[] {
  sweepExpired();
  const { company } = requireAdmin(adminId);
  return db.accessRequests
    .filter((r) => r.kind === "recruiter-join" && r.companyId === company.id && r.status === "pending")
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .map(requestView);
}

function openRequest(adminId: string, requestId: string) {
  sweepExpired();
  const { admin, company } = requireAdmin(adminId);
  const req = db.accessRequests.find((r) => r.id === requestId && r.kind === "recruiter-join" && r.companyId === company.id);
  if (!req) throw new ApiError("We couldn't find that request.", 404, "Refresh the list.");
  if (req.status !== "pending") {
    throw new ApiError(req.status === "expired" ? "This request has expired." : "This request was already decided.", 409, "Refresh the list.");
  }
  const user = db.users.find((u) => u.id === req.userId && !u.deletedAt);
  if (!user) throw new ApiError("The person behind this request no longer exists.", 404, "Refresh the list.");
  return { admin, company, req, user };
}

/** POST /api/admin/recruiter-requests/:id/approve */
export function fakeApproveRecruiterRequest(adminId: string, requestId: string): AccessRequestView {
  const { admin, company, req, user } = openRequest(adminId, requestId);
  req.status = "approved";
  req.reviewerId = admin.id;
  req.reviewedAt = new Date().toISOString();
  user.status = "active";

  notify(user.id, "account", `Welcome to ${company.name} on HireLens! Your recruiter account is ready.`, { href: "/recruiter" });
  sendEmail(
    user.email,
    "request-approved",
    `You're in — welcome to ${company.name} on HireLens`,
    `Hi ${first(user.name)},\n\n${admin.name} approved your request. Log in with the email and password you signed up with.`
  );
  audit(admin, {
    companyId: company.id,
    action: "recruiter.approved",
    targetType: "user",
    targetId: user.id,
    summary: `Approved ${user.name} (${user.email}) as a recruiter.`,
  });
  return requestView(req);
}

/** POST /api/admin/recruiter-requests/:id/reject */
export function fakeRejectRecruiterRequest(adminId: string, requestId: string, reason: string | undefined): AccessRequestView {
  const text = cleanReason(reason, "The applicant sees this reason, so keep it clear and polite.");
  const { admin, company, req, user } = openRequest(adminId, requestId);
  req.status = "rejected";
  req.reviewerId = admin.id;
  req.reviewedAt = new Date().toISOString();
  req.rejectionReason = text;
  user.status = "rejected";

  sendEmail(
    user.email,
    "request-rejected",
    `Your request to join ${company.name} was not approved`,
    `Hi ${first(user.name)},\n\n${company.name}'s admin did not approve your request.\nReason: ${text}\n\nYou can apply again after ${db.settings.rejectCooldownHours} hours.`
  );
  audit(admin, {
    companyId: company.id,
    action: "recruiter.rejected",
    targetType: "user",
    targetId: user.id,
    summary: `Rejected ${user.name} (${user.email}): ${text}`,
  });
  return requestView(req);
}

// --------------------------------------------------------- company profile ---

/** GET /api/admin/company */
export function fakeGetMyCompany(adminId: string): CompanyView {
  sweepExpired();
  return companyView(requireAdmin(adminId).company);
}

/** PATCH /api/admin/company */
export function fakeUpdateCompanyProfile(adminId: string, input: CompanyProfileInput): CompanyView {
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
  // A new logo is claimed from the admin's own upload; null removes it; left out keeps it.
  let logoUrl = company.logoUrl;
  if (typeof input.logoKey === "string") {
    fakeClaimUpload(input.logoKey, "logo", admin.id);
    logoUrl = `/api/files/logos/${company.id}/${nextId("logo")}.webp`;
  } else if (input.logoKey === null) {
    logoUrl = null;
  }

  Object.assign(company, {
    logoUrl,
    size: input.size,
    industryId: input.industryId,
    industryOther: input.industryId === OTHER_INDUSTRY_ID ? (input.industryOther ?? "").trim() : null,
    hqCity: input.hqCity.trim(),
    foundedYear: input.foundedYear ?? null,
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

/** POST /api/admin/company/change-requests */
export function fakeRequestCompanyChange(adminId: string, input: CompanyKeyFieldsInput): CompanyView {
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
    if (!parseCompanyWebsite(input.website)) {
      throw new ApiError("The new website doesn't look like a web address.", 400, "Use the full address, e.g. https://yourcompany.com.");
    }
    const key = websiteKey(input.website, db.lookups)!.key;
    const holder = db.companies.find((c) => c.id !== company.id && c.domainKey === key && c.status !== "rejected");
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

// ------------------------------------------------------------ super-admin ---

/** GET /api/super/overview — counts only. */
export function fakeGetPlatformOverview(superId: string): PlatformOverview {
  sweepExpired();
  requireSuperAdmin(superId);
  const count = (s: CompanyStatus) => db.companies.filter((c) => c.status === s).length;
  const live = db.users.filter((u) => !u.deletedAt && u.status !== "pending" && u.status !== "rejected");
  const pending = (kind: string) => db.accessRequests.filter((r) => r.kind === kind && r.status === "pending").length;
  return {
    companies: { pending: count("pending"), active: count("active"), rejected: count("rejected"), disabled: count("disabled") },
    pendingCompanyRequests: pending("company-registration"),
    pendingChangeRequests: pending("company-change"),
    users: {
      candidates: live.filter((u) => u.role === "candidate").length,
      recruiters: live.filter((u) => u.role === "recruiter").length,
      admins: live.filter((u) => u.role === "admin").length,
    },
    jobs: {
      published: db.jobs.filter((j) => j.status === "published").length,
      total: db.jobs.length,
    },
    emailUpdatesOff: [...updatesOff],
  };
}

/** GET /api/super/requests — oldest first (they expire first). */
export function fakeGetCompanyRequests(superId: string): AccessRequestView[] {
  sweepExpired();
  requireSuperAdmin(superId);
  return db.accessRequests
    .filter((r) => (r.kind === "company-registration" || r.kind === "company-change") && r.status === "pending")
    .sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt))
    .map(requestView);
}

function openCompanyRequest(superId: string, requestId: string) {
  sweepExpired();
  const reviewer = requireSuperAdmin(superId);
  const req = db.accessRequests.find((r) => r.id === requestId && (r.kind === "company-registration" || r.kind === "company-change"));
  if (!req) throw new ApiError("We couldn't find that request.", 404, "Refresh the list.");
  if (req.status !== "pending") {
    throw new ApiError(req.status === "expired" ? "This request has expired." : "This request was already decided.", 409, "Refresh the list.");
  }
  const company = findCompany(req.companyId);
  const user = db.users.find((u) => u.id === req.userId && !u.deletedAt);
  if (!company || !user) throw new ApiError("This request's company or person no longer exists.", 404, "Refresh the list.");
  return { reviewer, req, company, user };
}

/** POST /api/super/requests/:id/approve */
export function fakeApproveCompanyRequest(superId: string, requestId: string): AccessRequestView {
  const { reviewer, req, company, user } = openCompanyRequest(superId, requestId);
  const now = new Date().toISOString();

  if (req.kind === "company-registration") {
    company.status = "active";
    company.approvedAt = now;
    company.updatedAt = now;
    user.status = "active";
    notify(user.id, "account", `${company.name} is live on HireLens. Add your recruiters to start hiring.`, { href: "/admin/recruiters" });
    // Colleagues who asked to join while the company was pending.
    const waiting = db.accessRequests.filter((r) => r.companyId === company.id && r.kind === "recruiter-join" && r.status === "pending");
    if (waiting.length) {
      notify(user.id, "access-requested", `${waiting.length} recruiter${waiting.length === 1 ? " is" : "s are"} waiting for your approval to join ${company.name}.`, {
        href: "/admin/recruiters?tab=requests",
      });
    }
    sendEmail(
      user.email,
      "request-approved",
      `${company.name} is approved on HireLens`,
      `Hi ${first(user.name)},\n\n${company.name} is now live on HireLens. Log in to add recruiters — or share the recruiter signup page with your team; you'll approve each request.`
    );
    audit(reviewer, {
      companyId: company.id,
      action: "company.approved",
      targetType: "company",
      targetId: company.id,
      summary: `Approved the company ${company.name} (${company.website}).`,
    });
  } else {
    // A change: re-check the website is still free, then apply.
    const ch = req.changes ?? {};
    if (ch.website) {
      const key = websiteKey(ch.website.to, db.lookups)!;
      const holder = db.companies.find((c) => c.id !== company.id && c.domainKey === key.key && c.status !== "rejected");
      if (holder) throw new ApiError(`That website now belongs to ${holder.name}.`, 409, "Reject this request with that reason.");
      company.website = ch.website.to;
      company.domainKey = key.key;
      company.sharedHost = key.sharedHost;
    }
    if (ch.name) {
      company.name = ch.name.to;
      company.nameKey = companyNameKey(ch.name.to, db.lookups.nameStopwords);
      // Jobs show the company's current name.
      for (const j of db.jobs) if (j.companyId === company.id) j.company = company.name;
      for (const a of db.applications) {
        if (db.jobs.find((j) => j.id === a.jobId)?.companyId === company.id) a.company = company.name;
      }
    }
    if (ch.linkedInUrl) {
      company.linkedInUrl = ch.linkedInUrl.to;
      company.linkedInKey = linkedInKey(ch.linkedInUrl.to)?.key ?? null;
    }
    company.updatedAt = now;
    notify(user.id, "account", "HireLens approved your company details change.", { href: "/admin/company" });
    sendEmail(user.email, "company-change-decided", "Your company details change was approved", `Hi ${first(user.name)},\n\nHireLens approved the change to ${company.name}'s details. It is live now.`);
    audit(reviewer, {
      companyId: company.id,
      action: "company.change-approved",
      targetType: "company",
      targetId: company.id,
      summary: `Approved ${company.name}'s change of ${Object.keys(ch).map((k) => (k === "linkedInUrl" ? "LinkedIn" : k)).join(", ")}.`,
    });
  }
  req.status = "approved";
  req.reviewerId = reviewer.id;
  req.reviewedAt = now;
  return requestView(req);
}

/** Close the recruiter requests waiting on a company that isn't live; each
 *  applicant is told (also when the company is disabled — B8). */
function closeJoinRequests(companyId: string, why: string) {
  const now = new Date().toISOString();
  for (const r of db.accessRequests) {
    if (r.companyId !== companyId || r.kind !== "recruiter-join" || (r.status !== "pending" && r.status !== "unverified")) continue;
    r.status = "expired";
    const u = db.users.find((x) => x.id === r.userId);
    if (!u) continue;
    u.status = "rejected";
    u.deletedAt = now;
    sendEmail(u.email, "request-expired", "Your HireLens request was closed", `Hi ${first(u.name)},\n\n${why} You can sign up again at any time.`);
  }
}

/** POST /api/super/requests/:id/reject */
export function fakeRejectCompanyRequest(superId: string, requestId: string, reason: string | undefined): AccessRequestView {
  const text = cleanReason(reason, "The applicant sees this reason.");
  const { reviewer, req, company, user } = openCompanyRequest(superId, requestId);
  const now = new Date().toISOString();

  if (req.kind === "company-registration") {
    company.status = "rejected";
    company.rejectionReason = text;
    company.updatedAt = now;
    user.status = "rejected";
    closeJoinRequests(company.id, `${company.name} was not approved on HireLens, so your request to join it was closed.`);
    sendEmail(
      user.email,
      "request-rejected",
      `${company.name}'s registration was not approved`,
      `Hi ${first(user.name)},\n\nHireLens did not approve ${company.name}.\nReason: ${text}\n\nYou can apply again after ${db.settings.rejectCooldownHours} hours.`
    );
    audit(reviewer, { companyId: company.id, action: "company.rejected", targetType: "company", targetId: company.id, summary: `Rejected ${company.name}: ${text}` });
  } else {
    notify(user.id, "account", `HireLens did not approve your company details change. Reason: ${text}`, { href: "/admin/company" });
    sendEmail(user.email, "company-change-decided", "Your company details change was not approved", `Hi ${first(user.name)},\n\nHireLens did not approve the change to ${company.name}'s details.\nReason: ${text}\n\nYour current details stay as they are.`);
    audit(reviewer, { companyId: company.id, action: "company.change-rejected", targetType: "request", targetId: req.id, summary: `Rejected ${company.name}'s details change: ${text}` });
  }
  req.status = "rejected";
  req.reviewerId = reviewer.id;
  req.reviewedAt = now;
  req.rejectionReason = text;
  return requestView(req);
}

/** GET /api/super/companies — every company (not rejected ones), with counts. */
export function fakeGetCompanies(superId: string): CompanyListItem[] {
  sweepExpired();
  requireSuperAdmin(superId);
  return db.companies
    .filter((c) => c.status !== "rejected")
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({
      ...companyView(c),
      recruiters: db.users.filter((u) => u.companyId === c.id && u.role === "recruiter" && !u.deletedAt && (u.status === "active" || u.status === "invited")).length,
      jobs: {
        published: db.jobs.filter((j) => j.companyId === c.id && j.status === "published").length,
        total: db.jobs.filter((j) => j.companyId === c.id).length,
      },
    }));
}

/** PATCH /api/super/companies/:id/status */
export function fakeSetCompanyStatus(superId: string, companyId: string, status: "active" | "disabled", reason?: string): CompanyView {
  const reviewer = requireSuperAdmin(superId);
  const company = findCompany(companyId);
  if (!company) throw new ApiError("We couldn't find that company.", 404, "Refresh the list.");
  if (company.status === "rejected" || company.status === "pending") {
    throw new ApiError("Only an approved company can be disabled or enabled.", 409, "Review its registration first.");
  }
  if (company.status === status) return companyView(company);
  const now = new Date().toISOString();
  const admin = db.users.find((u) => u.id === company.adminUserId);

  if (status === "disabled") {
    const text = cleanReason(reason, "The company's admin is emailed this reason.");
    company.status = "disabled";
    company.disabledAt = now;
    closeJoinRequests(company.id, `${company.name} is not active on HireLens at the moment, so your request to join it was closed.`);
    if (admin) {
      sendEmail(admin.email, "company-disabled", `${company.name} was disabled on HireLens`, `Hi ${first(admin.name)},\n\nHireLens disabled ${company.name}.\nReason: ${text}\n\nYour jobs are hidden and your team can't log in. Contact HireLens support to resolve it.`);
    }
    audit(reviewer, { companyId: company.id, action: "company.disabled", targetType: "company", targetId: company.id, summary: `Disabled ${company.name}: ${text}` });
  } else {
    company.status = "active";
    company.disabledAt = null;
    if (admin) {
      notify(admin.id, "account", `${company.name} is active on HireLens again.`, { href: "/admin" });
      sendEmail(admin.email, "company-disabled", `${company.name} is enabled again`, `Hi ${first(admin.name)},\n\n${company.name} is active on HireLens again. Your team can log in and your published jobs are back on the board.`);
    }
    audit(reviewer, { companyId: company.id, action: "company.enabled", targetType: "company", targetId: company.id, summary: `Enabled ${company.name} again.` });
  }
  company.updatedAt = now;
  return companyView(company);
}

// ---------------------------------------------------------------- AI use ---
// The fake server scores with the heuristic and calls no AI, so the counters
// are zero; the two limits are real rows of the settings "table".

/** The fake pool: two keys "set on the server", plus what a test adds. A key is kept as its last 4 characters only. */
const aiKeys: AiKeyInfo[] = [
  { id: "fake-key-1", position: 1, provider: "gemini", source: "env", last4: "g001", state: "working", until: null, calls: 0, failures: 0 },
  { id: "fake-key-2", position: 2, provider: "groq", source: "env", last4: "q001", state: "working", until: null, calls: 0, failures: 0 },
];
const aiKeyList = () => aiKeys.map((k, i) => ({ ...k, position: i + 1 }));

/** POST /api/super/ai/keys */
export function fakeAddAiKey(superId: string, input: unknown): AiUsage {
  const reviewer = requireSuperAdmin(superId);
  const checked = aiKeyAddSchema.safeParse(input);
  if (!checked.success) throw new ApiError(checked.error.issues[0]!.message, 400, "Fix it and try again.");
  const last4 = checked.data.key.slice(-4);
  aiKeys.push({ id: `fake-key-${aiKeys.length + 1}-${last4}`, position: 0, provider: checked.data.provider, source: "app", last4, state: "working", until: null, calls: 0, failures: 0 });
  audit(reviewer, { companyId: null, action: "aikey.added", targetType: "setting", targetId: last4, summary: `Added a ${checked.data.provider === "gemini" ? "Gemini" : "Groq"} key ending in ${last4}.` });
  return fakeGetAiUsage(superId);
}

/** PATCH /api/super/ai/keys/:id */
export function fakeSwitchAiKey(superId: string, keyId: string, disabled: boolean): AiUsage {
  requireSuperAdmin(superId);
  const key = aiKeys.find((k) => k.id === keyId);
  if (!key) throw new ApiError("We couldn't find that key.", 404, "Refresh the page.");
  key.state = disabled ? "off" : "working";
  return fakeGetAiUsage(superId);
}

/** DELETE /api/super/ai/keys/:id */
export function fakeRemoveAiKey(superId: string, keyId: string): AiUsage {
  requireSuperAdmin(superId);
  const at = aiKeys.findIndex((k) => k.id === keyId && k.source === "app");
  if (at < 0) throw new ApiError("We couldn't find that key.", 404, "Refresh the page.");
  aiKeys.splice(at, 1);
  return fakeGetAiUsage(superId);
}

// The fake server sends nothing, so the email screen is quiet and the health
// check always finds everything working.
const FAKE_SENDER = "hirelens.mail@example.com";
const pausedSenders = new Set<string>();
const updatesOff = new Set<EmailGroup>();

/** GET /api/super/email */
export function fakeGetEmailUsage(superId: string): EmailUsage {
  requireSuperAdmin(superId);
  return {
    mode: "log",
    provider: "gmail",
    budgets: { event: 300, notice: 400, code: 480 },
    accounts: [{ address: FAKE_SENDER, paused: pausedSenders.has(FAKE_SENDER), sent: 0, failed: 0, sentWeek: 0 }],
    updates: { candidate: !updatesOff.has("candidate"), company: !updatesOff.has("company") },
    day: { sent: 0, failed: 0, waiting: 0, lost: 0, logged: db.outbox.length, switchedOff: 0 },
    byKind: [],
    history: trendDays(7).map((d) => ({ day: d.key, label: d.label, sent: 0, failed: 0 })),
    failures: [],
    maxTries: 3,
  };
}

/** PATCH /api/super/email/accounts */
export function fakeSetMailAccountPaused(superId: string, input: { address?: string; paused?: boolean }): EmailUsage {
  requireSuperAdmin(superId);
  if (input.address !== FAKE_SENDER) throw new ApiError("We couldn't find that sending account.", 404, "Refresh the page.");
  if (input.paused) pausedSenders.add(FAKE_SENDER);
  else pausedSenders.delete(FAKE_SENDER);
  return fakeGetEmailUsage(superId);
}

/** PATCH /api/super/email/updates */
export function fakeSetEmailGroupSwitch(superId: string, input: { group?: string; on?: boolean }): EmailUsage {
  requireSuperAdmin(superId);
  if (input.group !== "candidate" && input.group !== "company") throw new ApiError("Choose candidate or company updates.", 400);
  if (input.on === false) updatesOff.add(input.group);
  else updatesOff.delete(input.group);
  return fakeGetEmailUsage(superId);
}

/** Are this person's update emails switched off for everyone? */
export function fakeUpdatesPaused(userId: string): boolean {
  const role = db.users.find((u) => u.id === userId)?.role;
  return updatesOff.has(role === "candidate" ? "candidate" : "company");
}

let healthReport: HealthReport | null = null;

/** GET /api/super/health */
export function fakeGetHealth(superId: string): HealthStatus {
  requireSuperAdmin(superId);
  return { report: healthReport, nextAutoAt: null };
}

/** POST /api/super/health/run */
export function fakeRunHealth(superId: string): HealthStatus {
  requireSuperAdmin(superId);
  healthReport = {
    ranAt: new Date().toISOString(),
    by: "manual",
    ai: aiKeyList().map((k) => ({ id: k.id, provider: k.provider, source: k.source, last4: k.last4, state: k.state === "off" ? "off" : "working", detail: k.state === "off" ? "Switched off." : "Answered.", ms: 1 })),
    mail: [{ address: FAKE_SENDER, state: pausedSenders.has(FAKE_SENDER) ? "paused" : "working", detail: "Logged in." }],
    shortage: { ai: false, mail: false },
    emailed: false,
  };
  return fakeGetHealth(superId);
}

/** GET /api/super/ai */
export function fakeGetAiUsage(superId: string): AiUsage {
  requireSuperAdmin(superId);
  const days = trendDays(7);
  const day = days[days.length - 1]!.key;
  return {
    models: { gemini: "gemini-3.5-flash-lite", groq: "openai/gpt-oss-120b" },
    day,
    calls: 0,
    failures: 0,
    byFeature: { match: 0, general: 0, vision: 0 },
    history: days.map((d) => ({ day: d.key, label: d.label, calls: 0, failures: 0 })),
    keys: aiKeyList(),
    canAddKeys: true,
    waiting: { resumes: 0, applications: 0 },
    settings: { aiDailyCalls: db.settings.aiDailyCalls, aiResumeFilesPerDay: db.settings.aiResumeFilesPerDay },
    search: {
      model: "gemini-embedding-2",
      calls: 0,
      failures: 0,
      byUse: { search: 0, store: 0 },
      keys: { working: 1, total: 1 },
      waiting: 0,
      settings: { aiDailyEmbeds: db.settings.aiDailyEmbeds, aiSearchesPerHour: db.settings.aiSearchesPerHour },
    },
  };
}

/** PATCH /api/super/ai/search-settings */
export function fakeUpdateAiSearchSettings(superId: string, input: unknown): AiSearchSettings {
  const reviewer = requireSuperAdmin(superId);
  const checked = aiSearchSettingsSchema.safeParse(input);
  if (!checked.success) throw new ApiError(checked.error.issues[0]!.message, 400, "Fix it and save again.");
  const changed = checked.data.aiDailyEmbeds !== db.settings.aiDailyEmbeds || checked.data.aiSearchesPerHour !== db.settings.aiSearchesPerHour;
  Object.assign(db.settings, checked.data);
  if (changed) {
    audit(reviewer, {
      companyId: null,
      action: "settings.updated",
      targetType: "setting",
      targetId: "ai-search",
      summary: `Changed the smart search limits: ${checked.data.aiDailyEmbeds} embedding calls a day, ${checked.data.aiSearchesPerHour} searches an hour per person.`,
    });
  }
  return { ...checked.data };
}

/** PATCH /api/super/ai/settings */
export function fakeUpdateAiSettings(superId: string, input: unknown): AiSettings {
  const reviewer = requireSuperAdmin(superId);
  const checked = aiSettingsSchema.safeParse(input);
  if (!checked.success) throw new ApiError(checked.error.issues[0]!.message, 400, "Fix it and save again.");
  const changed = checked.data.aiDailyCalls !== db.settings.aiDailyCalls || checked.data.aiResumeFilesPerDay !== db.settings.aiResumeFilesPerDay;
  Object.assign(db.settings, checked.data);
  if (changed) {
    audit(reviewer, {
      companyId: null,
      action: "settings.updated",
      targetType: "setting",
      targetId: "ai",
      summary: `Changed the AI limits: ${checked.data.aiDailyCalls} calls a day, ${checked.data.aiResumeFilesPerDay} resume files a day per candidate.`,
    });
  }
  return { ...checked.data };
}

// ------------------------------------------------------------ industries ---

/** GET /api/super/industries — every industry, active or not. */
export function fakeGetAllIndustries(superId: string): Industry[] {
  requireSuperAdmin(superId);
  return clone([...db.industries].sort((a, b) => a.order - b.order));
}

function assertIndustryName(name: string | undefined, exceptId?: string) {
  const n = (name ?? "").trim();
  if (n.length < 2 || n.length > 60) throw new ApiError("Use 2–60 characters for the industry name.", 400, "Fix it and save again.");
  if (db.industries.some((i) => i.id !== exceptId && i.name.toLowerCase() === n.toLowerCase())) {
    throw new ApiError(`"${n}" is already on the list.`, 409, "Use a different name.");
  }
  return n;
}

/** POST /api/super/industries */
export function fakeAddIndustry(superId: string, name: string | undefined): Industry {
  const reviewer = requireSuperAdmin(superId);
  const n = assertIndustryName(name);
  const row: Industry = {
    id: nextId("ind"),
    name: n,
    active: true,
    order: Math.max(-1, ...db.industries.map((i) => i.order)) + 1,
    createdAt: new Date().toISOString(),
  };
  db.industries.push(row);
  audit(reviewer, { companyId: null, action: "industry.added", targetType: "industry", targetId: row.id, summary: `Added the industry "${n}".` });
  return clone(row);
}

/** PATCH /api/super/industries/:id */
export function fakeUpdateIndustry(superId: string, id: string, input: { name?: string; active?: boolean }): Industry {
  const reviewer = requireSuperAdmin(superId);
  const row = db.industries.find((i) => i.id === id);
  if (!row) throw new ApiError("We couldn't find that industry.", 404, "Refresh the list.");
  if (input.name !== undefined) row.name = assertIndustryName(input.name, id);
  if (input.active !== undefined) row.active = input.active;
  audit(reviewer, {
    companyId: null,
    action: "industry.updated",
    targetType: "industry",
    targetId: id,
    summary: `Updated the industry "${row.name}"${input.active === false ? " (hidden from signup)" : input.active ? " (offered again)" : ""}.`,
  });
  return clone(row);
}

// --------------------------------------------- matching lists and timers (B17) ---

const editableLookups = (): EditableLookups => ({
  sharedHosts: [...db.lookups.sharedHosts].sort((a, b) => a.localeCompare(b)),
  nameStopwords: [...db.lookups.nameStopwords].sort((a, b) => a.localeCompare(b)),
  freeEmailDomains: [...db.lookups.freeEmailDomains].sort((a, b) => a.localeCompare(b)),
});

/** GET /api/super/lookups */
export function fakeGetLookups(superId: string): EditableLookups {
  requireSuperAdmin(superId);
  return editableLookups();
}

function cleanLookup(list: LookupList, typed: unknown): string {
  const value = String(typed ?? "").trim().toLowerCase();
  if (!value) throw new ApiError("Type a value first.", 400, "Enter it, then add it.");
  if (list === "nameStopwords") {
    if (!/^[a-z0-9]{1,40}$/.test(value)) {
      throw new ApiError("An ignored word is one word of letters or digits.", 400, 'Type a single word, for example "holdings".');
    }
    return value;
  }
  const host = (parseWebUrl(value)?.hostname ?? "").toLowerCase().replace(/^www\./, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) {
    throw new ApiError("That doesn't look like a domain.", 400, 'Type a domain such as "example.com".');
  }
  return host;
}

/** POST / DELETE /api/super/lookups/:list — recomputes every company's keys
 *  and refuses a change that would make two companies look the same. */
function fakeChangeLookup(superId: string, list: LookupList, typed: unknown, adding: boolean) {
  const reviewer = requireSuperAdmin(superId);
  if (!(LOOKUP_LISTS as readonly string[]).includes(list)) throw new ApiError("We don't know that list.", 400);
  const value = cleanLookup(list, typed);
  const has = db.lookups[list].includes(value);
  if (adding && has) throw new ApiError(`"${value}" is already in the list.`, 409, "Nothing to add.");
  if (!adding && !has) throw new ApiError(`"${value}" is not in the list.`, 404, "Refresh the page.");
  const before = db.lookups;
  const next = { ...before, [list]: adding ? [...before[list], value] : before[list].filter((v) => v !== value) };

  let companiesUpdated = 0;
  if (list !== "freeEmailDomains") {
    const rekeyed = db.companies.map((c) => {
      const site = websiteKey(c.website, next);
      return {
        c,
        domainKey: site?.key ?? c.domainKey,
        sharedHost: site?.sharedHost ?? c.sharedHost,
        nameKey: companyNameKey(c.name, next.nameStopwords),
        oldNameKey: companyNameKey(c.name, before.nameStopwords),
      };
    });
    const live = rekeyed.filter((r) => r.c.status !== "rejected");
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i]!;
        const b = live[j]!;
        if (a.domainKey === b.domainKey || (a.nameKey === b.nameKey && a.oldNameKey !== b.oldNameKey)) {
          throw new ApiError(
            `This change would make ${a.c.name} and ${b.c.name} look like the same company.`,
            409,
            "Nothing was changed. Leave the list as it is, or sort the two companies out first."
          );
        }
      }
    }
    for (const r of rekeyed) {
      if (r.domainKey === r.c.domainKey && r.sharedHost === r.c.sharedHost && r.nameKey === r.c.nameKey) continue;
      Object.assign(r.c, { domainKey: r.domainKey, sharedHost: r.sharedHost, nameKey: r.nameKey });
      companiesUpdated += 1;
    }
  }
  db.lookups = next;
  audit(reviewer, {
    companyId: null,
    action: adding ? "lookup.added" : "lookup.removed",
    targetType: "setting",
    targetId: list,
    summary: `${adding ? "Added" : "Removed"} "${value}".`,
  });
  return { ...editableLookups(), companiesUpdated };
}

export const fakeAddLookup = (superId: string, list: LookupList, value: unknown) => fakeChangeLookup(superId, list, value, true);
export const fakeRemoveLookup = (superId: string, list: LookupList, value: unknown) => fakeChangeLookup(superId, list, value, false);

const timersOf = (): TimerSettings =>
  Object.fromEntries(TIMER_SETTING_KEYS.map((key) => [key, db.settings[key]])) as unknown as TimerSettings;

/** GET /api/super/settings */
export function fakeGetTimerSettings(superId: string): TimerSettings {
  requireSuperAdmin(superId);
  return timersOf();
}

/** PATCH /api/super/settings */
export function fakeUpdateTimerSettings(superId: string, input: unknown): TimerSettings {
  const reviewer = requireSuperAdmin(superId);
  const checked = timerSettingsSchema.safeParse(input);
  if (!checked.success) throw new ApiError(checked.error.issues[0]!.message, 400, "Fix it and save again.");
  const changed = TIMER_SETTING_KEYS.filter((key) => db.settings[key] !== checked.data[key]);
  if (changed.length > 0) {
    const summary = `Changed the timers: ${changed.map((key) => `${key} ${db.settings[key]} → ${checked.data[key]}`).join(", ")}.`;
    Object.assign(db.settings, checked.data);
    audit(reviewer, { companyId: null, action: "settings.updated", targetType: "setting", targetId: "timers", summary });
  }
  return timersOf();
}
