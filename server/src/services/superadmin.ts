// Super-admin endpoints (signup-and-approval-flow.md §3, §9–§11), ported from
// the mock's superadmin.ts. The HireLens platform owner GOVERNS companies and
// never reads a company's hiring data — no candidates, resumes, scores, notes
// or boards. Nothing here returns more than counts about a company's people.
//
//   • review company registrations and company-change requests;
//   • disable / enable a whole company (its team is signed out);
//   • manage the Industry list;
//   • platform counts.
import { companyNameKey, linkedInKey, websiteKey } from "@shared/company/normalize.js";
import type {
  AccessRequestView,
  CompanyChange,
  CompanyListItem,
  CompanyStatus,
  CompanyView,
  Industry,
  PlatformOverview,
} from "@shared/types/index.js";
import {
  INDUSTRY_NAME_MAX,
  INDUSTRY_NAME_MIN,
  type CompanyStatusBody,
  type IndustryUpdateBody,
} from "@shared/validation/platform.js";
import type { Industry as IndustryRow } from "../generated/prisma/client.js";
import type { Db } from "../lib/accounts.js";
import { audit } from "../lib/audit.js";
import { prisma } from "../lib/db.js";
import { sendEmail, updatesOff } from "../lib/email.js";
import { enums } from "../lib/enums.js";
import { HttpError } from "../lib/errors.js";
import { newId } from "../lib/ids.js";
import { notify } from "../lib/notify.js";
import { getSettings } from "../lib/settings.js";
import type { Actor } from "../middleware/requireAuth.js";
import { alreadyDecided, cleanReason, requestNotFound } from "./recruiterRequests.js";
import { loadLookups } from "./signup.js";
import { sweepExpired } from "./sweep.js";
import {
  changedFields,
  companyInclude,
  companyView,
  firstName,
  loadCompanyView,
  loadRequestView,
  openChanges,
  requestInclude,
  requestView,
  type RequestRow,
} from "./views.js";

// -------------------------------------------------------------- overview ---

/** GET /api/super/overview — counts only. */
export async function getPlatformOverview(): Promise<PlatformOverview> {
  await sweepExpired();
  const [companies, requests, users, jobs, emailsOff] = await Promise.all([
    prisma.company.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.accessRequest.groupBy({ by: ["kind"], where: { status: "pending" }, _count: { _all: true } }),
    // People using HireLens today: active accounts only (not invited, disabled, waiting or turned away).
    prisma.user.groupBy({
      by: ["role"],
      where: { deletedAt: null, status: "active" },
      _count: { _all: true },
    }),
    prisma.job.groupBy({ by: ["status"], _count: { _all: true } }),
    updatesOff(),
  ]);
  const companyCount = (s: CompanyStatus) => companies.find((c) => c.status === enums.companyStatus.toDb(s))?._count._all ?? 0;
  const requestCount = (kind: string) => requests.find((r) => r.kind === kind)?._count._all ?? 0;
  const userCount = (role: string) => users.find((u) => u.role === role)?._count._all ?? 0;
  return {
    companies: {
      pending: companyCount("pending"),
      active: companyCount("active"),
      rejected: companyCount("rejected"),
      disabled: companyCount("disabled"),
    },
    pendingCompanyRequests: requestCount("company_registration"),
    pendingChangeRequests: requestCount("company_change"),
    users: { candidates: userCount("candidate"), recruiters: userCount("recruiter"), admins: userCount("admin") },
    jobs: {
      published: jobs.find((j) => j.status === "published")?._count._all ?? 0,
      total: jobs.reduce((sum, j) => sum + j._count._all, 0),
    },
    emailUpdatesOff: [...emailsOff],
  };
}

// ------------------------------------------------------ company requests ---

/** GET /api/super/requests — company registrations and company changes
 *  waiting for review, oldest first (they expire first). */
export async function listCompanyRequests(): Promise<AccessRequestView[]> {
  await sweepExpired();
  const rows = await prisma.accessRequest.findMany({
    where: { kind: { in: ["company_registration", "company_change"] }, status: "pending" },
    orderBy: { createdAt: "asc" },
    include: requestInclude,
  });
  return rows.map(requestView);
}

