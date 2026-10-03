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
// ON THE SERVER since phases.md B5: login, logout, the session, an invited
// recruiter's setup and the hidden gate (the functions that call `http`). The
// session is an httpOnly cookie the server sets — this file never sees it.
//
// STILL ON THE IN-APP MOCK until B7: the three signups and email
// verification. They read and write the in-memory tables, so an account they
// create exists only in this browser tab and cannot log in on the server yet.

import type {
  AccessRequest,
  Company,
  CompanySize,
  Industry,
  User,
} from "@shared/types";
import {
  ADMIN_DESIGNATIONS,
  COMPANY_SIZES,
  OTHER_INDUSTRY_ID,
  RECRUITER_DESIGNATIONS,
} from "@shared/types";
import { companyRequestFlags, matchCompany, recruiterRequestFlags } from "@shared/company/matching";
import { companyNameKey, linkedInKey, normalizeWebsite, parseWebUrl, websiteKey } from "@shared/company/normalize";
import { scoreResumeGeneral } from "@shared/scoring";
import { formatDateTime } from "../utils/format";
import { passwordProblem } from "@shared/validation/auth";
import { ApiError, clone, latency, maybeFail, nextId } from "./client";
import { http } from "./http";
import { bridgeSession } from "./transition";
import {
  audit,
  companyAdmins,
  consumeCode,
  cooldownEnd,
  findCompany,
  isoIn,
  issueCode,
  latestSignupRequest,
  ms,
  notify,
  publicUser,
  sendEmail,
  superAdmins,
  sweepExpired,
} from "./internal";
import { db } from "./store";


const first = (name: string) => name.split(" ")[0];

/** The same password rule every signup form shows (8+, a number, a symbol). */
export { passwordProblem };

function assertPassword(password: string) {
  const problem = passwordProblem(password);
  if (problem) throw new ApiError(`That password is too weak. ${problem}`, 400, "Choose a stronger password.");
}

// --------------------------------------------- session (on the server) ---

/** What login, setup, the gate and /auth/me answer. */
interface SessionBody {
  user: User;
  company: Company | null;
}

/** Still-mocked domains must recognise the signed-in user (transition.ts). */
function startSession({ user, company }: SessionBody): User {
  bridgeSession(user, company);
  return user;
}

/** POST /api/auth/login — every account state has its own answer (an
 *  `ApiError` with a `code`), revealed only after the password matched. */
export async function signInWithPassword(email: string, password: string): Promise<User> {
  return startSession(await http.post<SessionBody>("/auth/login", { email, password }, { auth: false }));
}

/** GET /api/auth/me — the signed-in user, or null when there is no session
 *  (called once when the app starts). */
