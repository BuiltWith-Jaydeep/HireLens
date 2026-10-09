// The three public signups (signup-and-approval-flow.md §3, §4, §6) — ported
// from the mock's registerCandidate / registerCompany / requestRecruiterAccess:
// same order of checks, same messages.
//
//   candidate  → account (unverified) + profile + resume → email code
//   company    → pending admin + pending company + an unverified request → email code
//   recruiter  → matched to an ACTIVE or PENDING company (website → name →
//                LinkedIn; no match = refused, nothing saved) → email code
//
// The role is set here, never by the client. Nothing is created for an inbox
// that has had its share of codes, or for an address that signs up too often.
import { matchCompany, companyRequestFlags, recruiterRequestFlags } from "@shared/company/matching.js";
import { companyNameKey, linkedInKey, normalizeLink, normalizeWebsite, parseWebUrl, websiteKey } from "@shared/company/normalize.js";
import {
  ADMIN_DESIGNATIONS,
  OTHER_INDUSTRY_ID,
  RECRUITER_DESIGNATIONS,
  type MatchingLookups,
} from "@shared/types/index.js";
import { passwordProblem } from "@shared/validation/auth.js";
import type { CandidateSignupBody, CompanyDetailsBody, CompanySignupBody, RecruiterSignupBody } from "@shared/validation/signup.js";
import type { Prisma, User } from "../generated/prisma/client.js";
import type { Db } from "../lib/accounts.js";
import { audit } from "../lib/audit.js";
import { assertCanEmailCode, resendSeconds, tryIssueCode } from "../lib/codes.js";
import { prisma } from "../lib/db.js";
import { enums } from "../lib/enums.js";
import { HttpError } from "../lib/errors.js";
import { newId } from "../lib/ids.js";
import { hashPassword } from "../lib/password.js";
import { limitKey, SIGNUP_IP_RULE, spend } from "../lib/rateLimit.js";
import { getSettings } from "../lib/settings.js";
import { storage } from "../lib/storage.js";
import { formatDateTime, latestSignupRequest } from "./login.js";
import { sweepExpired } from "./sweep.js";
import { confirmedUpload, randomKeyPart } from "./uploads.js";

export interface SignupResult {
  email: string;
  /** Seconds before another code may be requested. */
  resendIn: number;
}

const bad = (message: string, action: string) => new HttpError(400, message, action);

function assertPassword(password: string): void {
  const problem = passwordProblem(password);
  if (problem) throw bad(`That password is too weak. ${problem}`, "Choose a stronger password.");
}

/** What every signup does before it looks at anything else. */
async function openSignup(email: string, ip: string): Promise<void> {
  await spend(
    [[limitKey.signupIp(ip), SIGNUP_IP_RULE]],
    () => new HttpError(429, "Too many signups from this network.", "Wait an hour, then try again.")
  );
  await sweepExpired();
  await assertCanEmailCode(email);
}

/** The word lists matching needs — rows of the lookup tables, never constants. */
export async function loadLookups(): Promise<MatchingLookups> {
  const [sharedHosts, secondLevelSuffixes, nameStopwords, freeEmailDomains] = await Promise.all([
    prisma.sharedHost.findMany({ select: { value: true } }),
    prisma.secondLevelSuffix.findMany({ select: { value: true } }),
    prisma.companyNameStopword.findMany({ select: { value: true } }),
    prisma.freeEmailDomain.findMany({ select: { value: true } }),
  ]);
  const values = (rows: { value: string }[]) => rows.map((r) => r.value);
  return {
    sharedHosts: values(sharedHosts),
    secondLevelSuffixes: values(secondLevelSuffixes),
    nameStopwords: values(nameStopwords),
    freeEmailDomains: values(freeEmailDomains),
  };
}

const cooldownEnd = (from: Date, hours: number) => from.getTime() + hours * 3_600_000;

/**
 * A signup whose owner never proved the address: close it, so the email is
 * free again. False when `existing` is anything else (nothing is changed).
 */
