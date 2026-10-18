// The candidate's own profile and resume (phases.md B6) — the server side of
// getProfile / updateProfile / updateResume / rescoreResume in
// client/src/lib/api/users.ts.
import type { CandidateProfile, ResumeFile } from "@shared/types/index.js";
import type { ProfileInputValues } from "@shared/validation/formSchemas.js";
import { MAX_RESUME_BYTES } from "@shared/validation/upload.js";
import type { Resume } from "../generated/prisma/client.js";
import { prisma } from "../lib/db.js";
import { enums } from "../lib/enums.js";
import { HttpError } from "../lib/errors.js";
import { newId } from "../lib/ids.js";
import { storage } from "../lib/storage.js";
import type { Actor } from "../middleware/requireAuth.js";
import { detailsData, toDetails } from "./candidateDetails.js";
import { embedResumeLater, forgetResume } from "./embeddings.js";
import { judgeResume, refusedAsNotResume, resumeScoreData, scoreStoredResume, type ResumeVerdict } from "./scoring.js";
import { confirmedUpload, copyUpload, randomKeyPart, removeUpload } from "./uploads.js";
import { indianMobile } from "@shared/validation/fieldRules.js";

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
    // What the AI found in the file (B13d) — the profile page offers it; the
    // candidate adds it or not. Nothing is written to the profile here.
    found: r.generalScore === null ? null : { headline: r.foundHeadline, skills: r.foundSkills },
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
    // The signup's other details (B19, D4).
    ...(row
      ? toDetails(row)
      : { fatherName: null, experienceLevel: null, preferredLocation: null, expectedSalary: null, workPreference: null, photoKey: null }),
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
    ...detailsData(input),
  };
  // The same 10-digit form signup stores; the schema already refused anything that isn't a mobile.
  const phone = indianMobile(input.phone ?? "");
  await prisma.$transaction([
    prisma.candidateProfile.upsert({ where: { userId: actor.id }, create: { userId: actor.id, ...data }, update: data }),
    prisma.user.update({ where: { id: actor.id }, data: { phone } }),
  ]);
  return getProfile({ ...actor, user: { ...actor.user, phone } });
}

/**
 * PUT /api/me/photo { key } — a checked photo upload becomes the profile photo;
 * DELETE /api/me/photo (key null) removes it (B19, D4). The old file goes once
 * the new one is saved.
 */
export async function setPhoto(actor: Actor, key: string | null): Promise<CandidateProfile> {
  const before = await prisma.candidateProfile.findUnique({ where: { userId: actor.id }, select: { photoKey: true } });
  const upload = key ? await confirmedUpload(key, "photo", actor.id) : null;
  const finalKey = upload ? `photos/${actor.id}/${randomKeyPart(24)}.webp` : null;
  if (upload && finalKey) await copyUpload(upload.key, finalKey);
  try {
    await prisma.$transaction(async (tx) => {
      // Two requests for one upload (a double click): the claim lets one through.
      if (upload) {
        const claimed = await tx.upload.updateMany({ where: { key: upload.key, claimedAt: null }, data: { claimedAt: new Date() } });
        if (claimed.count !== 1) throw new HttpError(404, "We couldn't find that upload.", "Choose the file again.");
      }
      await tx.candidateProfile.upsert({
        where: { userId: actor.id },
        create: { userId: actor.id, photoKey: finalKey },
        update: { photoKey: finalKey },
      });
    });
  } catch (err) {
    if (finalKey) await storage().delete(finalKey).catch(() => undefined);
    throw err;
  }
  if (upload) await storage().delete(upload.key).catch(() => undefined);
  if (before?.photoKey && before.photoKey !== finalKey) await storage().delete(before.photoKey).catch(() => undefined);
  return getProfile(actor);
}

/** A resume no profile and no application points at any more: row and file both go. */
async function dropIfUnused(resumeId: string): Promise<void> {
  const resume = await prisma.resume.findUnique({
    where: { id: resumeId },
    include: { profile: { select: { userId: true } }, _count: { select: { applications: true } } },
  });
  if (!resume || resume.profile || resume._count.applications > 0) return;
  await prisma.resume.delete({ where: { id: resume.id } });
  await forgetResume(resume.id);
  // Callers have already saved what the person asked for: a failed delete here
  // must not turn that into a 500.
  await storage().delete(resume.key).catch(() => undefined);
}

