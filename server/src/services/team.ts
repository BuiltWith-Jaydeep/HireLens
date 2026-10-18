// Team management — the company admin's recruiters (phases.md B9), ported from
// the mock's users.ts. Every function works ONLY inside the acting admin's
// company: another company's person answers the same 404 as a missing one.
//
// Recruiters join in two ways: self-signup + approval (recruiterRequests.ts),
// or created here with a temporary password. The temporary password is made
// on the server, stored only as a bcrypt hash, answered ONCE to the admin and
// never written to a log, an email or the audit log; it works for
// TEMP_PASSWORD_DAYS, and the first login with it forces an email code and the
// recruiter's own password (setup.ts).
//
// Nobody's jobs are left without an owner who can work them: disabling or
// deleting a recruiter who owns any non-closed job (published, closing or
// draft) requires reassigning them to another ACTIVE recruiter of the company.
import { randomInt } from "node:crypto";
import { FINAL_STAGE_ID } from "@shared/pipeline.js";
import { indianMobile } from "@shared/validation/fieldRules.js";
import type { RecruiterSummary, RecruiterWithPassword, User as ApiUser } from "@shared/types/index.js";
import { TEMP_PASSWORD_DAYS, USERS_CANDIDATE_PAGE, type RecruiterInputBody, type UserStatusBody } from "@shared/validation/platform.js";
import type { User } from "../generated/prisma/client.js";
import { toApiUser, type Db, type UserWithCompany } from "../lib/accounts.js";
import { audit } from "../lib/audit.js";
import { prisma } from "../lib/db.js";
import { sendEmail } from "../lib/email.js";
import { enums } from "../lib/enums.js";
import { HttpError } from "../lib/errors.js";
import { newId } from "../lib/ids.js";
import { notify } from "../lib/notify.js";
import { hashPassword } from "../lib/password.js";
import { limitKey, RECRUITER_CREATE_RULE, spend } from "../lib/rateLimit.js";
import type { Actor } from "../middleware/requireAuth.js";
import { latestSignupRequest } from "./login.js";
import { closeUnverifiedSignup } from "./signup.js";
import { removeFiles } from "./signupFiles.js";
import { sweepExpired } from "./sweep.js";
import { companyIdOf, firstName } from "./views.js";

/** The team: pending and rejected signups live in Access requests, not here. */
const TEAM_STATUSES = ["active", "invited", "disabled"] as const;

const recruiterNotFound = () =>
  new HttpError(404, "We couldn't find that recruiter — they may have been deleted.", "Go back to the recruiter list.");
const accountNotFound = () => new HttpError(404, "We couldn't find that account.", "Refresh the list.");

const plural = (n: number) => `${n} job${n === 1 ? "" : "s"}`;

/** One of the actor's own team, or the 404. */
async function findRecruiter(actor: Actor, id: string): Promise<UserWithCompany> {
  const user = await prisma.user.findFirst({
    where: { id, role: "recruiter", companyId: companyIdOf(actor), deletedAt: null, status: { in: [...TEAM_STATUSES] } },
    include: { company: true },
  });
  if (!user) throw recruiterNotFound();
  return user;
}

// ------------------------------------------------------------------ reads ---

/** GET /api/admin/users — the company's admin and recruiters, plus the newest
 *  candidates who applied to one of its jobs (name, email and status only). */