export async function closeUnverifiedSignup(
  tx: Db,
  existing: Pick<User, "id" | "role" | "status" | "emailVerifiedAt">,
  req: Awaited<ReturnType<typeof latestSignupRequest>>
): Promise<boolean> {
  const unverified =
    (existing.status === "pending" && req?.status === "unverified") ||
    (existing.role === "candidate" && !existing.emailVerifiedAt);
  if (!unverified) return false;
  if (req && req.status === "unverified") {
    await tx.accessRequest.update({ where: { id: req.id }, data: { status: "expired" } });
    if (req.kind === "company_registration") {
      await tx.company.updateMany({ where: { id: req.companyId, status: "pending" }, data: { status: "rejected" } });
    }
  }
  await tx.user.update({ where: { id: existing.id }, data: { deletedAt: new Date() } });
  return true;
}

/**
 * One email = one account, across every role. A rejected signup frees its
 * email after the cooldown; an UNVERIFIED signup can simply be started again
 * (its owner never proved the address, so nothing is lost).
 */
async function claimEmail(tx: Db, email: string, rejectCooldownHours: number): Promise<void> {
  const existing = await tx.user.findFirst({ where: { email, deletedAt: null } });
  if (!existing) return;
  const now = new Date();
  const req = await latestSignupRequest(existing.id);

  if (existing.status === "rejected") {
    const until = cooldownEnd(req?.reviewedAt ?? existing.createdAt, rejectCooldownHours);
    if (Date.now() < until) {
      throw new HttpError(
        429,
        "A request from this email was not approved recently.",
        `You can apply again after ${formatDateTime(new Date(until))}.`,
        "cooldown"
      );
    }
    await tx.user.update({ where: { id: existing.id }, data: { deletedAt: now } });
    return;
  }
  if (await closeUnverifiedSignup(tx, existing, req)) return;
  throw new HttpError(
    409,
    existing.role === "candidate"
      ? "This email already has a candidate account on HireLens."
      : existing.status === "pending"
        ? "This email already has a request waiting for approval."
        : "An account with this email already exists.",
    existing.status === "pending"
      ? "You'll get an email when it's decided. Use a different email for a different account."
      : "Log in instead, or sign up with a different email — one email can hold only one account."
  );
}

/** Two signups with one email at the same moment: the database lets one through. */
function emailTaken(err: unknown): never {
  if ((err as { code?: string }).code === "P2002") {
    throw new HttpError(
      409,
      "An account with this email already exists.",
      "Log in instead, or sign up with a different email — one email can hold only one account."
    );
  }
  throw err;
}

async function finish(user: Pick<User, "id" | "email" | "name" | "role">): Promise<SignupResult> {
  await tryIssueCode(user, "verify-email");
  return { email: user.email, resendIn: await resendSeconds() };
}

// ------------------------------------------------------ candidate signup ---

/** POST /api/auth/signup */
export async function registerCandidate(input: CandidateSignupBody, ip: string): Promise<SignupResult> {
  await openSignup(input.email, ip);
  assertPassword(input.password);
  const { rejectCooldownHours } = await getSettings();

  // A guest's upload from the signup page: checked, unclaimed, nobody's yet.
  const upload = input.resumeKey ? await confirmedUpload(input.resumeKey, "resume", null) : null;
  const userId = newId("user");
  const finalKey = upload ? `resumes/${userId}/${randomKeyPart(24)}.pdf` : null;
  if (upload && finalKey) await storage().copy(upload.key, finalKey);

  const passwordHash = await hashPassword(input.password);
  let user: User;
  try {
    user = await prisma.$transaction(async (tx) => {
      await claimEmail(tx, input.email, rejectCooldownHours);
      const created = await tx.user.create({
        data: {
          id: userId,
          name: [input.firstName, input.surname].join(" "),
          email: input.email,
          passwordHash,
          role: "candidate",
          status: "active",
          phone: input.mobile,
        },
      });
      let resumeId: string | null = null;
      if (upload && finalKey) {
        // Not scored here: the AI reads it once the email is verified (B13), so
        // a signup nobody finishes never costs a call.
        resumeId = newId("resume");
        await tx.resume.create({
          data: {
            id: resumeId,
            candidateId: userId,
            key: finalKey,
            fileName: upload.fileName,
            sizeBytes: upload.sizeBytes,
            sha256: upload.sha256,
            warning: upload.warning,
            addressesAi: upload.addressesAi,
          },
        });
        await tx.upload.update({ where: { key: upload.key }, data: { claimedAt: new Date(), ownerId: userId } });
      }
      await tx.candidateProfile.create({
        data: {
          userId,
          headline: input.jobTitle ?? "",
          location: input.location,
          skills: input.skills,
          linkedIn: input.linkedIn || null,
          portfolio: input.portfolio || null,
          resumeId,
        },
      });
      return created;
    });
  } catch (err) {
    // Nothing was saved: don't leave the copy behind.
    if (finalKey) await storage().delete(finalKey).catch(() => undefined);
    emailTaken(err);
  }
  if (upload) await storage().delete(upload.key).catch(() => undefined);
  return finish(user);
}

