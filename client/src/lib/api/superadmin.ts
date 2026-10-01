// Super-admin endpoints — the HireLens platform owner GOVERNS companies and
// never reads a company's hiring data (no candidates, resumes, scores,
// notes or boards). Every function takes the acting super-admin's id
// (backend: from the JWT cookie) and checks the role first.
//
//   • review company registrations and company-change requests;
//   • disable / enable a whole company (jobs hidden, its team logged out);
//   • manage the Industry list;
//   • platform counts and the full audit log (audit.ts).

import type { AccessRequestView, CompanyStatus, CompanyView, Industry } from "@shared/types";
import { companyNameKey, linkedInKey, websiteKey } from "@shared/company/normalize";
import { ApiError, clone, latency, maybeFail, nextId } from "./client";
import { audit, findCompany, notify, requireSuperAdmin, sendEmail, sweepExpired } from "./internal";
import { db } from "./store";
import { companyView, REASON_MAX, REASON_MIN, requestView } from "./views";

// -------------------------------------------------------------- overview ---

export interface PlatformOverview {
  companies: Record<CompanyStatus, number>;
  pendingCompanyRequests: number;
  pendingChangeRequests: number;
  users: { candidates: number; recruiters: number; admins: number };
  jobs: { published: number; total: number };
}

/** GET /api/super/overview — counts only. */
export async function getPlatformOverview(superId: string): Promise<PlatformOverview> {
  await latency();
  maybeFail("load the platform overview", "Retry in a moment.");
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
  };
}

// ------------------------------------------------------ company requests ---

/** GET /api/super/requests — company registrations and company changes
 *  waiting for review, oldest first (they expire first). */
export async function getCompanyRequests(superId: string): Promise<AccessRequestView[]> {
  await latency();
  maybeFail("load the requests", "Retry in a moment.");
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
  const req = db.accessRequests.find(
    (r) => r.id === requestId && (r.kind === "company-registration" || r.kind === "company-change")
  );
  if (!req) throw new ApiError("We couldn't find that request.", 404, "Refresh the list.");
  if (req.status !== "pending") {
    throw new ApiError(
      req.status === "expired" ? "This request has expired." : "This request was already decided.",
      409,
      "Refresh the list."
    );
  }
  const company = findCompany(req.companyId);
  const user = db.users.find((u) => u.id === req.userId && !u.deletedAt);
  if (!company || !user) throw new ApiError("This request's company or person no longer exists.", 404, "Refresh the list.");
  return { reviewer, req, company, user };
}

/** POST /api/super/requests/:id/approve */
export async function approveCompanyRequest(superId: string, requestId: string): Promise<AccessRequestView> {
  await latency(420, 760);
  maybeFail("approve this request", "Nothing was changed — try again.");
  const { reviewer, req, company, user } = openCompanyRequest(superId, requestId);
  const now = new Date().toISOString();

  if (req.kind === "company-registration") {
    company.status = "active";
    company.approvedAt = now;
    company.updatedAt = now;
    user.status = "active";
    notify(user.id, "account", `${company.name} is live on HireLens. Add your recruiters to start hiring.`, { href: "/admin/recruiters" });
    // Colleagues who asked to join while the company was pending (B10).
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
      `Hi ${user.name.split(" ")[0]},\n\n${company.name} is now live on HireLens. Log in to add recruiters — or share the recruiter signup page with your team; you'll approve each request.`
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
    sendEmail(user.email, "company-change-decided", "Your company details change was approved", `Hi ${user.name.split(" ")[0]},\n\nHireLens approved the change to ${company.name}'s details. It is live now.`);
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

/** POST /api/super/requests/:id/reject — reason required, sent to the applicant. */
export async function rejectCompanyRequest(superId: string, requestId: string, reason: string): Promise<AccessRequestView> {
  await latency(420, 760);
  maybeFail("reject this request", "Nothing was changed — try again.");
  const text = reason.trim();
  if (text.length < REASON_MIN || text.length > REASON_MAX) {
    throw new ApiError(`Give a reason of ${REASON_MIN}–${REASON_MAX} characters.`, 400, "The applicant sees this reason.");
  }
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
      `Hi ${user.name.split(" ")[0]},\n\nHireLens did not approve ${company.name}.\nReason: ${text}\n\nYou can apply again after ${db.settings.rejectCooldownHours} hours.`
    );
    audit(reviewer, { companyId: company.id, action: "company.rejected", targetType: "company", targetId: company.id, summary: `Rejected ${company.name}: ${text}` });
  } else {
    notify(user.id, "account", `HireLens did not approve your company details change. Reason: ${text}`, { href: "/admin/company" });
    sendEmail(user.email, "company-change-decided", "Your company details change was not approved", `Hi ${user.name.split(" ")[0]},\n\nHireLens did not approve the change to ${company.name}'s details.\nReason: ${text}\n\nYour current details stay as they are.`);
    audit(reviewer, { companyId: company.id, action: "company.change-rejected", targetType: "request", targetId: req.id, summary: `Rejected ${company.name}'s details change: ${text}` });
  }
  req.status = "rejected";
  req.reviewerId = reviewer.id;
  req.reviewedAt = now;
  req.rejectionReason = text;
  return requestView(req);
}