export async function listUsers(actor: Actor): Promise<ApiUser[]> {
  const companyId = companyIdOf(actor);
  const [team, candidates] = await Promise.all([
    prisma.user.findMany({
      where: {
        companyId,
        deletedAt: null,
        role: { in: ["admin", "recruiter"] },
        status: { not: "rejected" },
        // A signup that never proved its email isn't anyone to review yet.
        NOT: { status: "pending", emailVerifiedAt: null },
      },
      include: { company: true },
    }),
    prisma.user.findMany({
      where: { role: "candidate", deletedAt: null, applications: { some: { job: { companyId } } } },
      orderBy: { createdAt: "desc" },
      take: USERS_CANDIDATE_PAGE,
      select: { id: true, name: true, email: true, role: true, status: true, createdAt: true },
    }),
  ]);
  const rows: ApiUser[] = [
    ...team.map(toApiUser),
    // A candidate's account is theirs: no phone, no links, nothing else.
    ...candidates.map((c) => ({
      id: c.id,
      name: c.name,
      email: c.email,
      role: enums.role.fromDb(c.role),
      status: enums.userStatus.fromDb(c.status),
      createdAt: c.createdAt.toISOString(),
    })),
  ];
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Each recruiter with their job load, counted in the database. */
async function summarize(users: UserWithCompany[]): Promise<RecruiterSummary[]> {
  const jobs = await prisma.job.findMany({
    where: { postedByRecruiterId: { in: users.map((u) => u.id) } },
    select: { id: true, postedByRecruiterId: true, status: true, vacancies: true },
  });
  const byStage = await prisma.application.groupBy({
    by: ["jobId", "stageId"],
    where: { jobId: { in: jobs.map((j) => j.id) } },
    _count: { _all: true },
  });
  const applicants = new Map<string, number>();
  const confirmed = new Map<string, number>();
  for (const row of byStage) {
    applicants.set(row.jobId, (applicants.get(row.jobId) ?? 0) + row._count._all);
    if (row.stageId === FINAL_STAGE_ID) confirmed.set(row.jobId, row._count._all);
  }
  return users.map((u) => {
    const own = jobs.filter((j) => j.postedByRecruiterId === u.id);
    const count = (status: (typeof own)[number]["status"]) => own.filter((j) => j.status === status).length;
    return {
      ...toApiUser(u),
      jobCounts: { draft: count("draft"), published: count("published"), closing: count("closing"), closed: count("closed") },
      atCapacity: own.filter(
        (j) => (j.status === "published" || j.status === "closing") && (confirmed.get(j.id) ?? 0) >= j.vacancies
      ).length,
      applicants: own.reduce((sum, j) => sum + (applicants.get(j.id) ?? 0), 0),
    };
  });
}

/** GET /api/admin/recruiters */
export async function listRecruiters(actor: Actor): Promise<RecruiterSummary[]> {
  const users = await prisma.user.findMany({
    where: { role: "recruiter", companyId: companyIdOf(actor), deletedAt: null, status: { in: [...TEAM_STATUSES] } },
    include: { company: true },
    orderBy: { name: "asc" },
  });
  return summarize(users);
}

/** GET /api/admin/recruiters/:id */
export async function getRecruiter(actor: Actor, id: string): Promise<RecruiterSummary> {
  return (await summarize([await findRecruiter(actor, id)]))[0]!;
}

// ------------------------------------------------------ temporary password ---

/** Ten characters from an alphabet without look-alikes, e.g. "Kq7mB-x3RtW!". */
function temporaryPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 10; i++) out += chars[randomInt(chars.length)];
  return `${out.slice(0, 5)}-${out.slice(5)}!`;
}

/** Whatever was issued for the old password or the old email stops working:
 *  setup tickets are deleted and unused codes retired. */
async function endPendingSetup(tx: Db, userId: string): Promise<void> {
  await tx.setupTicket.deleteMany({ where: { userId } });
  await tx.verificationCode.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
}

// ------------------------------------------------------------ create/edit ---

const emailTaken = (candidate: boolean) =>
  new HttpError(
    409,
    candidate ? "This email already belongs to a candidate account on HireLens." : "This email is already registered on HireLens.",
    "Use a different email address — one email can hold only one account."
  );

/** A unique-index refusal: two writes with one email at the same moment. */
function rethrowTaken(err: unknown): never {
  if ((err as { code?: string }).code === "P2002") throw emailTaken(false);
  throw err;
}

/**
 * One email = one account. The admin's word outranks a signup nobody finished:
 * a rejected or never-verified signup holding the address is closed (owner
 * decision 2026-10-03). Someone already waiting to join THIS company is
 * approved, not created twice.
 */
async function claimEmail(tx: Db, email: string, companyId: string, doomed: string[], exceptId?: string): Promise<void> {
  const existing = await tx.user.findFirst({ where: { email, deletedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) } });
  if (!existing) return;
  if (existing.status === "rejected") {
    await tx.user.update({ where: { id: existing.id }, data: { deletedAt: new Date() } });
    return;
  }
  if (await closeUnverifiedSignup(tx, existing, await latestSignupRequest(existing.id), doomed)) return;
  if (existing.status === "pending" && existing.role === "recruiter" && existing.companyId === companyId) {
    throw new HttpError(
      409,
      "This email already has a request to join your company.",
      "Approve it under Recruiters → Access requests instead."
    );
  }
  throw emailTaken(existing.role === "candidate");
}