// ------------------------------------------ company details (validation) ---

async function assertCompanyDetails(c: CompanyDetailsBody, { strictAbout }: { strictAbout: boolean }): Promise<void> {
  if (c.name.length < 2) throw bad("Enter the company's name.", "Fix it and try again.");
  if (!parseWebUrl(c.website)) {
    throw bad("The company website doesn't look like a web address.", "Use the full address, e.g. https://yourcompany.com.");
  }
  if (!linkedInKey(c.linkedInUrl)) {
    throw bad(
      "The LinkedIn link isn't a LinkedIn company page or profile.",
      "Paste a link like https://www.linkedin.com/company/your-company."
    );
  }
  if (c.industryId === OTHER_INDUSTRY_ID) {
    if (!(c.industryOther ?? "").trim()) throw bad("Type the company's industry.", "Fill in the Other industry field.");
  } else if (!(await prisma.industry.findFirst({ where: { id: c.industryId, active: true }, select: { id: true } }))) {
    throw bad("Pick the company's industry.", "Choose one from the list, or Other.");
  }
  if (strictAbout && (c.about.length < 50 || c.about.length > 1000)) {
    throw bad("Describe the company in 50 to 1,000 characters.", "Adjust the About field.");
  }
  if (c.foundedYear != null && (c.foundedYear < 1800 || c.foundedYear > new Date().getFullYear())) {
    throw bad("The founding year doesn't look right.", "Enter a year like 2019, or leave it empty.");
  }
}

const matchable = { id: true, name: true, website: true, domainKey: true, nameKey: true, linkedInKey: true } as const;

// -------------------------------------------------------- company signup ---

/**
 * POST /api/auth/company-signup — the company's CEO / owner registers the
 * company and becomes its one admin. The company is PENDING until a HireLens
 * super-admin approves it (after the email code is entered).
 */