/** Close the recruiter requests waiting on a company that won't go live. */
function closeJoinRequests(companyId: string, why: string) {
  const now = new Date().toISOString();
  for (const r of db.accessRequests) {
    if (r.companyId !== companyId || r.kind !== "recruiter-join" || (r.status !== "pending" && r.status !== "unverified")) continue;
    r.status = "expired";
    const u = db.users.find((x) => x.id === r.userId);
    if (!u) continue;
    u.status = "rejected";
    u.deletedAt = now;
    sendEmail(u.email, "request-expired", "Your HireLens request was closed", `Hi ${u.name.split(" ")[0]},\n\n${why} You can sign up again at any time.`);
  }
}

// -------------------------------------------------------------- companies ---

export interface CompanyListItem extends CompanyView {
  recruiters: number;
  jobs: { published: number; total: number };
}

/** GET /api/super/companies — every company (not rejected ones), with counts. */
export async function getCompanies(superId: string): Promise<CompanyListItem[]> {
  await latency();
  maybeFail("load the companies", "Retry in a moment.");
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

/**
 * PATCH /api/super/companies/:id/status — disable (reason required) or
 * re-enable an approved company. Disabled: its jobs leave the public board,
 * no one can apply, its admin and recruiters are logged out and refused at
 * login, and its open recruiter requests expire. Candidates keep their
 * application records.
 */
export async function setCompanyStatus(
  superId: string,
  companyId: string,
  status: "active" | "disabled",
  reason?: string
): Promise<CompanyView> {
  await latency(420, 760);
  maybeFail("update this company", "Nothing was changed — try again.");
  const reviewer = requireSuperAdmin(superId);
  const company = findCompany(companyId);
  if (!company || company.status === "rejected" || company.status === "pending") {
    throw new ApiError("Only an approved company can be disabled or enabled.", 409, "Review its registration first.");
  }
  if (company.status === status) return companyView(company);
  const now = new Date().toISOString();
  const admin = db.users.find((u) => u.id === company.adminUserId);

  if (status === "disabled") {
    const text = (reason ?? "").trim();
    if (text.length < REASON_MIN || text.length > REASON_MAX) {
      throw new ApiError(`Give a reason of ${REASON_MIN}–${REASON_MAX} characters.`, 400, "The company's admin is emailed this reason.");
    }
    company.status = "disabled";
    company.disabledAt = now;
    for (const r of db.accessRequests) {
      if (r.companyId === company.id && r.kind === "recruiter-join" && (r.status === "pending" || r.status === "unverified")) {
        r.status = "expired";
        const u = db.users.find((x) => x.id === r.userId);
        if (u) {
          u.status = "rejected";
          u.deletedAt = now;
        }
      }
    }
    if (admin) {
      sendEmail(admin.email, "company-disabled", `${company.name} was disabled on HireLens`, `Hi ${admin.name.split(" ")[0]},\n\nHireLens disabled ${company.name}.\nReason: ${text}\n\nYour jobs are hidden and your team can't log in. Contact HireLens support to resolve it.`);
    }
    audit(reviewer, { companyId: company.id, action: "company.disabled", targetType: "company", targetId: company.id, summary: `Disabled ${company.name}: ${text}` });
  } else {
    company.status = "active";
    company.disabledAt = null;
    if (admin) {
      sendEmail(admin.email, "company-disabled", `${company.name} is enabled again`, `Hi ${admin.name.split(" ")[0]},\n\n${company.name} is active on HireLens again. Your team can log in and your published jobs are back on the board.`);
    }
    audit(reviewer, { companyId: company.id, action: "company.enabled", targetType: "company", targetId: company.id, summary: `Enabled ${company.name} again.` });
  }
  company.updatedAt = now;
  return companyView(company);
}

// ------------------------------------------------------------ industries ---

/** GET /api/super/industries — every industry, active or not. */
export async function getAllIndustries(superId: string): Promise<Industry[]> {
  await latency();
  requireSuperAdmin(superId);
  return clone([...db.industries].sort((a, b) => a.order - b.order));
}

function assertIndustryName(name: string, exceptId?: string) {
  const n = name.trim();
  if (n.length < 2 || n.length > 60) throw new ApiError("Use 2–60 characters for the industry name.", 400, "Fix it and save again.");
  if (db.industries.some((i) => i.id !== exceptId && i.name.toLowerCase() === n.toLowerCase())) {
    throw new ApiError(`"${n}" is already on the list.`, 409, "Use a different name.");
  }
  return n;
}

/** POST /api/super/industries */
export async function addIndustry(superId: string, name: string): Promise<Industry> {
  await latency(300, 560);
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

/** PATCH /api/super/industries/:id — rename or (de)activate. Inactive
 *  industries stay on companies that use them but aren't offered at signup. */
export async function updateIndustry(superId: string, id: string, input: { name?: string; active?: boolean }): Promise<Industry> {
  await latency(300, 560);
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