async function openCompanyRequest(requestId: string): Promise<RequestRow> {
  await sweepExpired();
  const req = await prisma.accessRequest.findUnique({ where: { id: requestId }, include: requestInclude });
  if (!req || req.kind === "recruiter_join") throw requestNotFound();
  if (req.status !== "pending") throw alreadyDecided(req.status);
  if (req.user.deletedAt) {
    throw new HttpError(404, "This request's company or person no longer exists.", "Refresh the list.");
  }
  return req;
}

const websiteTaken = (holder: string) =>
  new HttpError(409, `That website now belongs to ${holder}.`, "Reject this request with that reason.");

/** POST /api/super/requests/:id/approve */
export async function approveCompanyRequest(actor: Actor, requestId: string): Promise<AccessRequestView> {
  const view = await approveCompanyRequestNow(actor, requestId);
  await settleRequestNotices();
  return view;
}

/** S-028: once no company request is waiting, the "needs your review" notices point at an
 *  empty queue — mark them read so the bell and the list stay honest. */
async function settleRequestNotices(): Promise<void> {
  try {
    const waiting = await prisma.accessRequest.count({
      where: { kind: { in: ["company_registration", "company_change"] }, status: "pending" },
    });
    if (waiting > 0) return;
    await prisma.notification.updateMany({
      where: { href: "/super/requests", read: false, kind: enums.notificationKind.toDb("access-requested") },
      data: { read: true },
    });
  } catch (err) {
    console.error(`[super] could not settle request notices: ${err instanceof Error ? err.message : "unknown error"}`);
  }
}

async function approveCompanyRequestNow(actor: Actor, requestId: string): Promise<AccessRequestView> {
  const req = await openCompanyRequest(requestId);
  const { user, company } = req;
  const now = new Date();
  const claim = (tx: Db) =>
    tx.accessRequest.updateMany({
      where: { id: req.id, status: "pending" },
      data: { status: "approved", reviewerId: actor.id, reviewedAt: now },
    });

  if (req.kind === "company_registration") {
    await prisma.$transaction(async (tx) => {
      // Only if it is still waiting: two reviewers (or the sweep) decide it once.
      if ((await claim(tx)).count !== 1) throw alreadyDecided("approved");
      await tx.company.update({ where: { id: company.id }, data: { status: "active", approvedAt: now } });
      await tx.user.update({ where: { id: user.id }, data: { status: "active" } });
      await notify(
        tx,
        user.id,
        "account",
        `${company.name} is live on HireLens. Add your recruiters to start hiring.`,
        "/admin/recruiters"
      );
      // Colleagues who asked to join while the company was still pending.
      const waiting = await tx.accessRequest.count({
        where: { companyId: company.id, kind: "recruiter_join", status: "pending" },
      });
      if (waiting > 0) {
        await notify(
          tx,
          user.id,
          "access-requested",
          `${waiting} recruiter${waiting === 1 ? " is" : "s are"} waiting for your approval to join ${company.name}.`,
          "/admin/recruiters?tab=requests"
        );
      }
      await sendEmail(tx, {
        to: user.email,
        kind: "request-approved",
        audience: "admin",
        name: firstName(user.name),
        subject: `${company.name} is approved on HireLens`,
        text: `${company.name} is now live on HireLens. Sign in to add recruiters — or share the recruiter signup page with your team; you'll approve each request.`,
        cta: { label: "Sign in", path: "/login" },
      });
      await audit(tx, actor.user, {
        companyId: company.id,
        action: "company.approved",
        targetType: "company",
        targetId: company.id,
        summary: `Approved the company ${company.name} (${company.website}).`,
      });
    });
    return loadRequestView(req.id);
  }

  // A change: check again that the website is still free, then apply it.
  const changes = (req.changes as CompanyChange | null) ?? {};
  const lookups = await loadLookups();
  const site = changes.website ? websiteKey(changes.website.to, lookups) : null;
  if (changes.website) {
    if (!site) throw new HttpError(409, "The new website isn't a web address any more.", "Reject this request with that reason.");
    const holder = await prisma.company.findFirst({
      where: { id: { not: company.id }, domainKey: site.key, status: { not: "rejected" } },
      select: { name: true },
    });
    if (holder) throw websiteTaken(holder.name);
  }
  try {
    await prisma.$transaction(async (tx) => {
      if ((await claim(tx)).count !== 1) throw alreadyDecided("approved");
      await tx.company.update({
        where: { id: company.id },
        data: {
          ...(changes.website && site ? { website: changes.website.to, domainKey: site.key, sharedHost: site.sharedHost } : {}),
          // Jobs and applications show the company's current name: it is read from this row.
          ...(changes.name ? { name: changes.name.to, nameKey: companyNameKey(changes.name.to, lookups.nameStopwords) } : {}),
          ...(changes.linkedInUrl
            ? { linkedInUrl: changes.linkedInUrl.to, linkedInKey: linkedInKey(changes.linkedInUrl.to)?.key ?? null }
            : {}),
        },
      });
      await notify(tx, user.id, "account", "HireLens approved your company details change.", "/admin/company");
      await sendEmail(tx, {
        to: user.email,
        kind: "company-change-decided",
        audience: "admin",
        name: firstName(user.name),
        subject: "Your company details change was approved",
        text: `HireLens approved the change you asked for to ${company.name}'s details. The new details are live.`,
        cta: { label: "Open company profile", path: "/admin/company" },
      });
      await audit(tx, actor.user, {
        companyId: company.id,
        action: "company.change-approved",
        targetType: "company",
        targetId: company.id,
        summary: `Approved ${company.name}'s change of ${changedFields(changes)}.`,
      });
    });
  } catch (err) {
    // Another company took the website between the check and the save.
    if ((err as { code?: string }).code === "P2002") throw websiteTaken("another company");
    throw err;
  }
  return loadRequestView(req.id);
}

