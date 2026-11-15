// Applications — the core record (phases.md B11), ported from the mock's
// applications.ts. The Kanban board is just a job's applications grouped by
// stage; every application's stage belongs to its own job's pipeline.
//
// WHO: a candidate applies, reads, withdraws and declines their OWN
// applications (anyone else's id is the same 404 as a missing one). A job's
// board is read by its owner recruiter and its company's admin; only the
// owner recruiter moves a card. The actor is always the session's user —
// never an id from the request.
//
// PRIVACY: a candidate-facing answer never carries the match score, its
// feedback, the AI's summary / strengths / gaps, a recruiter's score or the
// "addressed to an AI" badge (toCandidate strips them).
import { checkMove, isOpenKind, stageInfo, APPLIED_STAGE_ID } from "@shared/pipeline.js";
import type { Application as ApiApplication, PipelineStage as ApiStage, ProfileAtApply, ResumeFile, SimilarResume, StageEvent } from "@shared/types/index.js";
import { DECLINED_STAGE_ID, REJECTED_STAGE_ID, WITHDRAWN_STAGE_ID } from "@shared/types/index.js";
import {
  APPLICATIONS_PER_DAY,
  DECLINE_REASON_MAX,
  DEFAULT_REJECTION_REASON,
  REJECTION_REASON_MAX,
  type ApplyBody,
  type MoveBody,
} from "@shared/validation/jobs.js";
import { MAX_RESUME_BYTES } from "@shared/validation/upload.js";
import type { Application, Resume, StageEvent as EventRow } from "../generated/prisma/client.js";
import { config } from "../config.js";
import type { Db } from "../lib/accounts.js";
import { prisma } from "../lib/db.js";
import { enums } from "../lib/enums.js";
import { HttpError } from "../lib/errors.js";
import { newId } from "../lib/ids.js";
import { notify } from "../lib/notify.js";
import { refund, spend, type LimitRule } from "../lib/rateLimit.js";
import { storage } from "../lib/storage.js";
import type { Actor } from "../middleware/requireAuth.js";
import {
  companyAdminIds,
  jobInclude,
  lockJob,
  lockJobShared,
  moveApplication,
  stageIdOf,
  syncCapacity,
  toPipeline,
  type JobRow,
} from "./hiring.js";
import { AI_TIMEOUT_MS } from "../lib/ai.js";
import { embedApplicationLater } from "./embeddings.js";
import { emailApplicationReceived, emailSelected } from "./eventEmails.js";
import { NO_MATCH, judgeMatch, judgeResume, refusedAsNotResume, resumeScoreData, type ResumeVerdict } from "./scoring.js";
import { confirmedUpload, copyUpload, randomKeyPart, removeUpload } from "./uploads.js";

const DAY = 24 * 60 * 60_000;
/** Applications one candidate sends in a day (owner decision 2026-10-03). */
const APPLY_RULE: LimitRule = { limit: APPLICATIONS_PER_DAY, windowMs: DAY, lockMs: DAY };
const applyKey = (userId: string) => `apply:user:${userId}`;

const boardNotFound = () => new HttpError(404, "We couldn't find that job's pipeline.", "Go back to your jobs.");
const notMine = (action = "Go back to your applications.") => new HttpError(404, "We couldn't find that application.", action);
const alreadyApplied = () =>
  new HttpError(409, "You have already applied to this job.", "Open My Applications to check its status.");
const notOpen = () => new HttpError(409, "This job is no longer accepting applications.", "Browse the other open roles.");

// ------------------------------------------------------------- API shapes ---

const appInclude = {
  candidate: { select: { name: true, email: true } },
  resume: true,
  events: { orderBy: { at: "asc" } },
} as const;
type AppRow = Application & { candidate: { name: string; email: string }; resume: Resume; events: EventRow[] };

interface JobView {
  title: string;
  company: string;
  pipeline: ApiStage[];
}
const jobView = (j: JobRow): JobView => ({ title: j.title, company: j.company.name, pipeline: toPipeline(j.stages) });

/** The resume an application was sent with — the file and its badge, no scores. */
function toAppResume(r: Resume): ResumeFile {
  return {
    key: r.key,
    fileName: r.fileName,
    sizeBytes: r.sizeBytes,
    uploadedAt: r.uploadedAt.toISOString(),
    warning: r.warning ? enums.resumeWarning.fromDb(r.warning) : null,
  };
}

