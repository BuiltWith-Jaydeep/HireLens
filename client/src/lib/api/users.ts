// User endpoints — a company admin's team management, plus the candidate
// profile and resume.
//
// MULTI-COMPANY (docs/signup-and-approval-flow.md): every admin endpoint
// takes the acting admin's id (backend: from the JWT cookie) and works ONLY
// inside that admin's company. An admin never sees or touches another
// company's people, and can't disable a candidate's platform account.
//
// Recruiters join a company in two ways, both kept:
//   • self-signup + the company admin's approval (lib/api/access.ts);
//   • created here by the admin with a temporary password. On first login
//     they confirm their email with a code and choose their own password.
//
// Nobody's jobs are left without an owner who can work them: disabling or
// deleting a recruiter who owns any non-closed job (published, closing or
// draft) requires reassigning those jobs to another ACTIVE recruiter of the
// same company, who is notified. Every change is written to the audit log.

import type {
  CandidateProfile,
  Job,
  ResumeFile,
  ResumeScore,
  User,
  UserStatus,
} from "@shared/types";
import { scoreResumeGeneral, UnreadableResumeError } from "@shared/scoring";
import { ApiError, clone, latency, maybeFail, nextId } from "./client";
import { audit, capacityOf, findCompany, notify, publicUser, requireAdmin, sendEmail } from "./internal";
import { db } from "./store";

const visible = (u: User) => !u.deletedAt;

/** GET /api/admin/users — the admin's company: its admin and recruiters
 *  (not rejected signups) plus every candidate who applied to one of its
 *  jobs. Nobody from another company. */
export async function getUsers(adminId: string): Promise<User[]> {
  await latency();
  maybeFail("load the user list", "Retry in a moment.");
  const { company } = requireAdmin(adminId);

  const jobIds = new Set(db.jobs.filter((j) => j.companyId === company.id).map((j) => j.id));
  const applicantIds = new Set(db.applications.filter((a) => jobIds.has(a.jobId)).map((a) => a.candidateId));

  return db.users
    .filter(visible)
    .filter(
      (u) =>
        (u.companyId === company.id && u.status !== "rejected") ||
        (u.role === "candidate" && applicantIds.has(u.id))
    )
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .map(publicUser);
}

// ------------------------------------------------------------ recruiters ---

export interface RecruiterSummary extends User {
  jobCounts: Record<Job["status"], number>;
  /** Published/closing jobs whose confirmed count reached the vacancies. */
  atCapacity: number;
  applicants: number;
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

/** GET /api/admin/recruiters */
export async function getRecruiters(adminId: string): Promise<RecruiterSummary[]> {
  await latency();
  maybeFail("load the recruiters", "Retry in a moment.");
  const { company } = requireAdmin(adminId);

  return db.users
    .filter((u) => onTeam(u, company.id))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(summarize);
}

/** GET /api/admin/recruiters/:id */
export async function getRecruiter(adminId: string, id: string): Promise<RecruiterSummary> {
  await latency();
  maybeFail("load this recruiter", "Retry in a moment.");
  const { company } = requireAdmin(adminId);
  return summarize(findRecruiter(id, company.id));
}

/** What the admin types. The company is always the admin's own. */
export interface CreateRecruiterInput {
  name: string;
  email: string;
  phone?: string;
  designation?: string;
}

export interface RecruiterWithPassword {
  user: User;
  /** Shown to the admin ONCE; valid until the recruiter changes it. The real
   *  backend stores only its bcrypt hash. */
  temporaryPassword: string;
}

function temporaryPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 10; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return `${out.slice(0, 5)}-${out.slice(5)}!`;
}

/** One account per email across the whole platform, whatever the role. */
export function assertEmailFree(email: string, exceptId?: string) {
  const taken = db.users.find(
    (u) => u.id !== exceptId && !u.deletedAt && u.email.toLowerCase() === email
  );
  if (taken) {
    throw new ApiError(
      taken.role === "candidate"
        ? "This email already belongs to a candidate account on HireLens."
        : "This email is already registered on HireLens.",
      409,
      "Use a different email address — one email can hold only one account."
    );
  }
}

