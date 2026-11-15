// Auth endpoints. Full flow: docs/signup-and-approval-flow.md.
//
//   Candidate  signup → 6-digit email code → signed in.
//   Company    signup (the CEO/owner) → email code → a HireLens super-admin
//              approves the company → the admin can log in.
//   Recruiter  signup → matched to an ACTIVE or PENDING company (website →
//              name → LinkedIn; no match = refused) → email code → that
//              company's admin approves (for a pending company: once HireLens
//              has approved it) → the recruiter can log in.
//   Invited    recruiter (created by their admin) → first login with the
//              temporary password → email code + own password → active.
//   Super-admin: never through the login form — only the hidden passphrase gate.
//
// Everything here runs ON THE SERVER: login, logout, the session, an invited
// recruiter's setup and the hidden gate since phases.md B5; the three signups
// and email verification since B7 (real emails, real codes). The session is an
// httpOnly cookie the server sets — this file never sees it. The former
// in-app bodies are only the client tests' fake server (src/test/fake-server/).

import type { Company, CompanySize, ExperienceLevel, Industry, MatchedCompanyStamp, User, WorkPreference } from "@shared/types";
import { ADMIN_DESIGNATIONS, RECRUITER_DESIGNATIONS } from "@shared/types";
import { passwordProblem } from "@shared/validation/auth";
import { ApiError } from "./client";
import { http } from "./http";

/** The same password rule every signup form shows (8+, a number, a symbol). */
export { passwordProblem };

// --------------------------------------------- session (on the server) ---

/** What login, setup, the gate and /auth/me answer. */
interface SessionBody {
  user: User;
  company: Company | null;
}

/** POST /api/auth/login — every account state has its own answer (an
 *  `ApiError` with a `code`), revealed only after the password matched. */
export async function signInWithPassword(
  email: string,
  password: string,
  options: {
    /** "Remember me": false = signed out when the browser closes (B18). */
    remember?: boolean;
    /** Needed only after three wrong tries — the server answers `human-check` when it is. */
    turnstileToken?: string;
  } = {}
): Promise<User> {
  return (await http.post<SessionBody>("/auth/login", { email, password, ...options }, { auth: false })).user;
}

/** GET /api/auth/me — the signed-in user, or null when there is no session
 *  (called once when the app starts). */