/** POST /api/admin/recruiters — the admin adds someone to THEIR company. */
export async function createRecruiter(actor: Actor, input: RecruiterInputBody): Promise<RecruiterWithPassword> {
  const companyId = companyIdOf(actor);
  const company = actor.user.company!;
  await spend(
    [[limitKey.recruiterCreate(actor.id), RECRUITER_CREATE_RULE]],
    () => new HttpError(429, "You've created a lot of accounts in the last hour.", "Wait a while, then create the next one.")
  );
  // An expired signup must not hold the email.
  await sweepExpired();

  const password = temporaryPassword();
  const passwordHash = await hashPassword(password);
  const id = newId("user");
  const doomed: string[] = [];
  try {
    await prisma.$transaction(async (tx) => {
      await claimEmail(tx, input.email, companyId, doomed);
      await tx.user.create({
        data: {
          id,
          name: input.name,
          email: input.email,
          passwordHash,
          tempPasswordIssuedAt: new Date(),
          // Role and company are set here, never chosen by the client.
          role: "recruiter",
          status: "invited",
          companyId,
          phone: indianMobile(input.phone ?? ""),
          designation: input.designation || null,
        },
      });
      await sendEmail(tx, {
        to: input.email,
        kind: "recruiter-invited",
        audience: "recruiter",
        name: firstName(input.name),
        subject: `${actor.user.name} added you to ${company.name} on HireLens`,
        text: `Your company's admin created a recruiter account for you at ${company.name}.\n\nThey will give you a temporary password in person — it is never sent by email. It works for ${TEMP_PASSWORD_DAYS} days. At your first sign-in you confirm this email with a code and choose your own password.`,
        cta: { label: "Sign in for the first time", path: "/login" },
      });
      await audit(tx, actor.user, {
        companyId,
        action: "recruiter.created",
        targetType: "user",
        targetId: id,
        summary: `Created the recruiter account ${input.name} (${input.email}).`,
      });
    });
  } catch (err) {
    rethrowTaken(err);
  }
  await removeFiles(doomed);
  const user = await prisma.user.findUniqueOrThrow({ where: { id }, include: { company: true } });
  return { user: toApiUser(user), temporaryPassword: password };
}

/** PATCH /api/admin/recruiters/:id — a changed email must be verified again
 *  at the next login. */
export async function updateRecruiter(actor: Actor, id: string, input: RecruiterInputBody): Promise<ApiUser> {
  const companyId = companyIdOf(actor);
  const user = await findRecruiter(actor, id);
  const emailChanged = input.email !== user.email;
  if (emailChanged) await sweepExpired();
  const doomed: string[] = [];
  try {
    await prisma.$transaction(async (tx) => {
      if (emailChanged) {
        await claimEmail(tx, input.email, companyId, doomed, id);
        // A code or setup ticket sent to the old address is no proof of the new one.
        await endPendingSetup(tx, id);
      }
      const changed = await tx.user.updateMany({
        where: { id, deletedAt: null },
        data: {
          name: input.name,
          email: input.email,
          phone: indianMobile(input.phone ?? ""),
          designation: input.designation || null,
          ...(emailChanged ? { emailVerifiedAt: null } : {}),
        },
      });
      if (changed.count !== 1) throw recruiterNotFound();
      await audit(tx, actor.user, {
        companyId,
        action: "recruiter.updated",
        targetType: "user",
        targetId: id,
        summary: `Updated ${input.name}'s details${emailChanged ? ` (new email ${input.email}, to be verified)` : ""}.`,
      });
    });
  } catch (err) {
    rethrowTaken(err);
  }
  await removeFiles(doomed);
  return toApiUser(await prisma.user.findUniqueOrThrow({ where: { id }, include: { company: true } }));
}

/** POST /api/admin/recruiters/:id/reset-password — a new temporary password;
 *  the recruiter is signed out everywhere and goes back to first-login setup. */