export async function getSession(): Promise<User | null> {
  try {
    return startSession(await http.get<SessionBody>("/auth/me", { auth: false }));
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

/** POST /api/auth/logout — ends the session on the server (on every device). */
export async function signOutSession(): Promise<void> {
  await http.post("/auth/logout", undefined, { auth: false });
}

// ---------------------------------------------------------- email in use ---


/**
 * One email = one account, across every role (A6). A rejected signup frees
 * its email after the cooldown; an UNVERIFIED signup can simply be started
 * again (its owner never proved the address, so nothing is lost).
 */
function claimEmail(email: string): void {
  const existing = db.users.find((u) => !u.deletedAt && u.email.toLowerCase() === email);
  if (!existing) return;
  const now = new Date().toISOString();
  const req = latestSignupRequest(existing.id);

  if (existing.status === "rejected") {
    const until = cooldownEnd(req?.reviewedAt ?? existing.createdAt);
    if (Date.now() < until) {
      throw new ApiError(
        "A request from this email was not approved recently.",
        429,
        `You can apply again after ${formatDateTime(new Date(until).toISOString())}.`,
        { code: "cooldown" }
      );
    }
    existing.deletedAt = now;
    return;
  }
  const unverifiedSignup =
    (existing.status === "pending" && req?.status === "unverified") ||
    (existing.role === "candidate" && !existing.emailVerifiedAt);
  if (unverifiedSignup) {
    if (req && req.status === "unverified") req.status = "expired";
    const c = req?.kind === "company-registration" ? findCompany(req.companyId) : undefined;
    if (c && c.status === "pending") c.status = "rejected";
    existing.deletedAt = now;
    return;
  }
  throw new ApiError(
    existing.role === "candidate"
      ? "This email already has a candidate account on HireLens."
      : existing.status === "pending"
        ? "This email already has a request waiting for approval."
        : "An account with this email already exists.",
    409,
    existing.status === "pending"
      ? "You'll get an email when it's decided. Use a different email for a different account."
      : "Log in instead, or sign up with a different email — one email can hold only one account."
  );
}

export interface SignupResult {
  email: string;
  /** Seconds before another code may be requested. */
  resendIn: number;
}

function signupResult(user: User): SignupResult {
  return { email: user.email, resendIn: db.settings.otpResendSeconds };
}

// ------------------------------------------------------ candidate signup ---

export interface CandidateSignupInput {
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
  resume?: { fileName: string; sizeBytes: number } | null;
}

/** POST /api/auth/signup — candidates only; the role is set here, never by
 *  the client. Creates the account (unverified), the profile and (if given)
 *  the resume with its general AI score, then emails a code. */
export async function registerCandidate(input: CandidateSignupInput): Promise<SignupResult> {
  await latency(900, 1400);
  maybeFail("create your account", "Your details are still filled in — try again.");
  sweepExpired();

  const email = input.email.trim().toLowerCase();
  claimEmail(email);
  assertPassword(input.password);

  const now = new Date().toISOString();
  const user: User = {
    id: nextId("u-cand"),
    name: [input.firstName, input.surname].map((s) => s.trim()).filter(Boolean).join(" "),
    email,
    role: "candidate",
    status: "active",
    companyId: null,
    phone: input.mobile,
    emailVerifiedAt: null,
    createdAt: now,
  };
  db.users.unshift(user);
  db.passwords[user.id] = input.password;

  let resume = null;
  if (input.resume) {
    resume = {
      key: `resumes/${user.id}-${Date.now()}.pdf`,
      fileName: input.resume.fileName,
      sizeBytes: input.resume.sizeBytes,
      uploadedAt: now,
      generalScore: null as number | null,
      generalFeedback: null as string[] | null,
      scoredAt: null as string | null,
    };
    try {
      const scored = scoreResumeGeneral(input.resume);
      resume.generalScore = scored.score;
      resume.generalFeedback = scored.feedback;
      resume.scoredAt = now;
    } catch {
      // Unreadable PDF: kept unscored; the profile page offers a retry.
    }
  }
  db.profiles.push({
    userId: user.id,
    headline: input.jobTitle?.trim() ?? "",
    location: input.location.trim(),
    phone: input.mobile,
    skills: input.skills,
    linkedIn: input.linkedIn ?? "",
    portfolio: input.portfolio ?? "",
    resume,
  });
  issueCode(user, "verify-email");
  return signupResult(user);
}

// ------------------------------------------ company details (validation) ---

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
  logoUrl?: string | null;
}

function assertCompanyDetails(c: CompanyDetailsInput, { strictAbout }: { strictAbout: boolean }) {
  const bad = (message: string, action: string) => new ApiError(message, 400, action);
  if (c.name.trim().length < 2) throw bad("Enter the company's name.", "Fix it and try again.");
  if (!parseWebUrl(c.website)) throw bad("The company website doesn't look like a web address.", "Use the full address, e.g. https://yourcompany.com.");
  if (!linkedInKey(c.linkedInUrl)) {
    throw bad("The LinkedIn link isn't a LinkedIn company page or profile.", "Paste a link like https://www.linkedin.com/company/your-company.");
  }
  if (!COMPANY_SIZES.includes(c.size)) throw bad("Pick the company size.", "Choose one of the size bands.");
  const industry = db.industries.find((i) => i.id === c.industryId && i.active);
  if (!industry && c.industryId !== OTHER_INDUSTRY_ID) throw bad("Pick the company's industry.", "Choose one from the list, or Other.");
  if (c.industryId === OTHER_INDUSTRY_ID && !(c.industryOther ?? "").trim()) {
    throw bad("Type the company's industry.", "Fill in the Other industry field.");
  }
  if (strictAbout && (c.about.trim().length < 50 || c.about.trim().length > 1000)) {
    throw bad("Describe the company in 50 to 1,000 characters.", "Adjust the About field.");
  }
  if (c.foundedYear != null && (c.foundedYear < 1800 || c.foundedYear > new Date().getFullYear())) {
    throw bad("The founding year doesn't look right.", "Enter a year like 2019, or leave it empty.");
  }
}

// -------------------------------------------------------- company signup ---

export interface CompanySignupInput {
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
  await latency(900, 1400);
  maybeFail("register your company", "Your details are still filled in — try again.");
  sweepExpired();

  const email = input.email.trim().toLowerCase();
  assertCompanyDetails(input.company, { strictAbout: true });
  if (!ADMIN_DESIGNATIONS.includes(input.designation)) {
    throw new ApiError("Pick your designation.", 400, "Choose one from the list.");
  }
  const site = websiteKey(input.company.website, db.lookups)!;

  // One admin per website (C7): a pending or active company holds it; a
  // rejected one frees it after the cooldown.
  const holder = db.companies.find(
    (c) => c.domainKey === site.key && (c.status === "pending" || c.status === "active" || c.status === "disabled")
  );
  if (holder) {
    throw new ApiError(
      holder.status === "pending"
        ? `${holder.name} (${holder.website}) is already registered and waiting for review.`
        : `${holder.name} (${holder.website}) is already on HireLens — each company has exactly one admin.`,
      409,
      "If you work there, ask its admin to add you, or sign up as a recruiter instead."
    );
  }
  const rejected = db.companies.find((c) => c.domainKey === site.key && c.status === "rejected");
  if (rejected) {
    const req = db.accessRequests.find((r) => r.companyId === rejected.id && r.kind === "company-registration");
    const until = cooldownEnd(req?.reviewedAt ?? rejected.updatedAt);
    if (Date.now() < until) {
      throw new ApiError(
        "This website's registration was not approved recently.",
        429,
        `It can be registered again after ${formatDateTime(new Date(until).toISOString())}.`,
        { code: "cooldown" }
      );
    }
  }
  claimEmail(email);
  assertPassword(input.password);

  const now = new Date().toISOString();
  const companyId = nextId("co");
  const user: User = {
    id: nextId("u-admin"),
    name: input.fullName.trim(),
    email,
    role: "admin",
    status: "pending",
    companyId,
    designation: input.designation,
    phone: input.mobile,
    linkedIn: input.company.linkedInUrl.trim(),
    emailVerifiedAt: null,
    createdAt: now,
  };
  const company: Company = {
    id: companyId,
    name: input.company.name.trim(),
    website: normalizeWebsite(input.company.website),
    domainKey: site.key,
    sharedHost: site.sharedHost,
    linkedInUrl: input.company.linkedInUrl.trim(),
    linkedInKey: linkedInKey(input.company.linkedInUrl)?.key ?? null,
    nameKey: companyNameKey(input.company.name, db.lookups.nameStopwords),
    industryId: input.company.industryId,
    industryOther: input.company.industryId === OTHER_INDUSTRY_ID ? (input.company.industryOther ?? "").trim() : null,
    size: input.company.size,
    hqCity: input.company.hqCity.trim(),
    foundedYear: input.company.foundedYear ?? null,
    about: input.company.about.trim(),
    logoUrl: input.company.logoUrl ?? null,
    status: "pending",
    adminUserId: user.id,
    rejectionReason: null,
    approvedAt: null,
    disabledAt: null,
    createdAt: now,
    updatedAt: now,
  };
  const request: AccessRequest = {
    id: nextId("req"),
    kind: "company-registration",
    status: "unverified",
    userId: user.id,
    companyId,
    matchedBy: null,
    submitted: { name: company.name, website: company.website, linkedInUrl: company.linkedInUrl },
    changes: null,
    flags: companyRequestFlags(
      {
        applicant: { email },
        typed: { name: company.name, website: company.website, linkedInUrl: company.linkedInUrl },
        others: db.companies.filter((c) => c.status === "active" || c.status === "pending"),
      },
      db.lookups
    ),
    verifiedAt: null,
    reviewerId: null,
    reviewedAt: null,
    rejectionReason: null,
    expiresAt: isoIn(ms.hours(db.settings.unverifiedTtlHours)),
    createdAt: now,
  };
  db.users.unshift(user);
  db.companies.unshift(company);
  db.accessRequests.unshift(request);
  db.passwords[user.id] = input.password;

  audit(user, {
    companyId,
    action: "company.registered",
    targetType: "company",
    targetId: companyId,
    summary: `Registered ${company.name} (${company.website}).`,
  });
  issueCode(user, "verify-email");
  return signupResult(user);
}

// ------------------------------------------------------ recruiter signup ---

export interface RecruiterSignupInput {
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
 * that is ACTIVE, or still PENDING HireLens review (decision B10: a colleague
 * of a brand-new company can sign up at the same time; the request waits
 * until the company is approved). Matching: website → name → LinkedIn. No
 * match: refused — only a company's admin can bring a company onto
 * HireLens. Disabled and rejected companies can't be joined.
 */
export async function requestRecruiterAccess(input: RecruiterSignupInput): Promise<SignupResult> {
  await latency(900, 1400);
  maybeFail("send your request", "Your details are still filled in — try again.");
  sweepExpired();

  const email = input.email.trim().toLowerCase();
  assertCompanyDetails(input.company, { strictAbout: false });
  if (!RECRUITER_DESIGNATIONS.includes(input.designation)) {
    throw new ApiError("Pick your designation.", 400, "Choose one from the list.");
  }
  claimEmail(email);
  assertPassword(input.password);

  const typed = {
    name: input.company.name.trim(),
    website: input.company.website.trim(),
    linkedInUrl: input.company.linkedInUrl.trim(),
  };
  const joinable = db.companies.filter((c) => c.status === "active" || c.status === "pending");
  const match = matchCompany(typed, joinable, db.lookups);
  if (match.status === "none") {
    throw new ApiError(
      `We couldn't find "${typed.name}" on HireLens.`,
      404,
      "Your company's admin (its CEO or owner) has to register the company first. Ask them to sign up as a company, then send your request again.",
      { code: "company-not-found" }
    );
  }
  if (match.status === "ambiguous") {
    throw new ApiError(
      `More than one company on HireLens is called "${typed.name}".`,
      409,
      "Check the website address — it must be your company's own website.",
      { code: "company-ambiguous" }
    );
  }

  const company = match.company;
  const now = new Date().toISOString();
  const user: User = {
    id: nextId("u-rec"),
    name: input.fullName.trim(),
    email,
    role: "recruiter",
    status: "pending",
    companyId: company.id,
    designation: input.designation,
    phone: input.mobile,
    linkedIn: typed.linkedInUrl,
    emailVerifiedAt: null,
    createdAt: now,
  };
  const members = db.users.filter((m) => m.companyId === company.id && !m.deletedAt && m.status !== "rejected");
  const request: AccessRequest = {
    id: nextId("req"),
    kind: "recruiter-join",
    status: "unverified",
    userId: user.id,
    companyId: company.id,
    matchedBy: match.by,
    submitted: {
      ...typed,
      industryId: input.company.industryId,
      industryOther: input.company.industryOther ?? null,
      size: input.company.size,
      hqCity: input.company.hqCity,
      about: input.company.about,
    },
    changes: null,
    flags: recruiterRequestFlags(
      {
        applicant: { name: user.name, email, phone: user.phone, linkedIn: user.linkedIn },
        typed,
        company,
        by: match.by,
        members,
      },
      db.lookups
    ),
    verifiedAt: null,
    reviewerId: null,
    reviewedAt: null,
    rejectionReason: null,
    expiresAt: isoIn(ms.hours(db.settings.unverifiedTtlHours)),
    createdAt: now,
  };
  db.users.unshift(user);
  db.accessRequests.unshift(request);
  db.passwords[user.id] = input.password;

  audit(user, {
    companyId: company.id,
    action: "recruiter.requested",
    targetType: "request",
    targetId: request.id,
    summary: `Asked to join ${company.name} as a recruiter (${email}).`,
  });
  issueCode(user, "verify-email");
  return signupResult(user);
}

// ---------------------------------------------------- email verification ---

/** Accounts that may still prove their email. */
function needsVerification(email: string): User | undefined {
  const norm = email.trim().toLowerCase();
  return db.users.find(
    (u) =>
      !u.deletedAt &&
      u.email.toLowerCase() === norm &&
      u.role !== "superadmin" &&
      u.status !== "invited" &&
      !u.emailVerifiedAt &&
      (u.status === "active" || (u.status === "pending" && latestSignupRequest(u.id)?.status === "unverified"))
  );
}

/** POST /api/auth/verify-email/send — (re)send a code. Always answers the
 *  same way whether or not the email exists (no account probing); only the
 *  resend cooldown is reported. */
export async function sendVerificationCode(email: string): Promise<{ resendIn: number }> {
  await latency(300, 600);
  sweepExpired();
  const user = needsVerification(email);
  if (user) issueCode(user, "verify-email");
  return { resendIn: db.settings.otpResendSeconds };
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
    };

/**
 * POST /api/auth/verify-email — check the code. A candidate (or an existing
 * user who had to re-verify) is signed in. A company or recruiter signup
 * becomes a PENDING request and its reviewers are told (in-app + email).
 */
export async function verifyEmail(email: string, code: string): Promise<VerifyOutcome> {
  await latency(420, 760);
  sweepExpired();
  const user = needsVerification(email);
  if (!user) {
    throw new ApiError(
      "There's nothing to verify for this email.",
      404,
      "It may already be verified or the signup expired — try logging in, or sign up again."
    );
  }
  consumeCode(user, "verify-email", code);
  const now = new Date().toISOString();
  user.emailVerifiedAt = now;
  audit(user, {
    companyId: user.companyId ?? null,
    action: "user.email-verified",
    targetType: "user",
    targetId: user.id,
    summary: `Verified ${user.email}.`,
  });

  const req = latestSignupRequest(user.id);
  if (user.status !== "pending" || !req || req.status !== "unverified") {
    return { outcome: "signed-in", user: publicUser(user) };
  }

  req.status = "pending";
  req.verifiedAt = now;
  req.expiresAt = isoIn(ms.hours(db.settings.pendingTtlDays * 24));
  const company = findCompany(req.companyId)!;
  const expires = formatDateTime(req.expiresAt);

  if (req.kind === "company-registration") {
    for (const s of superAdmins()) {
      notify(s.id, "access-requested", `${user.name} registered ${company.name} (${company.website}) and is waiting for review.`, {
        href: "/super/requests",
      });
      sendEmail(s.email, "access-requested", `New company to review: ${company.name}`, `${user.name} (${user.email}) registered ${company.name} — ${company.website}. Review it in HireLens before ${expires}.`);
    }
    sendEmail(user.email, "request-received", `We received ${company.name}'s registration`, `Hi ${first(user.name)},\n\nThanks — your email is verified. A HireLens admin will review ${company.name} and you'll get an email with the decision (usually within a day; the request stays open until ${expires}).`);
    return { outcome: "awaiting-approval", reviewer: "hirelens", companyName: company.name };
  }

  const companyPending = company.status === "pending";
  // A pending company's admin can't log in yet: they're told when HireLens
  // approves the company (superadmin.ts approveCompanyRequest).
  for (const a of companyAdmins(company.id)) {
    notify(a.id, "access-requested", `${user.name} (${user.email}) asked to join ${company.name} as a recruiter.`, {
      href: "/admin/recruiters?tab=requests",
    });
    sendEmail(a.email, "access-requested", `${user.name} wants to join ${company.name} on HireLens`, `${user.name} (${user.email}) asked to join ${company.name} as a recruiter. Approve or reject the request in HireLens → Recruiters → Access requests before ${expires}.`);
  }
  sendEmail(
    user.email,
    "request-received",
    `Your request to join ${company.name} was sent`,
    `Hi ${first(user.name)},\n\nYour email is verified. ${
      companyPending
        ? `${company.name} is still being reviewed by HireLens; its admin will see your request as soon as the company is approved.`
        : `${company.name}'s admin will review your request.`
    } You'll get an email with the decision (the request stays open until ${expires}).`
  );
  return { outcome: "awaiting-approval", reviewer: "company-admin", companyName: company.name, companyPending };
}

// ------------------------------------------------ invited first-login setup ---

/** POST /api/auth/setup/resend */
export async function resendSetupCode(ticket: string): Promise<{ resendIn: number }> {
  return http.post<{ resendIn: number }>("/auth/setup/resend", { ticket }, { auth: false });
}

/** POST /api/auth/setup — an invited recruiter's first login: the emailed
 *  code proves the address, the new password replaces the temporary one. */
export async function completeAccountSetup(input: { ticket: string; code: string; password: string }): Promise<User> {
  return startSession(await http.post<SessionBody>("/auth/setup", input, { auth: false }));
}

// --------------------------------------------------- hidden super-admin ---

/**
 * POST /api/auth/superadmin — the hidden gate on the login page. The server
 * compares the passphrase with a bcrypt hash from its own environment. Every
 * failure looks the same, and after `superadminMaxAttempts` failures the gate
 * stays shut for `superadminLockMinutes` — even for the right passphrase.
 */
export async function unlockSuperAdmin(passphrase: string): Promise<User> {
  return startSession(await http.post<SessionBody>("/auth/superadmin", { passphrase }, { auth: false }));
}

// --------------------------------------------------------- signup lookups ---

export interface SignupOptions {
  industries: Industry[];
  companySizes: readonly CompanySize[];
  adminDesignations: readonly string[];
  recruiterDesignations: readonly string[];
}

/** GET /api/lookups/signup — the dropdown lists (industries from the DB). */
export async function getSignupOptions(): Promise<SignupOptions> {
  await latency(120, 260);
  return clone({
    industries: db.industries.filter((i) => i.active).sort((a, b) => a.order - b.order),
    companySizes: COMPANY_SIZES,
    adminDesignations: ADMIN_DESIGNATIONS,
    recruiterDesignations: RECRUITER_DESIGNATIONS,
  });
}

// ------------------------------------------------------------- dev inbox ---

/** DEV ONLY (mock mode): every email the backend would have sent. */
export async function getOutbox() {
  await latency(60, 120);
  return clone(db.outbox);
}
