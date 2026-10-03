// The candidate's own profile and resume (phases.md B6) — the server side of
// getProfile / updateProfile / updateResume / rescoreResume in
// client/src/lib/api/users.ts.
import { UnreadableResumeError, scoreResumeGeneral } from "@shared/scoring.js";
import type { CandidateProfile, ResumeFile } from "@shared/types/index.js";
import type { ProfileInputValues } from "@shared/validation/formSchemas.js";
import type { Resume } from "../generated/prisma/client.js";
import { prisma } from "../lib/db.js";
import { enums } from "../lib/enums.js";
import { HttpError } from "../lib/errors.js";
import { newId } from "../lib/ids.js";
import { storage } from "../lib/storage.js";
import type { Actor } from "../middleware/requireAuth.js";
import { confirmedUpload, randomKeyPart } from "./uploads.js";

export function toResumeFile(r: Resume): ResumeFile {
  return {
    key: r.key,
    fileName: r.fileName,
    sizeBytes: r.sizeBytes,
    uploadedAt: r.uploadedAt.toISOString(),
    generalScore: r.generalScore,
    generalFeedback: r.generalScore === null ? null : r.generalFeedback,
    scoredAt: r.scoredAt ? r.scoredAt.toISOString() : null,
    warning: r.warning ? enums.resumeWarning.fromDb(r.warning) : null,
  };
}

/** GET /api/me/profile — a candidate who never saved one gets the empty shape. */
export async function getProfile(actor: Actor): Promise<CandidateProfile> {
  const row = await prisma.candidateProfile.findUnique({ where: { userId: actor.id }, include: { resume: true } });
  const profile: CandidateProfile = {
    userId: actor.id,
    headline: row?.headline ?? "",
    location: row?.location ?? "",
    phone: actor.user.phone ?? "",
    skills: row?.skills ?? [],
    resume: row?.resume ? toResumeFile(row.resume) : null,
  };
  if (row?.linkedIn) profile.linkedIn = row.linkedIn;
  if (row?.portfolio) profile.portfolio = row.portfolio;
  return profile;
}

/** PATCH /api/me/profile. The phone lives on the user (one copy). */
export async function updateProfile(actor: Actor, input: ProfileInputValues): Promise<CandidateProfile> {
  const data = {
    headline: input.headline ?? "",
    location: input.location ?? "",
    skills: input.skills,
    linkedIn: input.linkedIn || null,
    portfolio: input.portfolio || null,
  };
  const phone = (input.phone ?? "").replace(/\D/g, "").slice(-10) || null;
  await prisma.$transaction([
    prisma.candidateProfile.upsert({ where: { userId: actor.id }, create: { userId: actor.id, ...data }, update: data }),
    prisma.user.update({ where: { id: actor.id }, data: { phone } }),
  ]);
  return getProfile({ ...actor, user: { ...actor.user, phone } });
}

/**
 * INTERIM scoring until Gemini (B13): the deterministic heuristic of
 * shared/scoring.ts — same numbers as the mock. A scan can't be scored.
 */
export function scoreOf(resume: Pick<Resume, "fileName" | "sizeBytes" | "warning">) {
  if (resume.warning === "scanned") return null;
  try {
    return scoreResumeGeneral({ fileName: resume.fileName, sizeBytes: resume.sizeBytes }, true);
  } catch (err) {
    if (err instanceof UnreadableResumeError) return null;
    throw err;
  }
}

/** A resume no profile and no application points at any more: row and file both go. */
async function dropIfUnused(resumeId: string): Promise<void> {
  const resume = await prisma.resume.findUnique({
    where: { id: resumeId },
    include: { profile: { select: { userId: true } }, _count: { select: { applications: true } } },
  });
  if (!resume || resume.profile || resume._count.applications > 0) return;
  await prisma.resume.delete({ where: { id: resume.id } });
  await storage().delete(resume.key);
}

/**
 * PUT /api/me/resume { key } — the checked upload becomes the resume on file.
 * The old one is kept until the new one is stored, then deleted — unless an
 * application was sent with it (that application keeps its resume).
 */
export async function setResume(actor: Actor, uploadKey: string): Promise<ResumeFile> {
  const upload = await confirmedUpload(uploadKey, "resume", actor.id);
  const before = await prisma.candidateProfile.findUnique({ where: { userId: actor.id }, select: { resumeId: true } });

  // The same file again (same bytes): point at the copy that already exists.
  const same = await prisma.resume.findFirst({ where: { candidateId: actor.id, sha256: upload.sha256 } });
  const finalKey = same?.key ?? `resumes/${actor.id}/${randomKeyPart(24)}.pdf`;
  if (!same) await storage().copy(upload.key, finalKey);

  let resume: Resume;
  try {
    resume = await prisma.$transaction(async (tx) => {
      const score = scoreOf(upload);
      const saved =
        same ??
        (await tx.resume.create({
          data: {
            id: newId("resume"),
            candidateId: actor.id,
            key: finalKey,
            fileName: upload.fileName,
            sizeBytes: upload.sizeBytes,
            sha256: upload.sha256,
            warning: upload.warning,
            generalScore: score?.score ?? null,
            generalFeedback: score?.feedback ?? [],
            scoredAt: score ? new Date() : null,
          },
        }));
      await tx.candidateProfile.upsert({
        where: { userId: actor.id },
        create: { userId: actor.id, resumeId: saved.id },
        update: { resumeId: saved.id },
      });
      await tx.upload.update({ where: { key: upload.key }, data: { claimedAt: new Date() } });
      return saved;
    });
  } catch (err) {
    // Nothing was saved: don't leave the copy behind.
    if (!same) await storage().delete(finalKey).catch(() => undefined);
    throw err;
  }

  await storage().delete(upload.key);
  if (before?.resumeId && before.resumeId !== resume.id) await dropIfUnused(before.resumeId);
  return toResumeFile(resume);
}

/** POST /api/me/resume/score — re-run the general score on the resume on file. */
export async function rescoreResume(actor: Actor): Promise<ResumeFile> {
  const profile = await prisma.candidateProfile.findUnique({ where: { userId: actor.id }, include: { resume: true } });
  if (!profile?.resume) throw new HttpError(404, "There's no resume on file to analyze.", "Upload a resume first.");
  const score = scoreOf(profile.resume);
  if (!score) {
    throw new HttpError(
      422,
      "We couldn't read any text in this PDF.",
      "Scanned or image-only PDFs aren't supported yet — upload a PDF exported from a text editor."
    );
  }
  const saved = await prisma.resume.update({
    where: { id: profile.resume.id },
    data: { generalScore: score.score, generalFeedback: score.feedback, scoredAt: new Date() },
  });
  return toResumeFile(saved);
}