const notAResume = () =>
  new HttpError(422, "That file doesn't look like a resume.", "Upload your resume as a PDF and try again.");

/**
 * PUT /api/me/resume { key } — the checked upload becomes the resume on file.
 * A NEW file is read by the AI first (general score + "is it a resume?"); the
 * same file again reuses its stored score. The old one is kept until the new
 * one is stored, then deleted — unless an application was sent with it (that
 * application keeps its resume).
 */
export async function setResume(actor: Actor, uploadKey: string): Promise<ResumeFile> {
  const upload = await confirmedUpload(uploadKey, "resume", actor.id);
  const before = await prisma.candidateProfile.findUnique({ where: { userId: actor.id }, select: { resumeId: true } });

  // The same file again (same bytes): point at the copy that already exists.
  const same = await prisma.resume.findFirst({ where: { candidateId: actor.id, sha256: upload.sha256 } });
  let verdict: ResumeVerdict = { kind: "unscored", why: "busy" };
  if (!same) {
    const bytes = await storage().get(upload.key, MAX_RESUME_BYTES);
    if (bytes) verdict = await judgeResume(actor.id, bytes);
    if (refusedAsNotResume(verdict, upload.warning)) {
      // A refused file is never kept.
      await removeUpload(upload.key);
      throw notAResume();
    }
  }
  const finalKey = same?.key ?? `resumes/${actor.id}/${randomKeyPart(24)}.pdf`;
  if (!same) await copyUpload(upload.key, finalKey);

  let resume: Resume;
  try {
    resume = await prisma.$transaction(async (tx) => {
      // Two requests for one upload (a double click): the claim lets one through.
      const claimed = await tx.upload.updateMany({ where: { key: upload.key, claimedAt: null }, data: { claimedAt: new Date() } });
      if (claimed.count !== 1) throw new HttpError(404, "We couldn't find that upload.", "Choose the file again.");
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
            addressesAi: upload.addressesAi,
            ...resumeScoreData(verdict, upload.warning),
          },
        }));
      await tx.candidateProfile.upsert({
        where: { userId: actor.id },
        create: { userId: actor.id, resumeId: saved.id },
        update: { resumeId: saved.id },
      });
      return saved;
    });
  } catch (err) {
    // Nothing was saved: don't leave the copy behind.
    if (!same) await storage().delete(finalKey).catch(() => undefined);
    throw err;
  }

  // The resume is saved: a storage hiccup now must not turn it into a 500
  // (the leftover tmp/ file is deleted by the daily sweep with its row).
  await storage().delete(upload.key).catch(() => undefined);
  if (before?.resumeId && before.resumeId !== resume.id) await dropIfUnused(before.resumeId);
  // The copy that already existed may never have been scored (the AI was busy
  // then, or it is older than B13): a stored SCORE is reused, not its absence.
  if (same && same.generalScore === null) {
    if ((await scoreStoredResume(same.id, { countUser: true })) === "removed") throw notAResume();
    resume = await prisma.resume.findUniqueOrThrow({ where: { id: same.id } });
  }
  // Search by meaning (B13b): the same file again finds its row and costs nothing.
  embedResumeLater(resume.id);
  return toResumeFile(resume);
}

/**
 * POST /api/me/resume/score — analyse the resume on file when it has no score
 * yet (the AI was busy, or it came with a signup). A resume that already has
 * one is answered as it is: a re-run never spends a call.
 */
export async function rescoreResume(actor: Actor): Promise<ResumeFile> {
  const profile = await prisma.candidateProfile.findUnique({ where: { userId: actor.id }, include: { resume: true } });
  if (!profile?.resume) throw new HttpError(404, "There's no resume on file to analyze.", "Upload a resume first.");
  if (profile.resume.generalScore !== null) return toResumeFile(profile.resume);

  const result = await scoreStoredResume(profile.resume.id, { countUser: true });
  if (result === "removed") throw notAResume();
  if (result === "limit") {
    throw new HttpError(429, "You've reached today's limit for resume analysis.", "Come back tomorrow to analyze this resume.");
  }
  if (result === "busy" || result === "missing") throw new HttpError(503, "Scoring is busy — try again.", "Your resume is saved. Analyze it again in a few minutes.");
  return toResumeFile(await prisma.resume.findUniqueOrThrow({ where: { id: profile.resume.id } }));
}