const toEvent = (e: EventRow): StageEvent => ({
  stageId: e.stageId,
  stageName: e.stageName,
  kind: enums.stageKind.fromDb(e.kind),
  at: e.at.toISOString(),
  label: e.label,
});

/** The skills the candidate had on their profile when they applied (never throws on an odd row). */
function snapshotSkills(json: unknown): string[] {
  const skills = (json as { skills?: unknown } | null)?.skills;
  return Array.isArray(skills) ? skills.filter((x): x is string => typeof x === "string") : [];
}

/** The candidate's profile right now, as it is stored with the application (Phase 6). */
async function profileSnapshot(tx: Db, candidateId: string, phone: string | null): Promise<ProfileAtApply> {
  const p = await tx.candidateProfile.findUnique({ where: { userId: candidateId } });
  return {
    v: 1,
    asOf: "apply",
    skills: p?.skills ?? [],
    headline: p?.headline ?? "",
    location: p?.location ?? "",
    phone,
    linkedIn: p?.linkedIn ?? null,
    portfolio: p?.portfolio ?? null,
    fatherName: p?.fatherName ?? null,
    experienceLevel: p?.experienceLevel ? enums.experienceLevel.fromDb(p.experienceLevel) : null,
    preferredLocation: p?.preferredLocation ?? null,
    expectedSalary: p?.expectedSalary ?? null,
    workPreference: p?.workPreference ? enums.workPreference.fromDb(p.workPreference) : null,
    photoKey: p?.photoKey ?? null,
  };
}

/** The recruiter / admin view: everything, with the stage derived from the job. */
function toApi(a: AppRow, job: JobView, latestScore: number | null): ApiApplication {
  const stageId = stageIdOf(a);
  const out: ApiApplication = {
    id: a.id,
    jobId: a.jobId,
    candidateId: a.candidateId,
    jobTitle: job.title,
    company: job.company,
    candidateName: a.candidate.name,
    candidateEmail: a.candidate.email,
    stageId,
    stage: stageInfo(job.pipeline, stageId),
    rejectionReason: a.rejectionReason,
    declineReason: a.declineReason,
    resume: toAppResume(a.resume),
    timeline: a.events.map(toEvent),
    latestScore,
    matchScore: a.matchScore,
    matchFeedback: a.matchScore === null ? null : a.matchFeedback,
    aiSummary: a.aiSummary,
    aiStrengths: a.matchScore === null ? null : a.aiStrengths,
    aiGaps: a.matchScore === null ? null : a.aiGaps,
    resumeAddressesAi: a.resume.addressesAi,
    skills: snapshotSkills(a.profileAtApply),
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  };
  if (a.coverNote) out.coverNote = a.coverNote;
  return out;
}

/** Candidate-facing view: recruiter scores and the AI match score are stripped
 *  here, so a candidate screen can never be sent them. */
function toCandidate(a: AppRow, job: JobView): ApiApplication {
  const out = toApi(a, job, null);
  delete out.latestScore;
  delete out.matchScore;
  delete out.matchFeedback;
  delete out.aiSummary;
  delete out.aiStrengths;
  delete out.aiGaps;
  delete out.resumeAddressesAi;
  delete out.skills;
  return out;
}

/** The newest evaluation score of each application of these jobs — one query. */
async function latestScores(jobIds: string[]): Promise<Map<string, number>> {
  if (jobIds.length === 0) return new Map();
  const rows = await prisma.$queryRaw<{ applicationId: string; score: number }[]>`
    SELECT DISTINCT ON (e."applicationId") e."applicationId", e."score"
    FROM "Evaluation" e
    JOIN "Application" a ON a."id" = e."applicationId"
    WHERE a."jobId" = ANY(${jobIds})
    ORDER BY e."applicationId", e."createdAt" DESC`;
  return new Map(rows.map((r) => [r.applicationId, r.score]));
}

// ------------------------------------------------------------------ reads ---

/** The job, if the actor may read its board: its owner recruiter or its
 *  company's admin. Anyone else gets the same 404 as a missing job. */