export async function registerCompany(input: CompanySignupBody, ip: string): Promise<SignupResult> {
  await openSignup(input.email, ip);
  const details = input.company;
  await assertCompanyDetails(details, { strictAbout: true });
  if (!(ADMIN_DESIGNATIONS as readonly string[]).includes(input.designation)) {
    throw bad("Pick your designation.", "Choose one from the list.");
  }
  const [lookups, settings] = await Promise.all([loadLookups(), getSettings()]);
  const site = websiteKey(details.website, lookups)!;

  // One admin per website: a pending, active or disabled company holds it; a
  // rejected one frees it after the cooldown.
  const holder = await prisma.company.findFirst({ where: { domainKey: site.key, status: { not: "rejected" } } });
  if (holder) {
    throw new HttpError(
      409,
      holder.status === "pending"
        ? `${holder.name} (${holder.website}) is already registered and waiting for review.`
        : `${holder.name} (${holder.website}) is already on HireLens — each company has exactly one admin.`,
      "If you work there, ask its admin to add you, or sign up as a recruiter instead."
    );
  }
  const rejected = await prisma.company.findFirst({
    where: { domainKey: site.key, status: "rejected" },
    orderBy: { updatedAt: "desc" },
  });
  if (rejected) {
    const req = await prisma.accessRequest.findFirst({
      where: { companyId: rejected.id, kind: "company_registration" },
      orderBy: { createdAt: "desc" },
    });
    const until = cooldownEnd(req?.reviewedAt ?? rejected.updatedAt, settings.rejectCooldownHours);
    // Only a real rejection starts the wait — a signup nobody verified does not.
    if (req?.status === "rejected" && Date.now() < until) {
      throw new HttpError(
        429,
        "This website's registration was not approved recently.",
        `It can be registered again after ${formatDateTime(new Date(until))}.`,
        "cooldown"
      );
    }
  }
  assertPassword(input.password);

  const logo = details.logoKey ? await confirmedUpload(details.logoKey, "logo", null) : null;
  const userId = newId("user");
  const companyId = newId("company");
  const logoKey = logo ? `logos/${companyId}/${randomKeyPart(24)}.webp` : null;
  if (logo && logoKey) await storage().copy(logo.key, logoKey);

  const name = details.name;
  const website = normalizeWebsite(details.website);
  const linkedInUrl = normalizeLink(details.linkedInUrl) ?? details.linkedInUrl;
  const others = await prisma.company.findMany({ where: { status: { in: ["active", "pending"] } }, select: matchable });
  const flags = companyRequestFlags({ applicant: { email: input.email }, typed: { name, website, linkedInUrl }, others }, lookups);
  const passwordHash = await hashPassword(input.password);
  const other = details.industryId === OTHER_INDUSTRY_ID;

  let user: User;
  try {
    user = await prisma.$transaction(async (tx) => {
      await claimEmail(tx, input.email, settings.rejectCooldownHours);
      // user → company → link: the two rows point at each other.
      const created = await tx.user.create({
        data: {
          id: userId,
          name: input.fullName,
          email: input.email,
          passwordHash,
          role: "admin",
          status: "pending",
          designation: input.designation,
          phone: input.mobile,
          linkedIn: linkedInUrl,
        },
      });
      await tx.company.create({
        data: {
          id: companyId,
          name,
          nameKey: companyNameKey(name, lookups.nameStopwords),
          website,
          domainKey: site.key,
          sharedHost: site.sharedHost,
          linkedInUrl,
          linkedInKey: linkedInKey(linkedInUrl)?.key ?? null,
          industryId: other ? null : details.industryId,
          industryOther: other ? (details.industryOther ?? "").trim() : null,
          size: enums.companySize.toDb(details.size),
          hqCity: details.hqCity,
          foundedYear: details.foundedYear ?? null,
          about: details.about,
          logoKey,
          status: "pending",
          adminUserId: userId,
        },
      });
      await tx.user.update({ where: { id: userId }, data: { companyId } });
      await tx.accessRequest.create({
        data: {
          id: newId("accessRequest"),
          kind: "company_registration",
          status: "unverified",
          userId,
          companyId,
          submitted: { name, website, linkedInUrl },
          flags: flags as unknown as Prisma.InputJsonValue,
          expiresAt: new Date(Date.now() + settings.unverifiedTtlHours * 3_600_000),
        },
      });
      if (logo) await tx.upload.update({ where: { key: logo.key }, data: { claimedAt: new Date(), ownerId: userId } });
      await audit(tx, created, {
        companyId,
        action: "company.registered",
        targetType: "company",
        targetId: companyId,
        summary: `Registered ${name} (${website}).`,
      });
      return created;
    });
  } catch (err) {
    if (logoKey) await storage().delete(logoKey).catch(() => undefined);
    // Two registrations of one website at once: the database lets one through.
    if ((err as { code?: string; meta?: { target?: unknown } }).code === "P2002") {
      const target = JSON.stringify((err as { meta?: unknown }).meta ?? "");
      if (target.includes("domainKey")) {
        throw new HttpError(
          409,
          "This website is already registered and waiting for review.",
          "If you work there, ask its admin to add you, or sign up as a recruiter instead."
        );
      }
    }
    emailTaken(err);
  }
  if (logo) await storage().delete(logo.key).catch(() => undefined);
  return finish(user);
}