export async function getSession(): Promise<User | null> {
  // BUG-005: with no sign-in flag there is nobody to ask about, so don't ask
  // (the server's 401 would be printed in the console as a red error).
  if (typeof document !== "undefined" && !/(?:^|;\s*)hl_in=1(?:;|$)/.test(document.cookie)) return null;
  try {
    return (await http.get<SessionBody>("/auth/me", { auth: false })).user;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

/** POST /api/auth/logout — ends the session on the server (on every device). */
export async function signOutSession(): Promise<void> {
  await http.post("/auth/logout", undefined, { auth: false });
}

// --------------------------------------------------------------- signups ---

export interface SignupResult {
  email: string;
  /** Seconds before another code may be requested. */
  resendIn: number;
}

/** A recruiter signup also says which company it matched. */
export interface RecruiterSignupResult extends SignupResult {
  matched: MatchedCompanyStamp;
}

/** Every signup carries the Turnstile widget's token; the server checks it
 *  before anything else (features/auth/Turnstile.tsx). */
interface HumanCheck {
  turnstileToken?: string;
}

export interface CandidateSignupInput extends HumanCheck {
  firstName: string;
  surname: string;
  email: string;
  mobile: string;
  password: string;
  location: string;
  jobTitle?: string;
  skills: string[];
  linkedIn?: string;
  portfolio?: string;
  /** The key of the resume uploaded (and checked) on the signup page. */
  resumeKey?: string | null;
  /** The wizard's other details (B19, D4): kept on the profile, never sent to the AI. */
  fatherName?: string | null;
  experienceLevel?: ExperienceLevel | null;
  preferredLocation?: string | null;
  /** Whole rupees a year. */
  expectedSalary?: number | null;
  workPreference?: WorkPreference | null;
  /** The key of the photo uploaded (and checked) on the signup page. */
  photoKey?: string | null;
}

/** POST /api/auth/signup — candidates only; the role is set by the server,
 *  never by the client. Creates the account (unverified), the profile and (if
 *  given) the resume with its general score, then emails a code. */
export async function registerCandidate(input: CandidateSignupInput): Promise<SignupResult> {
  return http.post<SignupResult>("/auth/signup", input, { auth: false });
}

export interface CompanyDetailsInput {
  name: string;
  website: string;
  linkedInUrl: string;
  industryId: string;
  industryOther?: string | null;
  size: CompanySize;
  hqCity: string;
  about: string;
  foundedYear?: number | null;
  /** The key of the logo uploaded (and checked) on the signup page. */
  logoKey?: string | null;
}

export interface CompanySignupInput extends HumanCheck {
  fullName: string;
  email: string;
  mobile: string;
  password: string;
  designation: (typeof ADMIN_DESIGNATIONS)[number];
  company: CompanyDetailsInput;
}

/**
 * POST /api/auth/company-signup — the company's CEO / owner registers the
 * company and becomes its one admin. The company is PENDING until a HireLens
 * super-admin approves it (after the email code is entered).
 */
export async function registerCompany(input: CompanySignupInput): Promise<SignupResult> {
  return http.post<SignupResult>("/auth/company-signup", input, { auth: false });
}

export interface RecruiterSignupInput extends HumanCheck {
  fullName: string;
  email: string;
  mobile: string;
  password: string;
  designation: (typeof RECRUITER_DESIGNATIONS)[number];
  /** What they typed about their company — used to FIND it, never to
   *  change it (the company admin's profile is the truth). */
  company: CompanyDetailsInput;
}

/**
 * POST /api/auth/recruiter-requests — a recruiter asks to join a company
 * that is ACTIVE, or still PENDING HireLens review (the request waits until
 * the company is approved). Matching: website → name → LinkedIn. No match:
 * refused — only a company's admin can bring a company onto HireLens.
 */
export async function requestRecruiterAccess(input: RecruiterSignupInput): Promise<RecruiterSignupResult> {
  return http.post<RecruiterSignupResult>("/auth/recruiter-requests", input, { auth: false });
}

// ---------------------------------------------------- email verification ---

/** POST /api/auth/verify-email/send — (re)send a code. Always answers the
 *  same way whether or not the email exists (no account probing). */
export async function sendVerificationCode(email: string, turnstileToken?: string): Promise<{ resendIn: number }> {
  return http.post<{ resendIn: number }>("/auth/verify-email/send", { email, turnstileToken }, { auth: false });
}

export type VerifyOutcome =
  | { outcome: "signed-in"; user: User }
  | {
      outcome: "awaiting-approval";
      reviewer: "hirelens" | "company-admin";
      companyName: string;
      /** Recruiter joining a company HireLens hasn't approved yet: the
       *  admin sees the request once the company is approved. */
      companyPending?: boolean;
      /** BUG-007: a one-time token for requestStatus — kept in sessionStorage
       *  so the "awaiting approval" screen survives a reload. */
      ticket: string;
    };

/**
 * POST /api/auth/verify-email — check the code AND the account's password (the
 * code alone never signs anyone in). A candidate (or an existing user who had
 * to re-verify) is signed in. A company or recruiter signup becomes a PENDING
 * request and its reviewers are told (in-app + email). Every failure gets the
 * same answer.
 */
export async function verifyEmail(email: string, code: string, password: string): Promise<VerifyOutcome> {
  type Answer = ({ outcome: "signed-in" } & SessionBody) | Exclude<VerifyOutcome, { outcome: "signed-in" }>;
  const answer = await http.post<Answer>("/auth/verify-email", { email, code, password }, { auth: false });
  if (answer.outcome !== "signed-in") return answer;
  return { outcome: "signed-in", user: answer.user };
}

export type RequestStatus =
  | { status: "pending" }
  | { status: "approved"; companyName: string }
  | { status: "rejected"; companyName: string };

/** POST /api/auth/request-status (BUG-007) — polled by the "awaiting
 *  approval" screen. The ticket alone is the credential; an unknown, already-
 *  read or expired one answers the same as a genuinely pending request. */
export async function getRequestStatus(ticket: string): Promise<RequestStatus> {
  return http.post<RequestStatus>("/auth/request-status", { ticket }, { auth: false });
}

// ------------------------------------------------ invited first-login setup ---

/** POST /api/auth/setup/resend */
export async function resendSetupCode(ticket: string): Promise<{ resendIn: number }> {
  return http.post<{ resendIn: number }>("/auth/setup/resend", { ticket }, { auth: false });
}

/** POST /api/auth/setup — an invited recruiter's first login: the emailed
 *  code proves the address, the new password replaces the temporary one. */
export async function completeAccountSetup(input: { ticket: string; code: string; password: string }): Promise<User> {
  return (await http.post<SessionBody>("/auth/setup", input, { auth: false })).user;
}

// --------------------------------------------------- hidden super-admin ---

/**
 * POST /api/auth/superadmin — the hidden gate on the login page. The server
 * compares the passphrase with a bcrypt hash from its own environment. Every
 * failure looks the same, and after `superadminMaxAttempts` failures the gate
 * stays shut for `superadminLockMinutes` — even for the right passphrase.
 */
export async function unlockSuperAdmin(passphrase: string, turnstileToken?: string): Promise<User> {
  return (await http.post<SessionBody>("/auth/superadmin", { passphrase, turnstileToken }, { auth: false })).user;
}

// --------------------------------------------------------- signup lookups ---

export interface SignupOptions {
  industries: Industry[];
  companySizes: readonly CompanySize[];
  adminDesignations: readonly string[];
  recruiterDesignations: readonly string[];
  /** The lists behind the website key, so the screen can show "we'll match you by …". */
  websiteLists: { sharedHosts: string[]; secondLevelSuffixes: string[] };
}

/** GET /api/lookups/signup — the dropdown lists (industries from the DB). */
export async function getSignupOptions(): Promise<SignupOptions> {
  return http.get<SignupOptions>("/lookups/signup", { auth: false });
}

// ------------------------------------------------ passwords (phases.md B17) ---

/** POST /api/auth/forgot-password — emails a 6-digit code to an account that
 *  can log in. Always answers the same way, whether or not the email exists. */
export async function requestPasswordReset(email: string, turnstileToken?: string): Promise<{ resendIn: number }> {
  return http.post<{ resendIn: number }>("/auth/forgot-password", { email, turnstileToken }, { auth: false });
}

/** POST /api/auth/reset-password — the code plus a new password (and the "not a
 *  robot" token: every code guess costs one). Nobody is signed in by it: the
 *  person logs in with the new password. */
export async function resetPassword(input: { email: string; code: string; password: string; turnstileToken?: string }): Promise<void> {
  await http.post("/auth/reset-password", input, { auth: false });
}

/** POST /api/me/password — the current password plus a new one. This browser
 *  stays signed in (the server sets a new cookie); every other session ends. */
export async function changePassword(input: { currentPassword: string; newPassword: string }): Promise<User> {
  return (await http.post<SessionBody>("/me/password", input)).user;
}

/** A candidate fixes their own first name and surname (Account page). */
export async function updateMyName(input: { firstName: string; surname: string }): Promise<User> {
  return (await http.patch<SessionBody>("/me/name", input)).user;
}

/** A company admin fixes their own name, mobile and designation (Account page). */
export async function updateMyDetails(input: { name: string; phone: string; designation: string }): Promise<User> {
  return (await http.patch<SessionBody>("/me/details", input)).user;
}