/** Close the recruiter requests waiting on a company that isn't (or is no
 *  longer) live: the accounts are closed, the emails free, the people told. */
async function closeJoinRequests(tx: Db, companyId: string, why: string, now: Date): Promise<void> {
  const waiting = await tx.accessRequest.findMany({
    where: { companyId, kind: "recruiter_join", status: { in: ["pending", "unverified"] } },
    include: { user: true },
  });
  for (const join of waiting) {
    await tx.accessRequest.update({ where: { id: join.id }, data: { status: "expired" } });
    await tx.user.update({ where: { id: join.userId }, data: { status: "rejected", deletedAt: now } });
    await sendEmail(tx, {
      to: join.user.email,
      kind: "request-expired",
      audience: "recruiter",
      name: firstName(join.user.name),
      subject: "Your HireLens request was closed",
      text: `${why} Nothing else changed.\n\nYou can send a new request at any time.`,
      cta: { label: "Send a new request", path: "/signup/recruiter" },
    });
  }
}

/** POST /api/super/requests/:id/reject — reason required, sent to the applicant. */
export async function rejectCompanyRequest(actor: Actor, requestId: string, reason: string): Promise<AccessRequestView> {
  const view = await rejectCompanyRequestNow(actor, requestId, reason);
  await settleRequestNotices();
  return view;
}

async function rejectCompanyRequestNow(actor: Actor, requestId: string, reason: string): Promise<AccessRequestView> {
  const text = cleanReason(reason, "The applicant sees this reason.");
  const req = await openCompanyRequest(requestId);
  const { user, company } = req;
  const { rejectCooldownHours } = await getSettings();
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.accessRequest.updateMany({
      where: { id: req.id, status: "pending" },
      data: { status: "rejected", reviewerId: actor.id, reviewedAt: now, rejectionReason: text },
    });
    if (claimed.count !== 1) throw alreadyDecided("rejected");

    if (req.kind === "company_registration") {
      await tx.company.update({ where: { id: company.id }, data: { status: "rejected", rejectionReason: text } });
      await tx.user.update({ where: { id: user.id }, data: { status: "rejected" } });
      await closeJoinRequests(
        tx,
        company.id,
        `${company.name} was not approved on HireLens, so your request to join it was closed.`,
        now
      );
      await sendEmail(tx, {
        to: user.email,
        kind: "request-rejected",
        audience: "admin",
        name: firstName(user.name),
        subject: "An update on your HireLens registration",
        text: `HireLens did not approve ${company.name}. You can apply again after ${rejectCooldownHours} hours.\n\nThe reason given:`,
        quote: text,
      });
      await audit(tx, actor.user, {
        companyId: company.id,
        action: "company.rejected",
        targetType: "company",
        targetId: company.id,
        summary: `Rejected ${company.name}: ${text}`,
      });
      return;
    }
    await notify(tx, user.id, "account", `HireLens did not approve your company details change. Reason: ${text}`, "/admin/company");
    await sendEmail(tx, {
      to: user.email,
      kind: "company-change-decided",
      audience: "admin",
      name: firstName(user.name),
      subject: "Your company details change was not approved",
      text: `HireLens did not approve the change to ${company.name}'s details. Your current details stay as they are.\n\nThe reason given:`,
      quote: text,
      cta: { label: "Open company profile", path: "/admin/company" },
    });
    await audit(tx, actor.user, {
      companyId: company.id,
      action: "company.change-rejected",
      targetType: "request",
      targetId: req.id,
      summary: `Rejected ${company.name}'s details change: ${text}`,
    });
  });
  return loadRequestView(req.id);
}

