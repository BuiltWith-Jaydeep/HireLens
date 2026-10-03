// The fake server's team management: the in-app mock bodies of the adapters
// that moved to HTTP in phases.md B9 (lib/api/users.ts — the company admin's
// recruiters). The MSW handlers call these with the fake session's user as
// the actor; the real rules live in server/src/services/team.ts and are
// tested there with Supertest (temporary-password expiry, the create limit
// and session endings exist only there).

import type { CreateRecruiterInput, Job, RecruiterSummary, RecruiterWithPassword, User, UserStatus } from "@shared/types";
import { ApiError, nextId } from "../../lib/api/client";
import { audit, capacityOf, latestSignupRequest, notify, publicUser, requireAdmin, sendEmail } from "../../lib/api/internal";
import { db } from "../../lib/api/store";
import { canReceiveJobs } from "../../lib/api/users";

const visible = (u: User) => !u.deletedAt;
const firstName = (u: User) => u.name.split(" ")[0];

/** GET /api/admin/users — the team plus the candidates who applied to the
 *  company's jobs (name, email and status only). */
export function fakeGetUsers(adminId: string): User[] {
  const { company } = requireAdmin(adminId);
  const jobIds = new Set(db.jobs.filter((j) => j.companyId === company.id).map((j) => j.id));
  const applicantIds = new Set(db.applications.filter((a) => jobIds.has(a.jobId)).map((a) => a.candidateId));

  return db.users
    .filter(visible)
    .filter(
      (u) =>
        (u.companyId === company.id && u.status !== "rejected" && !(u.status === "pending" && !u.emailVerifiedAt)) ||
        (u.role === "candidate" && applicantIds.has(u.id))
    )
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .map((u) =>
      u.role === "candidate"
        ? { id: u.id, name: u.name, email: u.email, role: u.role, status: u.status, createdAt: u.createdAt }
        : publicUser(u)
    );
}

function summarize(u: User): RecruiterSummary {
  const jobs = db.jobs.filter((j) => j.postedByRecruiterId === u.id);
  const jobIds = new Set(jobs.map((j) => j.id));
  const count = (s: Job["status"]) => jobs.filter((j) => j.status === s).length;
  return {
    ...publicUser(u),
    jobCounts: {
      draft: count("draft"),
      published: count("published"),
      closing: count("closing"),
      closed: count("closed"),
    },
    atCapacity: jobs.filter(
      (j) => (j.status === "published" || j.status === "closing") && capacityOf(j).reached
    ).length,
    applicants: db.applications.filter((a) => jobIds.has(a.jobId)).length,
  };
}

/** The company's team (pending and rejected signups live in Access requests). */
const onTeam = (u: User, companyId: string) =>
  u.role === "recruiter" && u.companyId === companyId && visible(u) && u.status !== "pending" && u.status !== "rejected";

function findRecruiter(id: string, companyId: string): User {
  const user = db.users.find((u) => u.id === id && onTeam(u, companyId));
  if (!user) {
    throw new ApiError(
      "We couldn't find that recruiter — they may have been deleted.",
      404,
      "Go back to the recruiter list."
    );
  }
  return user;
}

/** GET /api/admin/recruiters */
export function fakeGetRecruiters(adminId: string): RecruiterSummary[] {
  const { company } = requireAdmin(adminId);
  return db.users
    .filter((u) => onTeam(u, company.id))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(summarize);
}

/** GET /api/admin/recruiters/:id */
export function fakeGetRecruiter(adminId: string, id: string): RecruiterSummary {
  const { company } = requireAdmin(adminId);
  return summarize(findRecruiter(id, company.id));
}

function temporaryPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 10; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return `${out.slice(0, 5)}-${out.slice(5)}!`;
}

/** One account per email across the whole platform, whatever the role. A
 *  rejected or never-verified signup holding the address is closed. */
function claimEmail(email: string, companyId: string, exceptId?: string) {
  const taken = db.users.find((u) => u.id !== exceptId && !u.deletedAt && u.email.toLowerCase() === email);
  if (!taken) return;
  const req = latestSignupRequest(taken.id);
  const unverified =
    (taken.status === "pending" && req?.status === "unverified") || (taken.role === "candidate" && !taken.emailVerifiedAt);
  if (taken.status === "rejected" || unverified) {
    if (req?.status === "unverified") req.status = "expired";
    taken.deletedAt = new Date().toISOString();
    return;
  }
  if (taken.status === "pending" && taken.role === "recruiter" && taken.companyId === companyId) {
    throw new ApiError(
      "This email already has a request to join your company.",
      409,
      "Approve it under Recruiters → Access requests instead."
    );
  }
  throw new ApiError(
    taken.role === "candidate"
      ? "This email already belongs to a candidate account on HireLens."
      : "This email is already registered on HireLens.",
    409,
    "Use a different email address — one email can hold only one account."
  );
}