/** POST /api/admin/recruiters — the admin adds someone to THEIR company. */
export async function createRecruiter(
  adminId: string,
  input: CreateRecruiterInput
): Promise<RecruiterWithPassword> {
  await latency(480, 860);
  maybeFail("create this account", "Your details were kept — try again.");
  const { admin, company } = requireAdmin(adminId);

  const email = input.email.trim().toLowerCase();
  assertEmailFree(email);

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
    `Hi ${user.name.split(" ")[0]},\n\n${admin.name} added you as a recruiter at ${company.name}. Ask them for your temporary password, then log in — you'll confirm this email with a code and choose your own password.`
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
export async function updateRecruiter(
  adminId: string,
  id: string,
  input: CreateRecruiterInput
): Promise<User> {
  await latency(420, 760);
  maybeFail("save these details", "Your changes were kept — try again.");
  const { admin, company } = requireAdmin(adminId);

  const user = findRecruiter(id, company.id);
  const email = input.email.trim().toLowerCase();
  assertEmailFree(email, id);
  const emailChanged = email !== user.email.toLowerCase();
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
export async function resetRecruiterPassword(
  adminId: string,
  id: string
): Promise<{ temporaryPassword: string }> {
  await latency(420, 760);
  maybeFail("reset the password", "Try again in a moment.");
  const { admin, company } = requireAdmin(adminId);
  const user = findRecruiter(id, company.id);
  const password = temporaryPassword();
  db.passwords[id] = password;
  if (user.status === "active") user.status = "invited";
  audit(admin, {
    companyId: company.id,
    action: "recruiter.password-reset",
    targetType: "user",
    targetId: user.id,
    summary: `Reset ${user.name}'s password (new temporary password issued).`,
  });
  return { temporaryPassword: password };
}

/** Can this recruiter receive another recruiter's jobs? Only an ACTIVE
 *  recruiter of the same company — never an invited one who hasn't set up
 *  their account, nor a pending, rejected or disabled one. */
export function canReceiveJobs(
  u: Pick<User, "role" | "status" | "deletedAt" | "companyId">,
  companyId: string | null | undefined
): boolean {
  return u.role === "recruiter" && u.status === "active" && !u.deletedAt && Boolean(companyId) && u.companyId === companyId;
}

/** The recruiters who could take over `from`'s jobs. */
export function reassignReceivers<T extends User>(from: Pick<User, "id" | "companyId">, all: T[]): T[] {
  return all.filter((r) => r.id !== from.id && canReceiveJobs(r, from.companyId));
}

/** Move `jobs` from `from` to the recruiter `toId`, and tell them. */
function reassignJobs(admin: User, from: User, jobs: Job[], toId: string | undefined, verb: string) {
  if (!jobs.length) return;
  if (!toId) {
    throw new ApiError(
      `${from.name} still owns ${jobs.length} job${jobs.length === 1 ? "" : "s"}. Reassign them before ${verb}.`,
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
  notify(
    target.id,
    "job-reassigned",
    `${jobs.length} job${jobs.length === 1 ? " was" : "s were"} reassigned to you from ${from.name}: ${jobs.map((j) => `"${j.title}"`).join(", ")}.`,
    { href: "/recruiter/jobs" }
  );
  audit(admin, {
    companyId: from.companyId ?? null,
    action: "jobs.reassigned",
    targetType: "user",
    targetId: target.id,
    summary: `Moved ${jobs.length} job${jobs.length === 1 ? "" : "s"} from ${from.name} to ${target.name}.`,
  });
}

/** A recruiter's jobs that still need an owner: everything not closed. */
const openJobs = (id: string) =>
  db.jobs.filter((j) => j.postedByRecruiterId === id && j.status !== "closed");

/** PATCH /api/admin/users/:id/status — disable or re-enable one of the
 *  company's recruiters. A disabled user can't log in. Disabling a recruiter
 *  who owns any non-closed job requires `reassignToId`. */
export async function setUserStatus(
  adminId: string,
  id: string,
  status: Extract<UserStatus, "active" | "disabled">,
  reassignToId?: string
): Promise<User> {
  await latency(320, 600);
  maybeFail("update this account", "Try again in a moment.");
  const { admin, company } = requireAdmin(adminId);

  const user = db.users.find((u) => u.id === id && visible(u));
  if (!user) {
    throw new ApiError("We couldn't find that account.", 404, "Refresh the list.");
  }
  if (user.role === "admin" || user.role === "superadmin") {
    throw new ApiError("Admin accounts can't be disabled here.", 403, "Contact HireLens support.");
  }
  if (user.role === "candidate") {
    throw new ApiError(
      "Candidate accounts belong to the candidate, not to your company.",
      403,
      "You can reject their application on the job's board instead."
    );
  }
  if (user.companyId !== company.id) {
    throw new ApiError("We couldn't find that account.", 404, "Refresh the list.");
  }
  if (user.status === "pending" || user.status === "rejected") {
    throw new ApiError("This person's access request is still open.", 409, "Approve or reject it under Access requests.");
  }
  if (status === "disabled" && user.status !== "disabled") {
    reassignJobs(admin, user, openJobs(id), reassignToId, "disabling the account");
  }
  // Re-enabling someone who never finished setup puts them back to invited.
  user.status = status === "active" && !user.emailVerifiedAt ? "invited" : status;
  audit(admin, {
    companyId: company.id,
    action: status === "disabled" ? "user.disabled" : "user.enabled",
    targetType: "user",
    targetId: user.id,
    summary: `${status === "disabled" ? "Disabled" : "Enabled"} ${user.name} (${user.email}).`,
  });
  return publicUser(user);
}

/**
 * DELETE /api/admin/recruiters/:id — soft delete.
 * Their non-closed jobs must move to another active recruiter of the company
 * (`reassignToId`), who is notified. Closed jobs stay as history.
 */
export async function deleteRecruiter(
  adminId: string,
  id: string,
  reassignToId?: string
): Promise<void> {
  await latency(480, 860);
  maybeFail("delete this recruiter", "Nothing was changed — try again.");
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

export type AccountStatus = UserStatus | "deleted" | "missing" | "company-disabled";

/**
 * Is this session's account still allowed in? RoleRoute signs the user out
 * for anything but active/invited. (Backend: every request re-checks this in
 * requireAuth, together with tokenVersion.)
 */
export async function getAccountStatus(userId: string): Promise<AccountStatus> {
  await latency(80, 160);
  const user = db.users.find((u) => u.id === userId);
  // "missing": e.g. an account signed up before a page reload reset the
  // in-memory data — the session must end.
  if (!user) return "missing";
  if (user.deletedAt) return "deleted";
  if ((user.role === "admin" || user.role === "recruiter") && findCompany(user.companyId)?.status === "disabled") {
    return "company-disabled";
  }
  return user.status;
}

function findRecruiter(id: string, companyId: string): User {
  const user = db.users.find(
    (u) => u.id === id && u.role === "recruiter" && u.companyId === companyId && visible(u)
  );
  if (!user) {
    throw new ApiError(
      "We couldn't find that recruiter — they may have been deleted.",
      404,
      "Go back to the recruiter list."
    );
  }
  return user;
}

// ------------------------------------------------------ candidate profile ---

/** GET /api/me/profile */
export async function getProfile(userId: string): Promise<CandidateProfile> {
  await latency(300, 560);
  maybeFail("load your profile", "Retry in a moment.");

  const existing = db.profiles.find((p) => p.userId === userId);
  if (existing) return clone(existing);

  // A candidate who has never saved a profile still gets a valid empty shape,
  // so the page renders its empty state rather than erroring.
  return {
    userId,
    headline: "",
    location: "",
    phone: "",
    skills: [],
    linkedIn: "",
    portfolio: "",
    resume: null,
  };
}

export type ProfileInput = Omit<CandidateProfile, "userId" | "resume">;

/** PATCH /api/me/profile */
export async function updateProfile(
  userId: string,
  input: ProfileInput
): Promise<CandidateProfile> {
  await latency(420, 760);
  maybeFail("save your profile", "Your changes were kept — try again.");

  let profile = db.profiles.find((p) => p.userId === userId);
  if (!profile) {
    profile = { userId, ...input, resume: null };
    db.profiles.push(profile);
  } else {
    Object.assign(profile, input);
  }
  return clone(profile);
}

// ----------------------------------------------------- AI resume scoring ---

function unreadable(): ApiError {
  return new ApiError(
    "We couldn't read any text in this PDF.",
    422,
    "Scanned or image-only PDFs aren't supported yet — upload a PDF exported from a text editor."
  );
}

/**
 * POST /api/resumes/score-general
 * Backend: extract text with pdf-parse; if empty, return the error above
 * WITHOUT calling Gemini; otherwise ask Gemini for strict JSON
 * { score, feedback[2-3] } judging the resume on its own merits (no job).
 * Frontend phase: the deterministic heuristic in lib/scoring.ts.
 */
export async function scoreResume(file: {
  fileName: string;
  sizeBytes: number;
}): Promise<ResumeScore> {
  // Rule 11: "Analyzing your resume…" is a wait that should feel earned.
  await latency(1400, 2200);
  maybeFail("analyze your resume", "Try again in a moment.");
  try {
    return scoreResumeGeneral(file);
  } catch (err) {
    if (err instanceof UnreadableResumeError) throw unreadable();
    throw err;
  }
}

/**
 * PUT /api/me/resume — replaces the resume on file and re-runs the general
 * score, which is stored on the resume so it is shown again without
 * re-scoring. If the PDF has no readable text the resume is still saved, but
 * unscored, and the error explains why.
 */
export async function updateResume(
  userId: string,
  file: { fileName: string; sizeBytes: number }
): Promise<ResumeFile> {
  await latency(500, 900);
  maybeFail("upload your resume", "Check the file and try again.");

  const nowIso = new Date().toISOString();
  const resume: ResumeFile = {
    key: `resumes/${userId}-${Date.now()}.pdf`,
    fileName: file.fileName,
    sizeBytes: file.sizeBytes,
    uploadedAt: nowIso,
    generalScore: null,
    generalFeedback: null,
    scoredAt: null,
  };

  let profile = db.profiles.find((p) => p.userId === userId);
  if (!profile) {
    profile = { userId, headline: "", location: "", phone: "", skills: [], resume };
    db.profiles.push(profile);
  } else {
    profile.resume = resume;
  }

  const scored = await scoreResume(file);
  resume.generalScore = scored.score;
  resume.generalFeedback = scored.feedback;
  resume.scoredAt = new Date().toISOString();
  return clone(resume);
}

/** POST /api/me/resume/score — re-run the general score on the resume on
 *  file (the retry path when the first analysis failed). */
export async function rescoreResume(userId: string): Promise<ResumeFile> {
  const profile = db.profiles.find((p) => p.userId === userId);
  if (!profile?.resume) {
    await latency(200, 400);
    throw new ApiError("There's no resume on file to analyze.", 404, "Upload a resume first.");
  }
  const scored = await scoreResume(profile.resume);
  profile.resume.generalScore = scored.score;
  profile.resume.generalFeedback = scored.feedback;
  profile.resume.scoredAt = new Date().toISOString();
  return clone(profile.resume);
}
