// The fake server's signups and email verification: the in-app mock bodies of
// the adapters that moved to HTTP in phases.md B7. The MSW handlers call
// these; the real rules live in server/src/services/{signup,verifyEmail,sweep}.ts
// and are tested there with Supertest. They run on the same in-memory tables
// as the rest of the fake server, so a test can sign a company up here and
// have the super-admin approve it.

import type { AccessRequest, Company, User } from "@shared/types";
import { ADMIN_DESIGNATIONS, COMPANY_SIZES, OTHER_INDUSTRY_ID, RECRUITER_DESIGNATIONS } from "@shared/types";
import { companyRequestFlags, matchCompany, recruiterRequestFlags } from "@shared/company/matching";
import { companyNameKey, linkedInKey, normalizeWebsite, parseCompanyWebsite, websiteKey } from "@shared/company/normalize";
import { scoreResumeGeneral } from "@shared/demo/scoring";
import { passwordProblem } from "@shared/validation/auth";
import type {
  CandidateSignupInput,
  CompanyDetailsInput,
  CompanySignupInput,
  RecruiterSignupInput,
  RecruiterSignupResult,
  SignupOptions,
  SignupResult,
  VerifyOutcome,
} from "../../lib/api/auth";
import { ApiError } from "../../lib/api/client";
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
  resendWait,
  sendEmail,
  superAdmins,
  sweepExpired,
} from "./internal";
import { clone, db, nextId } from "./store";
import { formatDateTime } from "../../lib/utils/format";
import { fakeClaimGuestUpload } from "./uploads";

const first = (name: string) => name.split(" ")[0];

// --------------------------------------------------- BUG-007: status ticket ---
// The real server stores only the ticket's hash on AccessRequest and clears it
// on the first read of a decided answer. This in-memory map is the fake
// server's stand-in for that column: ticket → request id, removed the same way.
const statusTickets = new Map<string, string>();

function issueStatusTicket(requestId: string): string {
  const ticket = nextId("ticket");
  statusTickets.set(ticket, requestId);
  return ticket;
}

export type RequestStatus =
  | { status: "pending" }
  | { status: "approved"; companyName: string }
  | { status: "rejected"; companyName: string };

/** POST /api/auth/request-status — mirrors services/verifyEmail.ts requestStatus. */
export async function fakeRequestStatus(ticket: string): Promise<RequestStatus> {
  sweepExpired();
  const requestId = statusTickets.get(ticket);
  if (!requestId) return { status: "pending" };
  const req = db.accessRequests.find((r) => r.id === requestId);
  if (!req || (req.status !== "approved" && req.status !== "rejected")) return { status: "pending" };
  // One-time read: gone whether or not this call is the one that "wins" a race.
  statusTickets.delete(ticket);
  const company = findCompany(req.companyId);
  return { status: req.status, companyName: company?.name ?? "" };
}

function assertPassword(password: string) {
  const problem = passwordProblem(password);
  if (problem) throw new ApiError(`That password is too weak. ${problem}`, 400, "Choose a stronger password.");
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


function signupResult(user: User): SignupResult {
  return { email: user.email, resendIn: db.settings.otpResendSeconds };
}

// ------------------------------------------------------ candidate signup ---


/** POST /api/auth/signup — candidates only; the role is set here, never by
 *  the client. Creates the account (unverified), the profile and (if given)
 *  the resume with its general AI score, then emails a code. */
export async function fakeRegisterCandidate(input: CandidateSignupInput): Promise<SignupResult> {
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
  if (input.resumeKey) {
    const file = fakeClaimGuestUpload(input.resumeKey, "resume");
    resume = {
      key: `resumes/${user.id}-${Date.now()}.pdf`,
      fileName: file.fileName,
      sizeBytes: file.sizeBytes,
      uploadedAt: now,
      generalScore: null as number | null,
      generalFeedback: null as string[] | null,
      scoredAt: null as string | null,
    };
    try {
      const scored = scoreResumeGeneral(file);
      resume.generalScore = scored.score;
      resume.generalFeedback = scored.feedback;
      resume.scoredAt = now;
    } catch {
      // Unreadable PDF: kept unscored; the profile page offers a retry.
    }
  }
  let photoKey: string | null = null;
  if (input.photoKey) {
    fakeClaimGuestUpload(input.photoKey, "photo");
    photoKey = `photos/${user.id}/photo.webp`;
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
    // The wizard's other details (B19, D4).
    fatherName: input.fatherName?.trim() || null,
    experienceLevel: input.experienceLevel ?? null,
    preferredLocation: input.preferredLocation?.trim() || null,
    expectedSalary: input.expectedSalary ?? null,
    workPreference: input.workPreference ?? null,
    photoKey,
  });
  issueCode(user, "verify-email");
  return signupResult(user);
}