/** POST /api/admin/recruiters — the admin adds someone to THEIR company. */
export function fakeCreateRecruiter(adminId: string, input: CreateRecruiterInput): RecruiterWithPassword {
  const { admin, company } = requireAdmin(adminId);

  const email = input.email.trim().toLowerCase();
  claimEmail(email, company.id);

  const user: User = {
    id: nextId("u-rec"),
    name: input.name.trim(),
    email,
    // Role and company are set by the server, never chosen by the client.
    role: "recruiter",
    status: "invited",
    companyId: company.id,
    phone: input.phone || undefined,
    designation: input.designation?.trim() || undefined,
    emailVerifiedAt: null,
    createdAt: new Date().toISOString(),
  };
  db.users.unshift(user);
  const password = temporaryPassword();
  db.passwords[user.id] = password;

  sendEmail(
    email,
    "recruiter-invited",
    `You've been added to ${company.name} on HireLens`,
    `Hi ${firstName(user)},\n\n${admin.name} added you as a recruiter at ${company.name}. Ask them for your temporary password, then log in — you'll confirm this email with a code and choose your own password.`
  );
  audit(admin, {
    companyId: company.id,
    action: "recruiter.created",
    targetType: "user",
    targetId: user.id,
    summary: `Created the recruiter account ${user.name} (${email}).`,
  });
  return { user: publicUser(user), temporaryPassword: password };
}

/** PATCH /api/admin/recruiters/:id — a changed email must be verified again
 *  at the next login. */
export function fakeUpdateRecruiter(adminId: string, id: string, input: CreateRecruiterInput): User {
  const { admin, company } = requireAdmin(adminId);

  const user = findRecruiter(id, company.id);
  const email = input.email.trim().toLowerCase();
  const emailChanged = email !== user.email.toLowerCase();
  if (emailChanged) claimEmail(email, company.id, id);
  Object.assign(user, {
    name: input.name.trim(),
    email,
    phone: input.phone || undefined,
    designation: input.designation?.trim() || undefined,
  });
  if (emailChanged) user.emailVerifiedAt = null;
  audit(admin, {
    companyId: company.id,
    action: "recruiter.updated",
    targetType: "user",
    targetId: user.id,
    summary: `Updated ${user.name}'s details${emailChanged ? ` (new email ${email}, to be verified)` : ""}.`,
  });
  return publicUser(user);
}

/** POST /api/admin/recruiters/:id/reset-password — a new temporary password;
 *  the recruiter goes back to first-login setup (code + own password). */
export function fakeResetRecruiterPassword(adminId: string, id: string): { temporaryPassword: string } {
  const { admin, company } = requireAdmin(adminId);
  const user = findRecruiter(id, company.id);
  const password = temporaryPassword();
  db.passwords[id] = password;
  if (user.status === "active") user.status = "invited";
  // Reset while disabled: enabling leads to setup, never straight back in.
  else if (user.status === "disabled") user.emailVerifiedAt = null;
  for (const [ticket, t] of Object.entries(db.setupTickets)) if (t.userId === id) delete db.setupTickets[ticket];
  if (user.status !== "disabled") {
    sendEmail(
      user.email,
      "password-reset",
      "Your HireLens password was reset",
      `Hi ${firstName(user)},\n\n${admin.name} reset your HireLens password, so your old one no longer works. Ask them for your new temporary password.`
    );
  }
  audit(admin, {
    companyId: company.id,
    action: "recruiter.password-reset",
    targetType: "user",
    targetId: user.id,
    summary: `Reset ${user.name}'s password (new temporary password issued).`,
  });
  return { temporaryPassword: password };
}

const plural = (n: number) => `${n} job${n === 1 ? "" : "s"}`;