export async function resetRecruiterPassword(actor: Actor, id: string): Promise<{ temporaryPassword: string }> {
  const companyId = companyIdOf(actor);
  const user = await findRecruiter(actor, id);
  const password = temporaryPassword();
  const passwordHash = await hashPassword(password);

  await prisma.$transaction(async (tx) => {
    // A disabled account stays disabled; enabling it later leads to setup
    // (setUserStatus), never straight back in with a password the admin knows.
    const changed = await tx.user.updateMany({
      where: { id, deletedAt: null, status: user.status },
      data: {
        passwordHash,
        tempPasswordIssuedAt: new Date(),
        tokenVersion: { increment: 1 },
        ...(user.status === "active" ? { status: "invited" as const } : {}),
      },
    });
    if (changed.count !== 1) throw recruiterNotFound();
    await endPendingSetup(tx, id);
    if (user.status !== "disabled") {
      await sendEmail(tx, {
        to: user.email,
        kind: "password-reset",
        audience: "recruiter",
        name: firstName(user.name),
        subject: "Your HireLens password was reset",
        text: `${actor.user.name} reset your password and signed you out everywhere, so your old password no longer works.\n\nThey will give you a temporary password in person. It works for ${TEMP_PASSWORD_DAYS} days; at your next sign-in you confirm this email with a code and choose a new one.`,
        cta: { label: "Sign in", path: "/login" },
      });
    }
    await audit(tx, actor.user, {
      companyId,
      action: "recruiter.password-reset",
      targetType: "user",
      targetId: id,
      summary: `Reset ${user.name}'s password (new temporary password issued).`,
    });
  });
  return { temporaryPassword: password };
}

// ----------------------------------------------------- disable and delete ---

/**
 * Hold the account being disabled or deleted and the one receiving its jobs,
 * always in the same order (audit GB-007). Two admins crossing — A's jobs to B
 * while B's jobs go to A — would otherwise lock them in opposite orders and
 * end in a deadlock (a 500); now the second waits, then finds its receiver
 * disabled and gets the usual "pick a different recruiter".
 */
