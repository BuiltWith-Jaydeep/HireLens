// User endpoints — a company admin's team management, plus the candidate
// profile and resume.
//
// MULTI-COMPANY (docs/signup-and-approval-flow.md): every admin endpoint works
// ONLY inside the acting admin's company. An admin never sees or touches
// another company's people, and can't disable a candidate's platform account.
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
//
// Team management is on the server since phases.md B9: the actor is the
// session cookie's user and the company is always their own
// (server/src/services/team.ts). The mock bodies live on as the test fake
// server (test/fake-server/team.ts).

import type {
  CandidateProfile,
  CreateRecruiterInput,
  RecruiterSummary,
  RecruiterWithPassword,
  ResumeFile,
  ResumeScore,
  User,
  UserStatus,
} from "@shared/types";
import { scoreResumeGeneral, UnreadableResumeError } from "@shared/scoring";
import { ApiError, latency, maybeFail } from "./client";
import { http } from "./http";

export type { CreateRecruiterInput, RecruiterSummary, RecruiterWithPassword };

const recruiterPath = (id: string) => `/admin/recruiters/${encodeURIComponent(id)}`;

/** GET /api/admin/users — the admin's company: its admin and recruiters plus
 *  the newest candidates who applied to one of its jobs (name, email and
 *  status only). Nobody from another company. */
export async function getUsers(): Promise<User[]> {
  return http.get<User[]>("/admin/users");
}

// ------------------------------------------------------------ recruiters ---

/** GET /api/admin/recruiters — the company's team (pending and rejected
 *  signups live in Access requests). */
export async function getRecruiters(): Promise<RecruiterSummary[]> {
  return http.get<RecruiterSummary[]>("/admin/recruiters");
}

/** GET /api/admin/recruiters/:id */
export async function getRecruiter(id: string): Promise<RecruiterSummary> {
  return http.get<RecruiterSummary>(recruiterPath(id));
}

/** POST /api/admin/recruiters — the admin adds someone to THEIR company. The
 *  temporary password is in this one answer and nowhere else. */
export async function createRecruiter(input: CreateRecruiterInput): Promise<RecruiterWithPassword> {
  return http.post<RecruiterWithPassword>("/admin/recruiters", input);
}

/** PATCH /api/admin/recruiters/:id — a changed email must be verified again
 *  at the next login. */
export async function updateRecruiter(id: string, input: CreateRecruiterInput): Promise<User> {
  return http.patch<User>(recruiterPath(id), input);
}

/** POST /api/admin/recruiters/:id/reset-password — a new temporary password;
 *  the recruiter goes back to first-login setup (code + own password). */
export async function resetRecruiterPassword(id: string): Promise<{ temporaryPassword: string }> {
  return http.post<{ temporaryPassword: string }>(`${recruiterPath(id)}/reset-password`);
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

/** PATCH /api/admin/users/:id/status — disable or re-enable one of the
 *  company's recruiters. A disabled user can't log in. Disabling a recruiter
 *  who owns any non-closed job requires `reassignToId`. */
export async function setUserStatus(
  id: string,
  status: Extract<UserStatus, "active" | "disabled">,
  reassignToId?: string
): Promise<User> {
  return http.patch<User>(`/admin/users/${encodeURIComponent(id)}/status`, { status, reassignToId });
}

/**
 * DELETE /api/admin/recruiters/:id — soft delete.
 * Their non-closed jobs must move to another active recruiter of the company
 * (`reassignToId`), who is notified. Closed jobs stay as history.
 */
export async function deleteRecruiter(id: string, reassignToId?: string): Promise<void> {
  await http.delete<void>(recruiterPath(id), reassignToId ? { query: { reassignTo: reassignToId } } : undefined);
}

export type AccountStatus = UserStatus | "deleted" | "missing" | "company-disabled";

/**
 * GET /api/me/account-status — is this session's account still allowed in?
 * RoleRoute signs the user out, with the reason, for anything but "active".
 * The server answers for the cookie's own user (there is no id to pass), and
 * re-checks the same things on every other request in `requireAuth`.
 */
export async function getAccountStatus(): Promise<AccountStatus> {
  return (await http.get<{ status: AccountStatus }>("/me/account-status")).status;
}

// ------------------------------------------------------ candidate profile ---
// On the server since B6 (the mock bodies live on as the test fake server:
// test/fake-server/uploads.ts). The server acts for the cookie's own user:
// getProfile and rescoreResume lost their id (like getAccountStatus in B5);
// the others keep it as an unused first parameter.

/** GET /api/me/profile */
export async function getProfile(): Promise<CandidateProfile> {
  return http.get<CandidateProfile>("/me/profile");
}

export type ProfileInput = Omit<CandidateProfile, "userId" | "resume">;

/** PATCH /api/me/profile */
export async function updateProfile(_userId: string, input: ProfileInput): Promise<CandidateProfile> {
  return http.patch<CandidateProfile>("/me/profile", input);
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
 * PUT /api/me/resume { key } — the checked upload (see upload.ts) becomes the
 * resume on file; the server stores it, scores it (interim heuristic until
 * B13) and deletes the replaced one unless an application was sent with it.
 * A scanned PDF is stored unscored, with its warning.
 */
export async function updateResume(
  _userId: string,
  file: { key: string; fileName: string; sizeBytes: number }
): Promise<ResumeFile> {
  return http.put<ResumeFile>("/me/resume", { key: file.key });
}

/** POST /api/me/resume/score — re-run the general score on the resume on
 *  file (the retry path when the first analysis failed). */
export async function rescoreResume(): Promise<ResumeFile> {
  return http.post<ResumeFile>("/me/resume/score");
}