/** Move `jobs` from `from` to the recruiter `toId`, and tell them. */
function reassignJobs(admin: User, from: User, jobs: Job[], toId: string | undefined, verb: string) {
  if (!jobs.length) return;
  if (!toId) {
    throw new ApiError(
      `${from.name} still owns ${plural(jobs.length)}. Reassign them before ${verb}.`,
      409,
      "Choose a recruiter to receive the jobs."
    );
  }
  const target = db.users.find((u) => u.id === toId);
  if (!target || target.id === from.id || !canReceiveJobs(target, from.companyId)) {
    throw new ApiError(
      "Jobs can only be reassigned to another active recruiter of your company.",
      400,
      "Pick a different recruiter."
    );
  }
  for (const job of jobs) job.postedByRecruiterId = target.id;
  const SHOWN = 5;
  const titles = jobs.slice(0, SHOWN).map((j) => `"${j.title}"`).join(", ");
  const more = jobs.length > SHOWN ? ` and ${jobs.length - SHOWN} more` : "";
  notify(
    target.id,
    "job-reassigned",
    `${plural(jobs.length)} ${jobs.length === 1 ? "was" : "were"} reassigned to you from ${from.name}: ${titles}${more}.`,
    { href: "/recruiter/jobs" }
  );
  audit(admin, {
    companyId: from.companyId ?? null,
    action: "jobs.reassigned",
    targetType: "user",
    targetId: target.id,
    summary: `Moved ${plural(jobs.length)} from ${from.name} to ${target.name}.`,
  });
}

/** A recruiter's jobs that still need an owner: everything not closed. */
const openJobs = (id: string) =>
  db.jobs.filter((j) => j.postedByRecruiterId === id && j.status !== "closed");

/** PATCH /api/admin/users/:id/status — disable or re-enable one of the
 *  company's recruiters. */
export function fakeSetUserStatus(
  adminId: string,
  id: string,
  status: Extract<UserStatus, "active" | "disabled">,
  reassignToId?: string
): User {
  const { admin, company } = requireAdmin(adminId);
  const notFound = () => new ApiError("We couldn't find that account.", 404, "Refresh the list.");

  const user = db.users.find((u) => u.id === id && visible(u));
  if (!user) throw notFound();
  if (user.role === "candidate") {
    const jobIds = new Set(db.jobs.filter((j) => j.companyId === company.id).map((j) => j.id));
    if (!db.applications.some((a) => a.candidateId === id && jobIds.has(a.jobId))) throw notFound();
    throw new ApiError(
      "Candidate accounts belong to the candidate, not to your company.",
      403,
      "You can reject their application on the job's board instead."
    );
  }
  // The company first: another company's account says nothing about itself.
  if (user.companyId !== company.id || user.status === "rejected") throw notFound();
  if (user.role !== "recruiter") {
    throw new ApiError("Admin accounts can't be disabled here.", 403, "Contact HireLens support.");
  }
  if (user.status === "pending") {
    throw new ApiError("This person's access request is still open.", 409, "Approve or reject it under Access requests.");
  }
  // Already there (a second click, another tab): nothing to do, nothing to log.
  if ((status === "disabled") === (user.status === "disabled")) return publicUser(user);

  if (status === "disabled") {
    reassignJobs(admin, user, openJobs(id), reassignToId, "disabling the account");
    user.status = "disabled";
    sendEmail(
      user.email,
      "account-disabled",
      `Your HireLens account at ${company.name} was disabled`,
      `Hi ${firstName(user)},\n\n${admin.name} disabled your recruiter account at ${company.name}, so you can't log in to HireLens.`
    );
  } else {
    // Re-enabling someone who never finished setup puts them back to invited.
    user.status = user.emailVerifiedAt ? "active" : "invited";
  }
  audit(admin, {
    companyId: company.id,
    action: status === "disabled" ? "user.disabled" : "user.enabled",
    targetType: "user",
    targetId: user.id,
    summary: `${status === "disabled" ? "Disabled" : "Enabled"} ${user.name} (${user.email}).`,
  });
  return publicUser(user);
}

/** DELETE /api/admin/recruiters/:id — soft delete. */
export function fakeDeleteRecruiter(adminId: string, id: string, reassignToId?: string): void {
  const { admin, company } = requireAdmin(adminId);

  const user = findRecruiter(id, company.id);
  reassignJobs(admin, user, openJobs(id), reassignToId, "deleting");

  user.deletedAt = new Date().toISOString();
  user.status = "disabled";
  audit(admin, {
    companyId: company.id,
    action: "recruiter.deleted",
    targetType: "user",
    targetId: user.id,
    summary: `Deleted the recruiter ${user.name} (${user.email}).`,
  });
}
