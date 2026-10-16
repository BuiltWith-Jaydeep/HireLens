// Who may open which stored file (phases.md B6 item 5).
//
//   resume — the candidate it belongs to · the recruiter who owns a job it was
//            applied to · the admin of that job's company. Nobody else, and
//            never the super-admin (governs companies, never reads candidates).
//   photo  — a candidate's profile photo (B19, D4): the same people as their
//            resume — the candidate, the owner recruiter of a job they applied
//            to, that company's admin. Never kept by the browser.
//   logo   — anyone, while its company is active; the super-admin always
//            (a company it reviews or has disabled is not live).
//
// The answer is a link that works for a minute; the bytes never pass through
// the API.
import { prisma } from "../lib/db.js";
import { HttpError } from "../lib/errors.js";
import { LOGO_CACHE_SECONDS, storage } from "../lib/storage.js";
import type { Actor } from "../middleware/requireAuth.js";

const notFound = () => new HttpError(404, "This file is no longer available.", "It may have been replaced or removed.");
const forbidden = () => new HttpError(403, "You don't have access to this file.", "Go back to your dashboard.");

async function mayReadResume(actor: Actor, resume: { id: string; candidateId: string }): Promise<boolean> {
  if (actor.role === "candidate") return resume.candidateId === actor.id;
  if (actor.role === "recruiter") {
    const mine = await prisma.application.count({
      where: { resumeId: resume.id, job: { postedByRecruiterId: actor.id } },
    });
    return mine > 0;
  }
  if (actor.role === "admin" && actor.companyId) {
    const ours = await prisma.application.count({ where: { resumeId: resume.id, job: { companyId: actor.companyId } } });
    return ours > 0;
  }
  return false;
}

/** GET /api/files/resumes/… — `download` saves the file; otherwise it opens in the tab. */
export async function resumeLink(actor: Actor, key: string, download: boolean): Promise<string> {
  const resume = await prisma.resume.findUnique({ where: { key } });
  if (!resume) throw notFound();
  if (!(await mayReadResume(actor, resume))) throw forbidden();
  // A row whose file is gone (a demo row never given one) is "not available", not a broken link.
  if (!(await storage().head(key))) throw notFound();
  return storage().presignGet(key, { fileName: resume.fileName, contentType: "application/pdf", inline: !download });
}

export interface LogoLink {
  url: string;
  /** Seconds the browser may keep the answer; 0 = not at all. */
  cacheSeconds: number;
}

/**
 * GET /api/files/logos/… — public for a company that is live. A company that
 * is waiting for review or disabled shows its logo only to the super-admin.
 *
 * A live company's logo may be kept by the browser for an hour (B18): its key
 * is new with every upload, so one address never shows two images. The link
 * lives a little longer than the cache, or a kept redirect would lead to a
 * dead link. A logo only the super-admin may see is never kept.
 */
export async function logoLink(key: string, actor: Actor | null): Promise<LogoLink> {
  const company = await prisma.company.findFirst({ where: { logoKey: key }, select: { status: true } });
  if (!company || (company.status !== "active" && actor?.role !== "superadmin")) throw notFound();
  const file = { fileName: "logo.webp", contentType: "image/webp", inline: true };
  if (company.status !== "active") return { url: await storage().presignGet(key, file), cacheSeconds: 0 };
  const url = await storage().presignGet(key, {
    ...file,
    expiresIn: LOGO_CACHE_SECONDS + 5 * 60,
    cacheControl: `private, max-age=${LOGO_CACHE_SECONDS}, immutable`,
  });
  return { url, cacheSeconds: LOGO_CACHE_SECONDS };
}

/** May `actor` see the photo of candidate `candidateId`? Like a resume (above). */
async function mayReadPhoto(actor: Actor, candidateId: string): Promise<boolean> {
  if (actor.role === "candidate") return actor.id === candidateId;
  if (actor.role === "recruiter") {
    return (await prisma.application.count({ where: { candidateId, job: { postedByRecruiterId: actor.id } } })) > 0;
  }
  if (actor.role === "admin" && actor.companyId) {
    return (await prisma.application.count({ where: { candidateId, job: { companyId: actor.companyId } } })) > 0;
  }
  return false;
}

/** GET /api/files/photos/… — a candidate's profile photo (B19, D4). */
export async function photoLink(actor: Actor, key: string): Promise<string> {
  const profile = await prisma.candidateProfile.findUnique({ where: { photoKey: key }, select: { userId: true } });
  if (!profile) throw notFound();
  if (!(await mayReadPhoto(actor, profile.userId))) throw forbidden();
  return storage().presignGet(key, { fileName: "photo.webp", contentType: "image/webp", inline: true });
}
