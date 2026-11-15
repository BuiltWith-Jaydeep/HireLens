// The company admin's own company profile (signup-and-approval-flow.md §9),
// ported from the mock's companies.ts. Two kinds of fields:
//   • logo, size, industry, city, founded year, about → saved at once;
//   • name, website, LinkedIn — the fields HireLens matches and trusts — become
//     a change request a HireLens super-admin approves. The old values stay
//     live until then.
// The company is always the actor's own: no id ever comes from the request.
import { companyRequestFlags } from "@shared/company/matching.js";
import { linkedInKey, normalizeLink, normalizeWebsite, websiteKey } from "@shared/company/normalize.js";
import { OTHER_INDUSTRY_ID, type CompanyChange, type CompanyView } from "@shared/types/index.js";
import { ABOUT_MAX, ABOUT_MIN, type CompanyChangeBody, type CompanyProfileBody } from "@shared/validation/platform.js";
import type { Prisma } from "../generated/prisma/client.js";
import { audit } from "../lib/audit.js";
import { prisma } from "../lib/db.js";
import { sendEmail } from "../lib/email.js";
import { enums } from "../lib/enums.js";
import { HttpError } from "../lib/errors.js";
import { newId } from "../lib/ids.js";
import { notify } from "../lib/notify.js";
import { getSettings } from "../lib/settings.js";
import { storage } from "../lib/storage.js";
import type { Actor } from "../middleware/requireAuth.js";
import { loadLookups } from "./signup.js";
import { sweepExpired } from "./sweep.js";
import { confirmedUpload, copyUpload, randomKeyPart } from "./uploads.js";
import { changedFields, companyIdOf, loadCompanyView } from "./views.js";

const bad = (message: string, action: string) => new HttpError(400, message, action);
const changeWaiting = () =>
  new HttpError(409, "A change request is already waiting for HireLens review.", "Wait for that decision first.");

/** GET /api/admin/company */
export async function getMyCompany(actor: Actor): Promise<CompanyView> {
  await sweepExpired();
  return loadCompanyView(companyIdOf(actor));
}

/** PATCH /api/admin/company — the fields the admin may change directly. */
export async function updateCompanyProfile(actor: Actor, input: CompanyProfileBody): Promise<CompanyView> {
  const companyId = companyIdOf(actor);
  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) throw new HttpError(404, "We couldn't find your company.", "Sign in again.");

  const other = input.industryId === OTHER_INDUSTRY_ID;
  if (!other && !(await prisma.industry.findUnique({ where: { id: input.industryId }, select: { id: true } }))) {
    throw bad("Pick the company's industry.", "Choose one from the list, or Other.");
  }
  if (other && !(input.industryOther ?? "").trim()) {
    throw bad("Type the company's industry.", "Fill in the Other industry field.");
  }
  if (!input.hqCity) throw bad("Enter the head-office city.", "Fill it in and save again.");
  if (input.about.length < ABOUT_MIN || input.about.length > ABOUT_MAX) {
    throw bad(`Describe the company in ${ABOUT_MIN} to ${ABOUT_MAX} characters.`, "Adjust the About field.");
  }
  if (input.foundedYear != null && (input.foundedYear < 1900 || input.foundedYear > new Date().getFullYear())) {
    throw bad("The founding year doesn't look right.", "Enter a year like 2019, or leave it empty.");
  }

  // A new logo was uploaded (and checked) on the page: claim it, as a signup does.
  const upload = typeof input.logoKey === "string" ? await confirmedUpload(input.logoKey, "logo", actor.id) : null;
  const newKey = upload ? `logos/${companyId}/${randomKeyPart(24)}.webp` : null;
  if (upload && newKey) await copyUpload(upload.key, newKey);
  const logoKey = newKey ?? (input.logoKey === null ? null : company.logoKey);

  try {
    await prisma.$transaction(async (tx) => {
      // Two saves with one upload (a double click): the claim lets one through (audit GB-009).
      if (upload) {
        const claimed = await tx.upload.updateMany({ where: { key: upload.key, claimedAt: null }, data: { claimedAt: new Date() } });
        if (claimed.count !== 1) throw new HttpError(404, "We couldn't find that upload.", "Choose the file again.");
      }
      await tx.company.update({
        where: { id: companyId },
        data: {
          logoKey,
          size: enums.companySize.toDb(input.size),
          industryId: other ? null : input.industryId,
          industryOther: other ? (input.industryOther ?? "").trim() : null,
          hqCity: input.hqCity,
          foundedYear: input.foundedYear ?? null,
          about: input.about,
        },
      });
      await audit(tx, actor.user, {
        companyId,
        action: "company.profile-updated",
        targetType: "company",
        targetId: companyId,
        summary: `Updated ${company.name}'s profile (logo, size, industry, city, founded year or about).`,
      });
    });
  } catch (err) {
    // Nothing was saved: don't leave the copy behind.
    if (newKey) await storage().delete(newKey).catch(() => undefined);
    throw err;
  }
  if (upload) await storage().delete(upload.key).catch(() => undefined);
  // The logo that was replaced or removed is not kept.
  if (company.logoKey && company.logoKey !== logoKey) await storage().delete(company.logoKey).catch(() => undefined);
  return loadCompanyView(companyId);
}

