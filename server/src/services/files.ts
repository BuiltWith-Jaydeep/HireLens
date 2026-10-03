// Who may open which stored file (phases.md B6 item 5).
//
//   resume — the candidate it belongs to · the recruiter who owns a job it was
//            applied to · the admin of that job's company. Nobody else, and
//            never the super-admin (governs companies, never reads candidates).
//   logo   — anyone, while its company is active; the super-admin always
//            (a company it reviews or has disabled is not live).
//
// The answer is a link that works for a minute; the bytes never pass through
// the API.
import { prisma } from "../lib/db.js";
import { HttpError } from "../lib/errors.js";
import { storage } from "../lib/storage.js";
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

/** GET /api/files/logos/… — public for a company that is live. A company that
 *  is waiting for review or disabled shows its logo only to the super-admin. */
export async function logoLink(key: string, actor: Actor | null): Promise<string> {
  const company = await prisma.company.findFirst({ where: { logoKey: key }, select: { status: true } });
  if (!company || (company.status !== "active" && actor?.role !== "superadmin")) throw notFound();
  return storage().presignGet(key, { fileName: "logo.webp", contentType: "image/webp", inline: true });
}
