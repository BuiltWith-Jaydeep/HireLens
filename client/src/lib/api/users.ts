// User endpoints — Admin's user & recruiter management, plus the candidate
// profile and resume.
//
// ACCESS-CONTROL CRITICAL (prd.md §3, Scenario E): creating a Recruiter exists
// ONLY here, behind the Admin panel. Candidates self-register; the single Admin
// is seeded directly in the database. There is deliberately no createAdmin().
//
// Recruiter management follows UML 3.2.6: create / edit / reset password
// (temporary password shown once) / disable / enable / soft delete. Nobody's
// jobs are left without an owner who can work them:
//   • disabling a recruiter who owns active (published or closing) jobs
//     requires reassigning those jobs;
//   • deleting one requires reassigning their active AND draft jobs.
// Jobs go to another active or invited recruiter, who is notified. None of
// the other actions notify anyone.

import type {
  CandidateProfile,
  Job,
  ResumeFile,
  ResumeScore,
  User,
  UserStatus,
} from "../../types";
import { scoreResumeGeneral, UnreadableResumeError } from "../scoring";
import { ApiError, clone, latency, maybeFail, nextId } from "./client";
import { capacityOf, notify } from "./internal";
import { db } from "./store";

const visible = (u: User) => !u.deletedAt;

/** GET /api/admin/users — everyone except soft-deleted accounts. */
export async function getUsers(): Promise<User[]> {
  await latency();
  maybeFail("load the user list", "Retry in a moment.");

  const rows = db.users
    .filter(visible)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  return clone(rows);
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
  return clone({
    ...u,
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
  });
}

/** GET /api/admin/recruiters */
export async function getRecruiters(): Promise<RecruiterSummary[]> {
  await latency();
  maybeFail("load the recruiters", "Retry in a moment.");

  return db.users
    .filter((u) => u.role === "recruiter" && visible(u))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(summarize);
}

/** GET /api/admin/recruiters/:id */
export async function getRecruiter(id: string): Promise<RecruiterSummary> {
  await latency();
  maybeFail("load this recruiter", "Retry in a moment.");
  return summarize(findRecruiter(id));
}