// -------------------------------------------------------------- companies ---

/** GET /api/super/companies — every company (not rejected ones), with counts. */
export async function listCompanies(): Promise<CompanyListItem[]> {
  await sweepExpired();
  const rows = await prisma.company.findMany({ where: { status: { not: "rejected" } }, include: companyInclude });
  const ids = rows.map((c) => c.id);
  const [changes, recruiters, jobs] = await Promise.all([
    openChanges(ids),
    prisma.user.groupBy({
      by: ["companyId"],
      where: { companyId: { in: ids }, role: "recruiter", deletedAt: null, status: { in: ["active", "invited"] } },
      _count: { _all: true },
    }),
    prisma.job.groupBy({ by: ["companyId", "status"], where: { companyId: { in: ids } }, _count: { _all: true } }),
  ]);
  return rows
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => {
      const own = jobs.filter((j) => j.companyId === c.id);
      return {
        ...companyView(c, changes.get(c.id)),
        recruiters: recruiters.find((r) => r.companyId === c.id)?._count._all ?? 0,
        jobs: {
          published: own.find((j) => j.status === "published")?._count._all ?? 0,
          total: own.reduce((sum, j) => sum + j._count._all, 0),
        },
      };
    });
}

/**
 * PATCH /api/super/companies/:id/status — disable (reason required) or
 * re-enable an approved company. Disabled: its admin and recruiters are signed
 * out and refused at login, and its open recruiter requests are closed.
 * Candidates keep their application records.
 */
export async function setCompanyStatus(actor: Actor, companyId: string, input: CompanyStatusBody): Promise<CompanyView> {
  const company = await prisma.company.findUnique({ where: { id: companyId }, include: { admin: true } });
  if (!company) throw new HttpError(404, "We couldn't find that company.", "Refresh the list.");
  if (company.status === "rejected" || company.status === "pending") {
    throw new HttpError(409, "Only an approved company can be disabled or enabled.", "Review its registration first.");
  }
  if (company.status === input.status) return loadCompanyView(companyId);
  const admin = company.admin;
  const now = new Date();

  if (input.status === "disabled") {
    const text = cleanReason(input.reason ?? "", "The company's admin is emailed this reason.");
    await prisma.$transaction(async (tx) => {
      const moved = await tx.company.updateMany({
        where: { id: companyId, status: "active" },
        data: { status: "disabled", disabledAt: now },
      });
      if (moved.count !== 1) return;
      await closeJoinRequests(
        tx,
        companyId,
        `${company.name} is not active on HireLens at the moment, so your request to join it was closed.`,
        now
      );
      // Every session of its people ends now, on every device.
      await tx.user.updateMany({ where: { companyId }, data: { tokenVersion: { increment: 1 } } });
      await sendEmail(tx, {
        to: admin.email,
        kind: "company-disabled",
        audience: "admin",
        name: firstName(admin.name),
        subject: `${company.name} was disabled on HireLens`,
        text: `HireLens disabled ${company.name}. Nobody from the company can sign in, and your jobs are hidden from candidates. Nothing was deleted. Write to support to resolve it.\n\nThe reason given:`,
        quote: text,
      });
      await audit(tx, actor.user, {
        companyId,
        action: "company.disabled",
        targetType: "company",
        targetId: companyId,
        summary: `Disabled ${company.name}: ${text}`,
      });
    });
    return loadCompanyView(companyId);
  }

  await prisma.$transaction(async (tx) => {
    const moved = await tx.company.updateMany({
      where: { id: companyId, status: "disabled" },
      data: { status: "active", disabledAt: null },
    });
    if (moved.count !== 1) return;
    await notify(tx, admin.id, "account", `${company.name} is active on HireLens again.`, "/admin");
    await sendEmail(tx, {
      to: admin.email,
      kind: "company-enabled",
      audience: "admin",
      name: firstName(admin.name),
      subject: `${company.name} is enabled again`,
      text: `${company.name} is active on HireLens again. Your team can sign in and your published jobs are back on the board.`,
      cta: { label: "Sign in", path: "/login" },
    });
    await audit(tx, actor.user, {
      companyId,
      action: "company.enabled",
      targetType: "company",
      targetId: companyId,
      summary: `Enabled ${company.name} again.`,
    });
  });
  return loadCompanyView(companyId);
}