// ------------------------------------------------------ recruiter signup ---

/**
 * POST /api/auth/recruiter-requests — a recruiter asks to join a company that
 * is ACTIVE, or still PENDING HireLens review (the request then waits until
 * the company is approved). No match: refused — only a company's admin can
 * bring a company onto HireLens. What they typed about the company is used
 * only to FIND it, and is shown to the admin; it never changes the company.
 */
export async function requestRecruiterAccess(input: RecruiterSignupBody, ip: string): Promise<SignupResult> {
  await openSignup(input.email, ip);
  const details = input.company;
  await assertCompanyDetails(details, { strictAbout: false });
  if (!(RECRUITER_DESIGNATIONS as readonly string[]).includes(input.designation)) {
    throw bad("Pick your designation.", "Choose one from the list.");
  }
  assertPassword(input.password);
  const [lookups, settings] = await Promise.all([loadLookups(), getSettings()]);

  const typed = {
    name: details.name,
    website: details.website,
    linkedInUrl: normalizeLink(details.linkedInUrl) ?? details.linkedInUrl,
  };
  const joinable = await prisma.company.findMany({ where: { status: { in: ["active", "pending"] } }, select: matchable });
  const match = matchCompany(typed, joinable, lookups);
  if (match.status === "none") {
    throw new HttpError(
      404,
      `We couldn't find "${typed.name}" on HireLens.`,
      "Your company's admin (its CEO or owner) has to register the company first. Ask them to sign up as a company, then send your request again.",
      "company-not-found"
    );
  }
  if (match.status === "ambiguous") {
    throw new HttpError(
      409,
      `More than one company on HireLens is called "${typed.name}".`,
      "Check the website address — it must be your company's own website.",
      "company-ambiguous"
    );
  }
  const company = match.company;
  const members = await prisma.user.findMany({
    where: { companyId: company.id, deletedAt: null, status: { not: "rejected" } },
    select: { id: true, name: true, email: true, phone: true, linkedIn: true },
  });
  const flags = recruiterRequestFlags(
    {
      applicant: { name: input.fullName, email: input.email, phone: input.mobile, linkedIn: typed.linkedInUrl },
      typed,
      company,
      by: match.by,
      members: members.map((m) => ({
        id: m.id,
        name: m.name,
        email: m.email,
        ...(m.phone ? { phone: m.phone } : {}),
        ...(m.linkedIn ? { linkedIn: m.linkedIn } : {}),
      })),
    },
    lookups
  );
  const passwordHash = await hashPassword(input.password);
  const userId = newId("user");
  const requestId = newId("accessRequest");

  let user: User;
  try {
    user = await prisma.$transaction(async (tx) => {
      await claimEmail(tx, input.email, settings.rejectCooldownHours);
      const created = await tx.user.create({
        data: {
          id: userId,
          name: input.fullName,
          email: input.email,
          passwordHash,
          role: "recruiter",
          status: "pending",
          companyId: company.id,
          designation: input.designation,
          phone: input.mobile,
          linkedIn: typed.linkedInUrl,
        },
      });
      await tx.accessRequest.create({
        data: {
          id: requestId,
          kind: "recruiter_join",
          status: "unverified",
          userId,
          companyId: company.id,
          matchedBy: enums.matchedBy.toDb(match.by),
          submitted: {
            ...typed,
            industryId: details.industryId,
            industryOther: details.industryOther ?? null,
            size: details.size,
            hqCity: details.hqCity,
            about: details.about,
          },
          flags: flags as unknown as Prisma.InputJsonValue,
          expiresAt: new Date(Date.now() + settings.unverifiedTtlHours * 3_600_000),
        },
      });
      await audit(tx, created, {
        companyId: company.id,
        action: "recruiter.requested",
        targetType: "request",
        targetId: requestId,
        summary: `Asked to join ${company.name} as a recruiter (${input.email}).`,
      });
      return created;
    });
  } catch (err) {
    emailTaken(err);
  }
  return finish(user);
}