export async function readableBoard(actor: Actor, jobId: string): Promise<JobRow> {
  const job = await prisma.job.findUnique({ where: { id: jobId }, include: jobInclude });
  const allowed =
    job &&
    actor.companyId === job.companyId &&
    ((actor.role === "recruiter" && job.postedByRecruiterId === actor.id) || actor.role === "admin");
  if (!job || !allowed) throw boardNotFound();
  return job;
}

/** GET /api/jobs/:id/applications — the Kanban source. Only the job's owner
 *  recruiter or its company's admin may read it; anyone else gets a 404.
 *  The whole board is read in a fixed number of queries, whatever its size. */
export async function listJobApplications(actor: Actor, jobId: string): Promise<ApiApplication[]> {
  const job = await readableBoard(actor, jobId);

  const [rows, scores] = await Promise.all([
    prisma.application.findMany({ where: { jobId }, include: appInclude, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
    latestScores([jobId]),
  ]);
  const view = jobView(job);
  return rows.map((a) => toApi(a, view, scores.get(a.id) ?? null));
}

/** GET /api/applications — every application of the signed-in recruiter's own
 *  jobs (dashboard summary). */
export async function listRecruiterApplications(actor: Actor): Promise<ApiApplication[]> {
  const jobs = await prisma.job.findMany({
    where: { postedByRecruiterId: actor.id, companyId: actor.companyId ?? "" },
    include: jobInclude,
  });
  const views = new Map(jobs.map((j) => [j.id, jobView(j)]));
  const jobIds = jobs.map((j) => j.id);
  const [rows, scores] = await Promise.all([
    prisma.application.findMany({
      where: { jobId: { in: jobIds } },
      include: appInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
    latestScores(jobIds),
  ]);
  return rows.map((a) => toApi(a, views.get(a.jobId)!, scores.get(a.id) ?? null));
}

const candidateInclude = { ...appInclude, job: { include: jobInclude } } as const;

/** GET /api/applications/mine — the candidate's own applications (no scores). */
export async function listMyApplications(actor: Actor): Promise<ApiApplication[]> {
  const rows = await prisma.application.findMany({
    where: { candidateId: actor.id },
    include: candidateInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return rows.map((a) => toCandidate(a, jobView(a.job)));
}

async function loadMine(actor: Actor, id: string, action?: string) {
  const row = await prisma.application.findFirst({ where: { id, candidateId: actor.id }, include: candidateInclude });
  if (!row) throw notMine(action);
  return row;
}

/** GET /api/applications/:id — the candidate's Application Detail. Only the
 *  candidate who owns it can read it; anyone else gets the same 404 as a
 *  missing id, so ids can't be probed. */
export async function getMyApplication(actor: Actor, id: string): Promise<ApiApplication> {
  const row = await loadMine(actor, id);
  return toCandidate(row, jobView(row.job));
}

// -------------------------------------------------------- similar resumes ---

/**
 * How close two resumes' meanings must be to be called "very similar" (1 = the
 * same text). Measured on the dev database's real embeddings (2026-10-08, 1,072
 * pairs of different people's resumes): the demo resumes, all made from ONE
 * template, reach 0.9625 and never 0.97; the same text is 1. So 0.97 gives no
 * badge to a shared template there. Real resumes will need it looked at again:
 * raise it if templates cause false badges, lower it if copies slip through.
 */
export const SIMILAR_RESUME_CLOSENESS = 0.97;

/**
 * GET /api/applications/:id/similar-resumes — other applicants of the SAME job
 * whose resume is the same file (the same bytes under another account: a
 * fake-account signal) or reads almost the same (B13e). Read by the job's
 * owner recruiter and its company's admin; anyone else gets the board's 404.
 *
 * No AI call: the same-file check compares stored hashes, the other compares
 * the numbers search by meaning already keeps (services/embeddings.ts). So a
 * scan — no text, no numbers — is only ever found as the same file. Worked out
 * on the read, from stored values, so an earlier applicant's panel shows a
 * later copy too. It informs and never blocks: a shared template or two
 * colleagues can look alike.
 */
export async function similarResumes(actor: Actor, id: string): Promise<SimilarResume[]> {
  const app = await prisma.application.findUnique({ where: { id }, select: { jobId: true } });
  if (!app) throw boardNotFound();
  await readableBoard(actor, app.jobId);
  const rows = await prisma.$queryRaw<{ applicationId: string; candidateName: string; sameFile: boolean }[]>`
    SELECT other."id" AS "applicationId", u."name" AS "candidateName",
           (r1."sha256" IS NOT NULL AND r1."sha256" = r2."sha256") AS "sameFile"
    FROM "Application" mine
    JOIN "Resume" r1 ON r1."id" = mine."resumeId"
    JOIN "Application" other ON other."jobId" = mine."jobId" AND other."id" <> mine."id"
    JOIN "Resume" r2 ON r2."id" = other."resumeId"
    JOIN "User" u ON u."id" = other."candidateId"
    LEFT JOIN "Embedding" e1 ON e1."kind" = 'resume' AND e1."refId" = r1."id" AND e1."model" = ${config.ai.embedModel}
    LEFT JOIN "Embedding" e2 ON e2."kind" = 'resume' AND e2."refId" = r2."id" AND e2."model" = ${config.ai.embedModel}
    WHERE mine."id" = ${id}
      AND ((r1."sha256" IS NOT NULL AND r1."sha256" = r2."sha256")
        OR 1 - (e1."embedding" <=> e2."embedding") >= ${SIMILAR_RESUME_CLOSENESS})
    ORDER BY "sameFile" DESC, other."createdAt" ASC
    LIMIT 10`;
  return rows.map((r) => ({ applicationId: r.applicationId, candidateName: r.candidateName, kind: r.sameFile ? "same-file" : "similar" }));
}

// ------------------------------------------------------------------ apply ---

/**
 * The resume this application is sent with: a checked upload (`resumeKey`) or,
 * left out, the resume on the candidate's profile (owner decision 2026-10-03).
 * An uploaded file is for THIS application; it also becomes the profile's
 * resume only when the profile has none.
 */
async function resumeForApply(actor: Actor, resumeKey: string | undefined) {
  const profile = await prisma.candidateProfile.findUnique({ where: { userId: actor.id }, include: { resume: true } });
  if (!resumeKey) {
    if (!profile?.resume) {
      throw new HttpError(400, "Attach your resume to continue.", "Upload a resume, or add one to your profile.");
    }
    return { existing: profile.resume, upload: null, copiedKey: null, setOnProfile: false };
  }
  const upload = await confirmedUpload(resumeKey, "resume", actor.id);
  // The same file again (same bytes): point at the copy that already exists.
  const same = await prisma.resume.findFirst({ where: { candidateId: actor.id, sha256: upload.sha256 } });
  if (same) return { existing: same, upload, copiedKey: null, setOnProfile: !profile?.resumeId };
  return { existing: null, upload, copiedKey: `resumes/${actor.id}/${randomKeyPart(24)}.pdf`, setOnProfile: !profile?.resumeId };
}

const notAResume = () =>
  new HttpError(422, "That file doesn't look like a resume.", "Attach your resume as a PDF and apply again.");

/**
 * POST /api/applications — a candidate applies.
 * One record per (job, candidate) pair — for good, also after a withdrawal —
 * and only to a published job of an active company. The AI is asked ONCE,
 * here, BEFORE anything is saved (B13): the job-match score with the
 * recruiter's summary, strengths and gaps, and — for a file it hasn't seen —
 * the general score. The candidate waits for it, at most AI_TIMEOUT_MS; an
 * answer that doesn't come leaves the application unscored (the nightly retry
 * fills it in) and never blocks it.
 */
export async function applyToJob(actor: Actor, body: ApplyBody): Promise<ApiApplication> {
  const job = await prisma.job.findUnique({ where: { id: body.jobId }, include: jobInclude });
  if (!job || job.status !== "published" || job.company.status !== "active") throw notOpen();
  const duplicate = await prisma.application.findUnique({
    where: { jobId_candidateId: { jobId: job.id, candidateId: actor.id } },
    select: { id: true },
  });
  if (duplicate) throw alreadyApplied();

  const picked = await resumeForApply(actor, body.resumeKey);
  const id = newId("application");
  let counted = false;
  let copied = false;
  try {
    await spend(
      [[applyKey(actor.id), APPLY_RULE]],
      () =>
        new HttpError(
          429,
          `You've reached today's limit of ${APPLICATIONS_PER_DAY} applications.`,
          "Come back tomorrow to apply to more jobs."
        )
    );
    counted = true;

    // Outside the transaction: a slow AI must never hold the job's lock.
    const deadline = Date.now() + AI_TIMEOUT_MS;
    const bytes = await storage().get(picked.upload && !picked.existing ? picked.upload.key : picked.existing!.key, MAX_RESUME_BYTES).catch(() => null);
    let verdict: ResumeVerdict = { kind: "unscored", why: "busy" };
    const [general, match] = await Promise.all([
      bytes && !picked.existing ? judgeResume(actor.id, bytes, deadline) : verdict,
      bytes ? judgeMatch(bytes, job, body.coverNote || null, actor.user.name, deadline) : null,
    ]);
    verdict = general;
    if (picked.upload && !picked.existing) {
      if (refusedAsNotResume(verdict, picked.upload.warning)) {
        // A refused file is never kept.
        await removeUpload(picked.upload.key);
        throw notAResume();
      }
      await copyUpload(picked.upload.key, picked.copiedKey!);
      copied = true;
    }

    await prisma.$transaction(async (tx) => {
      // Many candidates may apply at once, but never in the middle of a close.
      await lockJobShared(tx, job.id);
      const now = await tx.job.findUniqueOrThrow({ where: { id: job.id }, include: { company: { select: { status: true } } } });
      if (now.status !== "published" || now.company.status !== "active") throw notOpen();

      // Two requests for one upload (a double click): the claim lets one through (audit GB-009).
      if (picked.upload) {
        const claimed = await tx.upload.updateMany({ where: { key: picked.upload.key, claimedAt: null }, data: { claimedAt: new Date() } });
        if (claimed.count !== 1) throw new HttpError(404, "We couldn't find that upload.", "Choose the file again.");
      }
      let resume = picked.existing;
      if (!resume && picked.upload && picked.copiedKey) {
        resume = await tx.resume.create({
          data: {
            id: newId("resume"),
            candidateId: actor.id,
            key: picked.copiedKey,
            fileName: picked.upload.fileName,
            sizeBytes: picked.upload.sizeBytes,
            sha256: picked.upload.sha256,
            addressesAi: picked.upload.addressesAi,
            ...resumeScoreData(verdict, picked.upload.warning),
          },
        });
      }
      if (!resume) throw new HttpError(400, "Attach your resume to continue.", "Upload a resume and try again.");
      if (picked.setOnProfile) {
        await tx.candidateProfile.upsert({
          where: { userId: actor.id },
          create: { userId: actor.id, resumeId: resume.id },
          update: { resumeId: resume.id },
        });
      }

      await tx.application.create({
        data: {
          id,
          jobId: job.id,
          candidateId: actor.id,
          stageId: APPLIED_STAGE_ID,
          resumeId: resume.id,
          coverNote: body.coverNote || null,
          // Read AFTER the resume was set on the profile above, in the same transaction.
          profileAtApply: await profileSnapshot(tx, actor.id, actor.user.phone ?? null),
          ...(match ?? NO_MATCH),
        },
      });
      const applied = stageInfo(toPipeline(job.stages), APPLIED_STAGE_ID);
      await tx.stageEvent.create({
        data: {
          id: newId("stageEvent"),
          applicationId: id,
          stageId: APPLIED_STAGE_ID,
          stageName: applied.name,
          kind: "applied",
          label: "Application submitted",
        },
      });
      // UML 3.2.3: notify the candidate and the job's recruiter.
      await notify(tx, actor.id, "stage-change", `Your application for "${job.title}" was received.`, `/app/applications/${id}`, job.id);
      await emailApplicationReceived(tx, actor.id, { id }, job, toPipeline(job.stages));
      await notify(
        tx,
        now.postedByRecruiterId,
        "new-applicant",
        `${actor.user.name} applied to "${job.title}".`,
        `/recruiter/jobs/${job.id}/board`,
        job.id
      );
    });
  } catch (err) {
    // Nothing was saved: don't leave the copy behind.
    if (copied && picked.copiedKey) await storage().delete(picked.copiedKey).catch(() => undefined);
    // …and it doesn't use up one of today's applications (owner decision 2026-10-03).
    if (counted) await refund(applyKey(actor.id), APPLY_RULE).catch(() => undefined);
    // Two submits at the same moment: the database lets one through.
    if ((err as { code?: string }).code === "P2002") throw alreadyApplied();
    throw err;
  }
  if (picked.upload) await storage().delete(picked.upload.key).catch(() => undefined);
  // Search by meaning (B13b), after the answer: the resume's own text, or — for
  // a scan — the summary the AI just wrote about it.
  embedApplicationLater(id);
  return getMyApplication(actor, id);
}

// ------------------------------------------------------------------ moves ---

type Mover = "candidate" | "recruiter";

/** Shared by both decline paths: move to Declined, keep the reason, notify,
 *  and re-check capacity (the seat is free again). */
async function recordDecline(
  tx: Db,
  app: { id: string; candidateId: string; candidate: { name: string } },
  job: JobRow,
  rawReason: string | undefined,
  by: Mover
): Promise<void> {
  const reason = rawReason?.trim().slice(0, DECLINE_REASON_MAX) || null;
  await moveApplication(tx, app.id, toPipeline(job.stages), DECLINED_STAGE_ID, {
    label: by === "candidate" ? "You declined the offer" : "Marked as offer declined",
    declineReason: reason,
  });
  const suffix = reason ? ` Reason: "${reason}"` : "";
  if (by === "candidate") {
    await notify(
      tx,
      job.postedByRecruiterId,
      "offer-declined",
      `${app.candidate.name} declined the offer for "${job.title}". The seat is open again.${suffix}`,
      `/recruiter/jobs/${job.id}/board`,
      job.id
    );
  } else {
    await notify(
      tx,
      app.candidateId,
      "stage-change",
      `Your application for "${job.title}" was marked as offer declined.`,
      `/app/applications/${app.id}`,
      job.id
    );
  }
  for (const adminId of await companyAdminIds(tx, job.companyId)) {
    await notify(
      tx,
      adminId,
      "offer-declined",
      `${app.candidate.name} declined the offer for "${job.title}".${suffix}`,
      `/admin/jobs/${job.id}`,
      job.id
    );
  }
  await syncCapacity(tx, job.id);
}

const pipelineJob = (job: JobRow) => ({ pipeline: toPipeline(job.stages), status: enums.jobStatus.fromDb(job.status) });

/**
 * PATCH /api/applications/:id/stage — the Kanban drag, by the job's owner.
 *
 * The same rules the board shows (shared checkMove) are enforced here. This
 * is the pivotal event: it notifies the candidate, alerts the company's admin
 * when a candidate reaches the final stage, and re-checks the job's capacity.
 * It never closes the job. A card that was moved meanwhile (another tab, the
 * candidate withdrawing, a close) answers 409 instead of moving twice.
 */
export async function updateApplicationStage(actor: Actor, id: string, body: MoveBody): Promise<ApiApplication> {
  const found = await prisma.application.findUnique({ where: { id }, include: { job: true } });
  if (!found || !actor.companyId || found.job.companyId !== actor.companyId) {
    throw new HttpError(404, "We couldn't find that application — it may have been withdrawn.", "Refresh the board.");
  }
  const notOwner = () => new HttpError(403, "Only the job's owner can move candidates.", "Ask the owner.");
  if (actor.role !== "recruiter" || found.job.postedByRecruiterId !== actor.id) throw notOwner();

  await prisma.$transaction(async (tx) => {
    await lockJob(tx, found.jobId);
    const job = await tx.job.findUniqueOrThrow({ where: { id: found.jobId }, include: jobInclude });
    const app = await tx.application.findUniqueOrThrow({ where: { id }, include: { candidate: { select: { name: true } } } });
    if (job.postedByRecruiterId !== actor.id) throw notOwner();

    const current = stageIdOf(app);
    if (body.fromStageId !== undefined && body.fromStageId !== current) {
      throw new HttpError(409, "This candidate was moved by someone else.", "Refresh the board to see where they are now.");
    }
    const check = checkMove(pipelineJob(job), current, body.stageId);
    if (!check.ok) throw new HttpError(400, check.reason, "The card has been put back.");

    if (body.stageId === DECLINED_STAGE_ID) {
      await recordDecline(tx, app, job, body.reason, "recruiter");
      return;
    }
    const rejected = body.stageId === REJECTED_STAGE_ID;
    // S-027: a move to an earlier stage is said so ("moved back to Applied").
    const order = (stageId: string) => toPipeline(job.stages).find((st) => st.id === stageId)?.order ?? -1;
    const movedBack = !rejected && order(current) >= 0 && order(body.stageId) >= 0 && order(body.stageId) < order(current);
    const info = await moveApplication(
      tx,
      id,
      toPipeline(job.stages),
      body.stageId,
      // The recruiter's own words when given (owner decision 2026-10-03); the
      // candidate, the owner and the company's admin read them.
      rejected ? { rejectionReason: body.reason?.trim().slice(0, REJECTION_REASON_MAX) || DEFAULT_REJECTION_REASON } : {}
    );
    await notify(
      tx,
      app.candidateId,
      "stage-change",
      rejected
        ? `Your application for "${job.title}" was not taken forward.`
        : movedBack
          ? `Your application for "${job.title}" moved back to ${info.name}.`
          : `Your application for "${job.title}" moved to ${info.name}.`,
      `/app/applications/${id}`,
      job.id
    );
    // UML: the company's admin is alerted whenever a candidate is hired (final stage).
    if (info.kind === "final") {
      await emailSelected(tx, app.candidateId, { id }, job, toPipeline(job.stages));
      for (const adminId of await companyAdminIds(tx, job.companyId)) {
        await notify(
          tx,
          adminId,
          "candidate-hired",
          `${app.candidate.name} was selected for "${job.title}" (${info.name}).`,
          `/admin/jobs/${job.id}`,
          job.id
        );
      }
    }
    await syncCapacity(tx, job.id);
  });

  const [row, job, scores] = await Promise.all([
    prisma.application.findUniqueOrThrow({ where: { id }, include: appInclude }),
    prisma.job.findUniqueOrThrow({ where: { id: found.jobId }, include: jobInclude }),
    latestScores([found.jobId]),
  ]);
  return toApi(row, jobView(job), scores.get(id) ?? null);
}

/**
 * PATCH /api/applications/:id/decline — the candidate turns the offer down.
 * Only from the job's final stage, only while the job isn't closed, and only
 * by the candidate who owns the application. The seat is freed (capacity is
 * re-checked) and the recruiter and the company's admin are notified.
 */
export async function declineOffer(actor: Actor, id: string, reason: string | undefined): Promise<ApiApplication> {
  const mine = await loadMine(actor, id, "Refresh the page.");
  await prisma.$transaction(async (tx) => {
    await lockJob(tx, mine.jobId);
    const job = await tx.job.findUniqueOrThrow({ where: { id: mine.jobId }, include: jobInclude });
    const app = await tx.application.findUniqueOrThrow({ where: { id }, include: { candidate: { select: { name: true } } } });
    if (!checkMove(pipelineJob(job), stageIdOf(app), DECLINED_STAGE_ID).ok) {
      throw new HttpError(
        409,
        "This offer can no longer be declined.",
        job.status === "closed"
          ? "The job has been closed — contact the recruiter directly."
          : "Refresh the page to see the latest status."
      );
    }
    await recordDecline(tx, app, job, reason, "candidate");
  });
  return getMyApplication(actor, id);
}

/**
 * PATCH /api/applications/:id/withdraw — the candidate withdraws.
 * The record is KEPT with the Withdrawn outcome (history, UML), and the job's
 * recruiter is notified. Allowed from any stage before the final one, and
 * only by the candidate who owns the application.
 */
export async function withdrawApplication(actor: Actor, id: string): Promise<ApiApplication> {
  const mine = await loadMine(actor, id, "Refresh the page.");
  await prisma.$transaction(async (tx) => {
    await lockJob(tx, mine.jobId);
    const job = await tx.job.findUniqueOrThrow({ where: { id: mine.jobId }, include: jobInclude });
    const app = await tx.application.findUniqueOrThrow({ where: { id } });
    const pipeline = toPipeline(job.stages);
    if (!isOpenKind(stageInfo(pipeline, stageIdOf(app)).kind) || job.status === "closed") {
      throw new HttpError(409, "This application can no longer be withdrawn.", "It has already reached a final decision.");
    }
    await moveApplication(tx, id, pipeline, WITHDRAWN_STAGE_ID);
    await notify(
      tx,
      job.postedByRecruiterId,
      "application-withdrawn",
      `${actor.user.name} withdrew from "${job.title}".`,
      `/recruiter/jobs/${job.id}/board`,
      job.id
    );
  });
  return getMyApplication(actor, id);
}