async function lockAccounts(tx: Db, ids: (string | undefined)[]): Promise<void> {
  const sorted = [...new Set(ids.filter((id): id is string => Boolean(id)))].sort();
  for (const id of sorted) await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${id} FOR UPDATE`;
}

/** Move every non-closed job of `from` to the recruiter `toId`, and tell them. */
async function reassignJobs(tx: Db, actor: Actor, from: User, toId: string | undefined, verb: string): Promise<void> {
  const jobs = await tx.job.findMany({
    where: { postedByRecruiterId: from.id, status: { not: "closed" } },
    select: { id: true, title: true },
    orderBy: { createdAt: "asc" },
  });
  if (jobs.length === 0) return;
  if (!toId) {
    throw new HttpError(
      409,
      `${from.name} still owns ${plural(jobs.length)}. Reassign them before ${verb}.`,
      "Choose a recruiter to receive the jobs."
    );
  }
  // Only an ACTIVE recruiter of the same company — checked and held inside the
  // transaction, so the receiver can't be disabled between the check and the move.
  const held =
    toId === from.id
      ? { count: 0 }
      : await tx.user.updateMany({
          where: { id: toId, role: "recruiter", status: "active", deletedAt: null, companyId: from.companyId },
          data: { updatedAt: new Date() },
        });
  if (held.count !== 1) {
    throw new HttpError(400, "Jobs can only be reassigned to another active recruiter of your company.", "Pick a different recruiter.");
  }
  const target = await tx.user.findUniqueOrThrow({ where: { id: toId } });
  await tx.job.updateMany({ where: { id: { in: jobs.map((j) => j.id) } }, data: { postedByRecruiterId: target.id } });

  const SHOWN = 5;
  const titles = jobs.slice(0, SHOWN).map((j) => `"${j.title}"`).join(", ");
  const more = jobs.length > SHOWN ? ` and ${jobs.length - SHOWN} more` : "";
  await notify(
    tx,
    target.id,
    "job-reassigned",
    `${plural(jobs.length)} ${jobs.length === 1 ? "was" : "were"} reassigned to you from ${from.name}: ${titles}${more}.`,
    "/recruiter/jobs"
  );
  await audit(tx, actor.user, {
    companyId: from.companyId,
    action: "jobs.reassigned",
    targetType: "user",
    targetId: target.id,
    summary: `Moved ${plural(jobs.length)} from ${from.name} to ${target.name}.`,
  });
}

/** The account the status route may touch — or why not. The company is
 *  checked first, so an id of another company says nothing about itself. */
async function statusTarget(actor: Actor, id: string): Promise<UserWithCompany> {
  const companyId = companyIdOf(actor);
  const user = await prisma.user.findUnique({ where: { id }, include: { company: true } });
  if (!user || user.deletedAt) throw accountNotFound();
  if (user.role === "candidate") {
    const applied = await prisma.application.findFirst({ where: { candidateId: id, job: { companyId } }, select: { id: true } });
    if (!applied) throw accountNotFound();
    throw new HttpError(
      403,
      "Candidate accounts belong to the candidate, not to your company.",
      "You can reject their application on the job's board instead."
    );
  }
  if (user.companyId !== companyId || user.status === "rejected") throw accountNotFound();
  if (user.role !== "recruiter") {
    throw new HttpError(403, "Admin accounts can't be disabled here.", "Contact HireLens support.");
  }
  if (user.status === "pending") {
    throw new HttpError(409, "This person's access request is still open.", "Approve or reject it under Access requests.");
  }
  return user;
}

/** PATCH /api/admin/users/:id/status — disable or re-enable one of the
 *  company's recruiters. Disabling one who owns any non-closed job requires
 *  `reassignToId`; they are signed out everywhere and told by email. */
export async function setUserStatus(actor: Actor, id: string, body: UserStatusBody): Promise<ApiUser> {
  const companyId = companyIdOf(actor);
  const user = await statusTarget(actor, id);
  const disable = body.status === "disabled";
  const reload = async () => toApiUser(await prisma.user.findUniqueOrThrow({ where: { id }, include: { company: true } }));
  // Already there (a second click, another tab): nothing to do, nothing to log.
  if (disable === (user.status === "disabled")) return reload();

  await prisma.$transaction(async (tx) => {
    if (disable) {
      await lockAccounts(tx, [id, body.reassignToId]);
      const changed = await tx.user.updateMany({
        where: { id, deletedAt: null, status: user.status },
        data: { status: "disabled", tokenVersion: { increment: 1 } },
      });
      if (changed.count !== 1) throw accountNotFound();
      await reassignJobs(tx, actor, user, body.reassignToId, "disabling the account");
      await endPendingSetup(tx, id);
      await sendEmail(tx, {
        to: user.email,
        kind: "account-disabled",
        audience: "recruiter",
        name: firstName(user.name),
        subject: "Your HireLens account was disabled",
        text: `${actor.user.name} disabled your recruiter account at ${user.company?.name ?? "your company"}. You can't sign in for now, and any jobs you owned were handed to a colleague.\n\nIf you think this is a mistake, talk to your company's admin.`,
      });
    } else {
      // Someone who never finished setup — or whose password was reset while
      // they were disabled — goes to setup, not straight back in.
      const ready = Boolean(user.emailVerifiedAt) && !user.tempPasswordIssuedAt;
      const changed = await tx.user.updateMany({
        where: { id, deletedAt: null, status: "disabled" },
        data: { status: ready ? "active" : "invited" },
      });
      if (changed.count !== 1) throw accountNotFound();
    }
    await audit(tx, actor.user, {
      companyId,
      action: disable ? "user.disabled" : "user.enabled",
      targetType: "user",
      targetId: id,
      summary: `${disable ? "Disabled" : "Enabled"} ${user.name} (${user.email}).`,
    });
  });
  return reload();
}

/** DELETE /api/admin/recruiters/:id — soft delete. Their non-closed jobs must
 *  move to another active recruiter of the company; closed jobs stay as history. */
export async function deleteRecruiter(actor: Actor, id: string, reassignToId: string | undefined): Promise<void> {
  const companyId = companyIdOf(actor);
  const user = await findRecruiter(actor, id);
  await prisma.$transaction(async (tx) => {
    await lockAccounts(tx, [id, reassignToId]);
    const changed = await tx.user.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), status: "disabled", tokenVersion: { increment: 1 } },
    });
    if (changed.count !== 1) throw recruiterNotFound();
    await reassignJobs(tx, actor, user, reassignToId, "deleting");
    await endPendingSetup(tx, id);
    await audit(tx, actor.user, {
      companyId,
      action: "recruiter.deleted",
      targetType: "user",
      targetId: id,
      summary: `Deleted the recruiter ${user.name} (${user.email}).`,
    });
  });
}