export interface CreateRecruiterInput {
  name: string;
  email: string;
  phone?: string;
  company: string;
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

function assertEmailFree(email: string, exceptId?: string) {
  const taken = db.users.some(
    (u) => u.id !== exceptId && !u.deletedAt && u.email.toLowerCase() === email
  );
  if (taken) {
    throw new ApiError(
      "This email is already registered.",
      409,
      "Use a different email, or find the existing account in the list."
    );
  }
}

/** POST /api/admin/recruiters — the ONLY path that creates a recruiter. */
export async function createRecruiter(
  input: CreateRecruiterInput
): Promise<RecruiterWithPassword> {
  await latency(480, 860);
  maybeFail("create this account", "Your details were kept — try again.");

  const email = input.email.trim().toLowerCase();
  assertEmailFree(email);

  const user: User = {
    id: nextId("u-rec"),
    name: input.name.trim(),
    email,
    // Role is assigned by the server, never chosen by the client.
    role: "recruiter",
    status: "invited",
    phone: input.phone || undefined,
    company: input.company.trim(),
    designation: input.designation?.trim() || undefined,
    createdAt: new Date().toISOString(),
  };
  db.users.unshift(user);
  const password = temporaryPassword();
  db.passwords[user.id] = password;
  return { user: clone(user), temporaryPassword: password };
}

/** PATCH /api/admin/recruiters/:id */
export async function updateRecruiter(
  id: string,
  input: CreateRecruiterInput
): Promise<User> {
  await latency(420, 760);
  maybeFail("save these details", "Your changes were kept — try again.");

  const user = findRecruiter(id);
  const email = input.email.trim().toLowerCase();
  assertEmailFree(email, id);
  Object.assign(user, {
    name: input.name.trim(),
    email,
    phone: input.phone || undefined,
    company: input.company.trim(),
    designation: input.designation?.trim() || undefined,
  });
  return clone(user);
}

/** POST /api/admin/recruiters/:id/reset-password */
export async function resetRecruiterPassword(
  id: string
): Promise<{ temporaryPassword: string }> {
  await latency(420, 760);
  maybeFail("reset the password", "Try again in a moment.");
  findRecruiter(id);
  const password = temporaryPassword();
  db.passwords[id] = password;
  return { temporaryPassword: password };
}

/** Can this recruiter receive another recruiter's jobs? Invited recruiters
 *  count: they can log in with their temporary password. */
export function canReceiveJobs(u: Pick<User, "role" | "status" | "deletedAt">): boolean {
  return u.role === "recruiter" && (u.status === "active" || u.status === "invited") && !u.deletedAt;
}

/** The recruiters who could take over `from`'s jobs. */
export function reassignReceivers<T extends User>(from: Pick<User, "id">, all: T[]): T[] {
  return all.filter((r) => r.id !== from.id && canReceiveJobs(r));
}

/** Move `jobs` from `from` to the recruiter `toId`, and tell them. */
function reassignJobs(from: User, jobs: Job[], toId: string | undefined, verb: string) {
  if (!jobs.length) return;
  if (!toId) {
    throw new ApiError(
      `${from.name} still owns ${jobs.length} job${jobs.length === 1 ? "" : "s"}. Reassign them before ${verb}.`,
      409,
      "Choose a recruiter to receive the jobs."
    );
  }
  const target = db.users.find((u) => u.id === toId);
  if (!target || target.id === from.id || !canReceiveJobs(target)) {
    throw new ApiError(
      "Jobs can only be reassigned to another active or invited recruiter.",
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
}

const ownedJobs = (id: string, statuses: Job["status"][]) =>
  db.jobs.filter((j) => j.postedByRecruiterId === id && statuses.includes(j.status));

/** PATCH /api/admin/users/:id/status — disable or re-enable an account.
 *  A disabled user can't log in. Disabling a recruiter who owns active
 *  (published or closing) jobs requires `reassignToId`, so those boards keep
 *  an owner who can work them. Their drafts stay, for when they're enabled. */
export async function setUserStatus(
  id: string,
  status: Extract<UserStatus, "active" | "disabled">,
  reassignToId?: string
): Promise<User> {
  await latency(320, 600);
  maybeFail("update this account", "Try again in a moment.");

  const user = db.users.find((u) => u.id === id && visible(u));
  if (!user) {
    throw new ApiError("We couldn't find that account.", 404, "Refresh the list.");
  }
  if (user.role === "admin") {
    throw new ApiError("Admin accounts can't be disabled here.", 403, "Admins are managed during setup.");
  }
  if (status === "disabled" && user.role === "recruiter" && user.status !== "disabled") {
    reassignJobs(user, ownedJobs(id, ["published", "closing"]), reassignToId, "disabling the account");
  }
  user.status = status;
  return clone(user);
}

/**
 * DELETE /api/admin/recruiters/:id — soft delete.
 * Their active (published or closing) AND draft jobs must move to another
 * active or invited recruiter (`reassignToId`), who is notified. Closed jobs
 * stay under the deleted recruiter as history.
 */
export async function deleteRecruiter(
  id: string,
  reassignToId?: string
): Promise<void> {
  await latency(480, 860);
  maybeFail("delete this recruiter", "Nothing was changed — try again.");

  const user = findRecruiter(id);
  reassignJobs(user, ownedJobs(id, ["published", "closing", "draft"]), reassignToId, "deleting");

  user.deletedAt = new Date().toISOString();
  user.status = "disabled";
}

/**
 * Frontend-phase login check: is this account allowed in? The real backend
 * checks status only after the password is confirmed (UML 3.2.2).
 */
export async function getAccountStatus(userId: string): Promise<UserStatus | "deleted" | "missing"> {
  await latency(80, 160);
  const user = db.users.find((u) => u.id === userId);
  // "missing": e.g. an account signed up before a page reload reset the
  // in-memory data — the session must end.
  if (!user) return "missing";
  return user.deletedAt ? "deleted" : user.status;
}

function findRecruiter(id: string): User {
  const user = db.users.find((u) => u.id === id && u.role === "recruiter" && visible(u));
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