// ------------------------------------------------------------ industries ---

const toApiIndustry = (i: IndustryRow): Industry => ({
  id: i.id,
  name: i.name,
  active: i.active,
  order: i.order,
  createdAt: i.createdAt.toISOString(),
});

const industryTaken = (name: string) => new HttpError(409, `"${name}" is already on the list.`, "Use a different name.");

/** GET /api/super/industries — every industry, offered or not. */
export async function listIndustries(): Promise<Industry[]> {
  return (await prisma.industry.findMany({ orderBy: { order: "asc" } })).map(toApiIndustry);
}

async function assertIndustryName(name: string, exceptId?: string): Promise<string> {
  const n = name.trim();
  if (n.length < INDUSTRY_NAME_MIN || n.length > INDUSTRY_NAME_MAX) {
    throw new HttpError(400, `Use ${INDUSTRY_NAME_MIN}–${INDUSTRY_NAME_MAX} characters for the industry name.`, "Fix it and save again.");
  }
  const same = await prisma.industry.findUnique({ where: { nameKey: n.toLowerCase() }, select: { id: true } });
  if (same && same.id !== exceptId) throw industryTaken(n);
  return n;
}

/** Two saves of one name at the same moment: the database lets one through. */
function nameRace(err: unknown, name: string): never {
  if ((err as { code?: string }).code === "P2002") throw industryTaken(name);
  throw err;
}

/** POST /api/super/industries */
export async function addIndustry(actor: Actor, name: string): Promise<Industry> {
  const n = await assertIndustryName(name);
  const last = await prisma.industry.aggregate({ _max: { order: true } });
  const id = newId("industry");
  try {
    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.industry.create({
        data: { id, name: n, nameKey: n.toLowerCase(), active: true, order: (last._max.order ?? -1) + 1 },
      });
      await audit(tx, actor.user, {
        companyId: null,
        action: "industry.added",
        targetType: "industry",
        targetId: id,
        summary: `Added the industry "${n}".`,
      });
      return created;
    });
    return toApiIndustry(row);
  } catch (err) {
    nameRace(err, n);
  }
}

/** PATCH /api/super/industries/:id — rename or (de)activate. An inactive
 *  industry stays on the companies that use it but isn't offered at signup. */
export async function updateIndustry(actor: Actor, id: string, input: IndustryUpdateBody): Promise<Industry> {
  const existing = await prisma.industry.findUnique({ where: { id } });
  if (!existing) throw new HttpError(404, "We couldn't find that industry.", "Refresh the list.");
  const name = input.name !== undefined ? await assertIndustryName(input.name, id) : existing.name;
  try {
    const row = await prisma.$transaction(async (tx) => {
      const updated = await tx.industry.update({
        where: { id },
        data: { name, nameKey: name.toLowerCase(), ...(input.active !== undefined ? { active: input.active } : {}) },
      });
      await audit(tx, actor.user, {
        companyId: null,
        action: "industry.updated",
        targetType: "industry",
        targetId: id,
        summary: `Updated the industry "${name}"${input.active === false ? " (hidden from signup)" : input.active ? " (offered again)" : ""}.`,
      });
      return updated;
    });
    return toApiIndustry(row);
  } catch (err) {
    nameRace(err, name);
  }
}