/**
 * POST /api/admin/company/change-requests — ask HireLens to change the name,
 * website and/or LinkedIn. One open request at a time; a website already held
 * by another company is refused up front (and checked again at approval).
 */
export async function requestCompanyChange(actor: Actor, input: CompanyChangeBody): Promise<CompanyView> {
  await sweepExpired();
  const companyId = companyIdOf(actor);
  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) throw new HttpError(404, "We couldn't find your company.", "Sign in again.");

  const open = await prisma.accessRequest.findFirst({
    where: { companyId, kind: "company_change", status: "pending" },
    select: { id: true },
  });
  if (open) throw changeWaiting();

  const [lookups, settings] = await Promise.all([loadLookups(), getSettings()]);
  const changes: CompanyChange = {};
  if (input.name !== undefined && input.name !== company.name) {
    if (input.name.length < 2) throw bad("Enter the company's new name.", "Fix it and try again.");
    changes.name = { from: company.name, to: input.name };
  }
  if (input.website !== undefined && normalizeWebsite(input.website) !== company.website) {
    const site = websiteKey(input.website, lookups);
    if (!site) {
      throw bad("The new website doesn't look like a web address.", "Use the full address, e.g. https://yourcompany.com.");
    }
    const holder = await prisma.company.findFirst({
      where: { id: { not: companyId }, domainKey: site.key, status: { not: "rejected" } },
      select: { name: true },
    });
    if (holder) {
      throw new HttpError(409, `That website belongs to another company on HireLens (${holder.name}).`, "Check the address.");
    }
    changes.website = { from: company.website, to: normalizeWebsite(input.website) };
  }
  if (input.linkedInUrl !== undefined && input.linkedInUrl !== company.linkedInUrl) {
    if (!linkedInKey(input.linkedInUrl)) {
      throw bad(
        "That isn't a LinkedIn company page or profile link.",
        "Paste a link like https://www.linkedin.com/company/your-company."
      );
    }
    changes.linkedInUrl = { from: company.linkedInUrl, to: normalizeLink(input.linkedInUrl) ?? input.linkedInUrl };
  }
  if (Object.keys(changes).length === 0) {
    throw bad("Nothing changed.", "Edit the name, website or LinkedIn first.");
  }

  const typed = {
    name: changes.name?.to ?? company.name,
    website: changes.website?.to ?? company.website,
    linkedInUrl: changes.linkedInUrl?.to ?? company.linkedInUrl,
  };
  const others = await prisma.company.findMany({
    where: { id: { not: companyId }, status: { in: ["active", "pending"] } },
    select: { id: true, name: true, website: true, domainKey: true, nameKey: true, linkedInKey: true },
  });
  const flags = companyRequestFlags({ applicant: { email: actor.user.email }, typed, others }, lookups);
  const what = changedFields(changes);
  const requestId = newId("accessRequest");
  const now = new Date();

  try {
    await prisma.$transaction(async (tx) => {
      await tx.accessRequest.create({
        data: {
          id: requestId,
          kind: "company_change",
          status: "pending",
          userId: actor.id,
          companyId,
          submitted: typed,
          changes: changes as unknown as Prisma.InputJsonValue,
          flags: flags as unknown as Prisma.InputJsonValue,
          verifiedAt: now,
          expiresAt: new Date(now.getTime() + settings.pendingTtlDays * 24 * 3_600_000),
        },
      });
      const reviewers = await tx.user.findMany({ where: { role: "superadmin", status: "active", deletedAt: null } });
      for (const reviewer of reviewers) {
        await notify(tx, reviewer.id, "access-requested", `${company.name} asked to change its ${what}.`, "/super/requests");
        await sendEmail(tx, {
          to: reviewer.email,
          kind: "access-requested",
          audience: "superadmin",
          subject: `Company change to review: ${company.name}`,
          text: `${actor.user.name} asked to change ${company.name}'s ${what}. It needs your review.`,
          facts: [
            { label: "Company", value: company.name },
            { label: "Asked by", value: actor.user.name },
            { label: "Change", value: what },
          ],
          cta: { label: "Open requests", path: "/super/requests" },
        });
      }
      await audit(tx, actor.user, {
        companyId,
        action: "company.change-requested",
        targetType: "request",
        targetId: requestId,
        summary: `Asked HireLens to change the company's ${what}.`,
      });
    });
  } catch (err) {
    // Two requests at the same moment: the database lets one through.
    if ((err as { code?: string }).code === "P2002") throw changeWaiting();
    throw err;
  }
  return loadCompanyView(companyId);
}