// ------------------------------------------ company details (validation) ---


function assertCompanyDetails(c: CompanyDetailsInput, { strictAbout }: { strictAbout: boolean }) {
  const bad = (message: string, action: string) => new ApiError(message, 400, action);
  if (c.name.trim().length < 2) throw bad("Enter the company's name.", "Fix it and try again.");
  if (!parseCompanyWebsite(c.website)) throw bad("The company website doesn't look like a web address.", "Use the full address, e.g. https://yourcompany.com — a bare IP address isn't accepted.");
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


/**
 * POST /api/auth/company-signup — the company's CEO / owner registers the
 * company and becomes its one admin. The company is PENDING until a HireLens
 * super-admin approves it (after the email code is entered).
 */
export async function fakeRegisterCompany(input: CompanySignupInput): Promise<SignupResult> {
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
    // The fake has no bucket to serve a logo from; claiming is all it checks.
    logoUrl: input.company.logoKey ? (fakeClaimGuestUpload(input.company.logoKey, "logo"), null) : null,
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


/**
 * POST /api/auth/recruiter-requests — a recruiter asks to join a company
 * that is ACTIVE, or still PENDING HireLens review (decision B10: a colleague
 * of a brand-new company can sign up at the same time; the request waits
 * until the company is approved). Matching: website → name → LinkedIn. No
 * match: refused — only a company's admin can bring a company onto
 * HireLens. Disabled and rejected companies can't be joined.
 */
export async function fakeRequestRecruiterAccess(input: RecruiterSignupInput): Promise<RecruiterSignupResult> {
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
  return {
    ...signupResult(user),
    matched: { name: company.name, by: match.by, pending: company.status === "pending" },
  };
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
export async function fakeSendVerificationCode(email: string): Promise<{ resendIn: number }> {
  sweepExpired();
  const user = needsVerification(email);
  // Like the server: a code already on its way is not an error (and not a hint).
  if (user && resendWait(user.id, "verify-email") === 0) issueCode(user, "verify-email");
  return { resendIn: db.settings.otpResendSeconds };
}


/**
 * POST /api/auth/verify-email — check the code AND the password (audit GA-001:
 * the code alone never signs anyone in). A candidate (or an existing user who
 * had to re-verify) is signed in. A company or recruiter signup becomes a
 * PENDING request and its reviewers are told (in-app + email). Like the
 * server, every failure gets the same answer.
 */
export async function fakeVerifyEmail(email: string, code: string, password: string): Promise<VerifyOutcome> {
  sweepExpired();
  const user = needsVerification(email);
  const notRight = () =>
    new ApiError(
      "That code or password isn't right, or the code has expired.",
      400,
      "Check the latest email and the password you chose at signup, or ask for a new code."
    );
  if (!user) throw notRight();
  // Password first, so a wrong one never uses the code up.
  const stored = db.passwords[user.id];
  if (stored != null ? password !== stored : String(password).length < 6) throw notRight();
  try {
    consumeCode(user, "verify-email", code);
  } catch {
    throw notRight();
  }
  const now = new Date().toISOString();
  user.emailVerifiedAt = now;
  // The audit log never holds candidate data (the super-admin reads every row).
  if (user.role !== "candidate") {
    audit(user, {
      companyId: user.companyId ?? null,
      action: "user.email-verified",
      targetType: "user",
      targetId: user.id,
      summary: `Verified ${user.email}.`,
    });
  }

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
    return { outcome: "awaiting-approval", reviewer: "hirelens", companyName: company.name, ticket: issueStatusTicket(req.id) };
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
  return { outcome: "awaiting-approval", reviewer: "company-admin", companyName: company.name, companyPending, ticket: issueStatusTicket(req.id) };
}

// --------------------------------------------------------- signup lookups ---


/** GET /api/lookups/signup — the dropdown lists (industries from the DB). */
export async function fakeGetSignupOptions(): Promise<SignupOptions> {
  return clone({
    industries: db.industries.filter((i) => i.active).sort((a, b) => a.order - b.order),
    companySizes: COMPANY_SIZES,
    adminDesignations: ADMIN_DESIGNATIONS,
    recruiterDesignations: RECRUITER_DESIGNATIONS,
    websiteLists: { sharedHosts: [...db.lookups.sharedHosts], secondLevelSuffixes: [...db.lookups.secondLevelSuffixes] },
  });
}
