// Jobs and their pipelines (phases.md B10), ported from the mock's jobs.ts.
//
// Closing is a deliberate two-step, manual decision — reaching the vacancies
// never closes a job:
//   1. the owner recruiter REQUESTS the close  → status "closing"
//      (hidden from the board, no new applications, pipeline still workable,
//      the job's details locked until the request is withdrawn)
//   2. the company's admin FINALIZES it        → status "closed"
//      (open applicants are rejected; if over capacity the admin decides who
//      stays). An admin may also close any published job directly.
//
// MULTI-COMPANY: every job belongs to one company (taken from the recruiter —
// never from the form). Only the owner recruiter edits a job; the admin's
// reads and the final close are limited to the admin's own company; the
// public board shows only ACTIVE companies' published jobs. Another company's
// job answers the same 404 as a missing one.
import {
  capacity,
  isOpenKind,
  occupiedRemovedStages,
  planFinalClose,
  sorted,
  stageInfo,
  validatePipeline,
  FINAL_STAGE_ID,
  type CapacityState,
} from "@shared/pipeline.js";
import { didYouMean } from "@shared/suggest.js";
import type { Job as ApiJob, PipelineStage as ApiStage } from "@shared/types/index.js";
import { draftTitleSchema, jobSchema } from "@shared/validation/jobSchema.js";
import {
  JOBS_PAGE_SIZE,
  type AdminJobsQuery,
  type JobCloseBody,
  type JobCreateBody,
  type JobListQuery,
  type JobUpdateBody,
} from "@shared/validation/jobs.js";
import { Prisma } from "../generated/prisma/client.js";
import type { Db } from "../lib/accounts.js";
import { audit } from "../lib/audit.js";
import { prisma } from "../lib/db.js";
import { enums } from "../lib/enums.js";
import { HttpError } from "../lib/errors.js";
import { newId } from "../lib/ids.js";
import { notify, notifyMany } from "../lib/notify.js";
import type { Actor } from "../middleware/requireAuth.js";
import { embedJobLater } from "./embeddings.js";
import { emailCloseRequested, emailJobClosed } from "./eventEmails.js";
import { deleteExamFilesLater } from "./exams.js";
import { companyAdminIds, jobInclude, lockJob, stageIdOf, syncCapacity, toApiJob, toPipeline, toPublicJob, type JobRow, type PublicJob } from "./hiring.js";
import { companyIdOf } from "./views.js";

const jobNotFound = () =>
  new HttpError(404, "We couldn't find that job — it may have been removed.", "Go back to the job list.");

/** A long close or a big stage removal writes many rows. */
const LONG_TX = { timeout: 30_000, maxWait: 10_000 };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ------------------------------------------------------------ public reads ---

/** A job anyone may see on the board: published, by an ACTIVE company. */
const PUBLIC = { status: "published", company: { status: "active" } } as const;

export interface JobPage {
  items: PublicJob[];
  total: number;
  page: number;
  pageSize: number;
  /** "Did you mean…" for a search that found nothing. */
  suggestion: string | null;
}

/** GET /api/jobs — the public board, one page at a time, newest first. */
export async function listPublicJobs(query: JobListQuery): Promise<JobPage> {
  const q = query.q ?? "";
  const where: Prisma.JobWhereInput = {
    ...PUBLIC,
    AND: [
      ...(q
        ? [
            {
              OR: [
                { title: { contains: q, mode: "insensitive" as const } },
                { description: { contains: q, mode: "insensitive" as const } },
                { location: { contains: q, mode: "insensitive" as const } },
                { company: { name: { contains: q, mode: "insensitive" as const } } },
              ],
            },
          ]
        : []),
      ...(query.location ? [{ location: { contains: query.location, mode: "insensitive" as const } }] : []),
      ...(query.type && query.type !== "all" ? [{ type: enums.jobType.toDb(query.type) }] : []),
    ],
  };
  const [total, rows] = await Promise.all([
    prisma.job.count({ where }),
    prisma.job.findMany({
      where,
      include: jobInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * JOBS_PAGE_SIZE,
      take: JOBS_PAGE_SIZE,
    }),
  ]);

  let suggestion: string | null = null;
  if (total === 0 && q) {
    const corpus = await prisma.job.findMany({
      where: PUBLIC,
      select: { title: true, location: true, company: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    suggestion = didYouMean(q, corpus.map((j) => `${j.title} ${j.location} ${j.company.name}`));
  }
  return { items: rows.map(toPublicJob), total, page: query.page, pageSize: JOBS_PAGE_SIZE, suggestion };
}

/** GET /api/jobs/locations — the distinct locations across the public jobs. */
export async function listJobLocations(): Promise<string[]> {
  const rows = await prisma.job.findMany({ where: PUBLIC, distinct: ["location"], select: { location: true } });
  return rows.map((r) => r.location).sort();
}

/** GET /api/jobs/:id — published, closing and closed jobs for anyone; a DRAFT
 *  only for its owner or its company's admin; a job of a company that isn't
 *  active only for its own people. Anyone else gets the same 404 as a missing
 *  id, so hidden postings can't be read by URL. */
export async function getJob(actor: Actor | null, id: string): Promise<ApiJob | PublicJob> {
  const job = await prisma.job.findUnique({ where: { id }, include: jobInclude });
  if (!job) throw jobNotFound();
  const member = Boolean(actor && (actor.role === "admin" || actor.role === "recruiter") && actor.companyId === job.companyId);
  if (job.status === "draft" && !(member && (actor!.role === "admin" || actor!.id === job.postedByRecruiterId))) {
    throw jobNotFound();
  }
  if (job.company.status !== "active" && !member) throw jobNotFound();
  return member ? toApiJob(job) : toPublicJob(job);
}

/** GET /api/jobs/mine — the signed-in recruiter's own postings (all statuses). */
export async function listMyJobs(actor: Actor): Promise<ApiJob[]> {
  const rows = await prisma.job.findMany({
    where: { postedByRecruiterId: actor.id, companyId: companyIdOf(actor) },
    include: jobInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return rows.map(toApiJob);
}

// ----------------------------------------------------------- create / edit ---

type JobFields = Omit<JobCreateBody, "pipeline" | "status">;

/** The pipeline as it will be stored: checked, in order, names trimmed. */
function cleanPipeline(input: JobCreateBody["pipeline"]): ApiStage[] {
  const stages: ApiStage[] = input.map((s) => {
    const stage: ApiStage = { id: s.id, name: s.name, order: s.order };
    if (s.type === "exam") {
      stage.type = "exam";
      if (s.exam) {
        const { examName, ...rest } = s.exam;
        stage.exam = examName ? { ...rest, examName } : rest;
      }
    }
    return stage;
  });
  const issues = validatePipeline(stages);
  const ids = new Set(stages.map((s) => s.id));
  const message = issues[0]?.message ?? (ids.size !== stages.length ? "Two stages can't share an id." : null);
  if (message) {
    throw new HttpError(400, `The hiring pipeline isn't valid: ${message}`, "Fix the highlighted stage and save again.");
  }
  return sorted(stages).map((s, order) => ({ ...s, name: s.name.trim(), order }));
}

function cleanTitle(title: string): string {
  const parsed = draftTitleSchema.safeParse(title);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]!.message, "Fix the title and save again.");
  return parsed.data;
}

/** A salary range whose maximum is below its minimum is refused for a draft too:
 *  the database would (Job_salary_check) and answer a bare 500. */
function assertSalaryRange(fields: JobFields): void {
  const { salaryMin, salaryMax } = fields;
  if (salaryMin != null && salaryMax != null && salaryMax < salaryMin) {
    throw new HttpError(400, "The maximum must be at least the minimum.", "Fix the salary range and save again.");
  }
}

/** A job candidates can see must pass the whole form (a draft needs only its title). */
function assertPublishable(fields: JobFields, companyName: string): void {
  const parsed = jobSchema.safeParse({ ...fields, company: companyName });
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]!.message, "Fill in the rest of the job form, then publish.");
  }
}

const trimList = (items: string[]) => items.map((i) => i.trim()).filter(Boolean);

const stageData = (jobId: string, s: ApiStage) => ({
  jobId,
  id: s.id,
  name: s.name,
  order: s.order,
  type: enums.stageType.toDb(s.type === "exam" ? "exam" : "normal"),
  exam: s.type === "exam" && s.exam ? (s.exam as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
});

/**
 * A job is never owned by someone who can't work it (phases.md B9): the owner
 * must still be an active recruiter when the write lands. Touching the row
 * holds it, so a disable running at the same moment waits and then sees this job.
 */
async function holdActiveRecruiter(tx: Db, actor: Actor): Promise<void> {
  const held = await tx.user.updateMany({
    where: { id: actor.id, role: "recruiter", status: "active", deletedAt: null, companyId: actor.companyId },
    data: { updatedAt: new Date() },
  });
  if (held.count !== 1) throw new HttpError(403, "You don't have access to this.", "Go back to your dashboard.");
}

/** POST /api/jobs — Save as draft or Publish. The job belongs to the
 *  recruiter's company; the form's company field is ignored (S12). */
export async function createJob(actor: Actor, input: JobCreateBody): Promise<ApiJob> {
  if (actor.role !== "recruiter") {
    throw new HttpError(403, "Only recruiters post jobs.", "Ask one of your recruiters to post it.");
  }
  const companyId = companyIdOf(actor);
  const fields: JobFields = {
    title: cleanTitle(input.title),
    description: input.description.trim(),
    responsibilities: trimList(input.responsibilities),
    requirements: trimList(input.requirements),
    location: input.location.trim(),
    type: input.type,
    salaryMin: input.salaryMin,
    salaryMax: input.salaryMax,
    vacancies: input.vacancies,
  };
  assertSalaryRange(fields);
  const pipeline = cleanPipeline(input.pipeline);
  if (input.status === "published") assertPublishable(fields, actor.user.company!.name);

  const id = newId("job");
  await prisma.$transaction(async (tx) => {
    await holdActiveRecruiter(tx, actor);
    await tx.job.create({
      data: {
        id,
        companyId,
        ...fields,
        type: enums.jobType.toDb(fields.type),
        status: input.status,
        postedByRecruiterId: actor.id,
      },
    });
    await tx.pipelineStage.createMany({ data: pipeline.map((s) => stageData(id, s)) });
    if (input.status === "published") {
      await audit(tx, actor.user, {
        companyId,
        action: "job.published",
        targetType: "job",
        targetId: id,
        summary: `Published the job "${fields.title}" (${fields.vacancies} ${fields.vacancies === 1 ? "vacancy" : "vacancies"}).`,
      });
    }
  });
  // Search by meaning (B13b): after the answer — a draft is never read.
  if (input.status === "published") embedJobLater(id);
  return loadJob(id);
}

async function loadJob(id: string): Promise<ApiJob> {
  return toApiJob(await prisma.job.findUniqueOrThrow({ where: { id }, include: jobInclude }));
}

/** The job, if it is one of the actor's company's — or the 404. */
async function companyJob(actor: Actor, id: string): Promise<JobRow> {
  const job = await prisma.job.findUnique({ where: { id }, include: jobInclude });
  if (!job || !actor.companyId || job.companyId !== actor.companyId) throw jobNotFound();
  return job;
}

/** The job, if the actor is the recruiter who owns it. */
async function ownJob(actor: Actor, id: string, refusal: string): Promise<JobRow> {
  const job = await companyJob(actor, id);
  if (actor.role !== "recruiter" || job.postedByRecruiterId !== actor.id) {
    throw new HttpError(403, refusal, "Ask the owner or an admin.");
  }
  return job;
}

/**
 * PATCH /api/jobs/:id — the owner recruiter only.
 *
 * Pipeline edits are safe by construction: stage ids are stable, so renaming
 * and reordering never touch an application. Removing a stage that still
 * holds applications is refused unless `stageMoves` says where each removed
 * stage's applicants go (an open stage of the NEW pipeline). Those applicants
 * are moved, get a timeline event and are notified like any other move.
 *
 * An exam stage that already has imported results can't be removed or turned
 * back into a normal stage — its results would be orphaned.
 */
export async function updateJob(actor: Actor, id: string, body: JobUpdateBody): Promise<ApiJob> {
  await ownJob(actor, id, "Only the job's owner can edit it.");
  const { input, stageMoves } = body;
  const next = input.pipeline ? cleanPipeline(input.pipeline) : null;

  await prisma.$transaction(async (tx) => {
    await lockJob(tx, id);
    await holdActiveRecruiter(tx, actor);
    const job = await tx.job.findUniqueOrThrow({ where: { id }, include: jobInclude });
    if (job.postedByRecruiterId !== actor.id) {
      throw new HttpError(403, "Only the job's owner can edit it.", "Ask the owner or an admin.");
    }
    if (job.status === "closed") {
      throw new HttpError(409, "This job is closed, so it can't be edited.", "Post a new job instead.");
    }
    if (job.status === "closing") {
      throw new HttpError(
        409,
        "This job is waiting for its close, so it can't be edited.",
        "Withdraw the close request first, then edit the job."
      );
    }

    if (next) await savePipeline(tx, job, next, stageMoves);

    const fields: JobFields = {
      title: input.title !== undefined ? cleanTitle(input.title) : job.title,
      description: input.description !== undefined ? input.description.trim() : job.description,
      responsibilities: input.responsibilities ? trimList(input.responsibilities) : job.responsibilities,
      requirements: input.requirements ? trimList(input.requirements) : job.requirements,
      location: input.location !== undefined ? input.location.trim() : job.location,
      type: input.type ?? enums.jobType.fromDb(job.type),
      salaryMin: input.salaryMin !== undefined ? input.salaryMin : job.salaryMin,
      salaryMax: input.salaryMax !== undefined ? input.salaryMax : job.salaryMax,
      vacancies: input.vacancies ?? job.vacancies,
    };
    assertSalaryRange(fields);
    // Only a draft can change status here (the Publish button). Closing is its
    // own two-step flow below.
    const publishing = job.status === "draft" && input.status === "published";
    if (publishing || job.status === "published") assertPublishable(fields, job.company.name);

    await tx.job.update({
      where: { id },
      data: { ...fields, type: enums.jobType.toDb(fields.type), ...(publishing ? { status: "published" as const } : {}) },
    });
    if (publishing) {
      await audit(tx, actor.user, {
        companyId: job.companyId,
        action: "job.published",
        targetType: "job",
        targetId: id,
        summary: `Published the job "${fields.title}" (${fields.vacancies} ${fields.vacancies === 1 ? "vacancy" : "vacancies"}).`,
      });
    }
    await syncCapacity(tx, id);
  }, LONG_TX);
  // Read again only when its text changed (embedJob compares; a draft is skipped).
  embedJobLater(id);
  return loadJob(id);
}

/** Replace a job's stages with `next`, moving the applicants of removed stages. */
async function savePipeline(tx: Db, job: JobRow, next: ApiStage[], stageMoves: Record<string, string>): Promise<void> {
  const old = toPipeline(job.stages);

  // Exam stages that hold results (or an import batch) can't go or change type.
  const [results, imports] = await Promise.all([
    tx.examResult.groupBy({ by: ["stageId"], where: { jobId: job.id }, _count: { _all: true } }),
    tx.examImport.groupBy({ by: ["stageId"], where: { jobId: job.id }, _count: { _all: true } }),
  ]);
  const counts = new Map<string, number>();
  for (const r of imports) counts.set(r.stageId, r._count._all);
  for (const r of results) counts.set(r.stageId, r._count._all);
  for (const stage of old) {
    const count = counts.get(stage.id);
    if (!count) continue;
    const kept = next.find((s) => s.id === stage.id);
    if (!kept || kept.type !== "exam") {
      throw new HttpError(
        409,
        `"${stage.name}" already has ${count} imported exam result${count === 1 ? "" : "s"}, so it can't be ${kept ? "changed to a normal stage" : "removed"}.`,
        "Keep it as an exam stage."
      );
    }
  }

  const apps = await tx.application.findMany({
    where: { jobId: job.id, stageId: { not: null } },
    select: { id: true, stageId: true, candidateId: true },
  });
  const occupied = occupiedRemovedStages(old, next, apps.map((a) => a.stageId!));
  for (const removed of occupied) {
    const target = stageMoves[removed.stageId];
    const ok = target !== undefined && next.some((s) => s.id === target) && isOpenKind(stageInfo(next, target).kind);
    if (!ok) {
      throw new HttpError(
        409,
        `"${removed.name}" still has ${removed.count} candidate${removed.count === 1 ? "" : "s"}. Choose an open stage to move them to before removing it.`,
        "Pick a destination stage and save again."
      );
    }
  }

  // New and kept stages first, so the moves below have somewhere to go.
  const oldIds = new Set(old.map((s) => s.id));
  for (const s of next) {
    const { jobId: _jobId, id: _id, ...data } = stageData(job.id, s);
    if (oldIds.has(s.id)) await tx.pipelineStage.update({ where: { jobId_id: { jobId: job.id, id: s.id } }, data });
    else await tx.pipelineStage.create({ data: stageData(job.id, s) });
  }

  for (const removed of occupied) {
    const target = stageMoves[removed.stageId]!;
    const info = stageInfo(next, target);
    const moved = apps.filter((a) => a.stageId === removed.stageId);
    await tx.application.updateMany({ where: { id: { in: moved.map((a) => a.id) } }, data: { stageId: target } });
    await tx.stageEvent.createMany({
      data: moved.map((a) => ({
        id: newId("stageEvent"),
        applicationId: a.id,
        stageId: target,
        stageName: info.name,
        kind: enums.stageKind.toDb(info.kind),
        label: `Moved to ${info.name} (stage "${removed.name}" was removed)`,
      })),
    });
    await notifyMany(
      tx,
      moved.map((a) => ({
        userId: a.candidateId,
        kind: "stage-change" as const,
        message: `Your application for "${job.title}" moved to ${info.name}.`,
        href: `/app/applications/${a.id}`,
        jobId: job.id,
      }))
    );
  }

  const nextIds = new Set(next.map((s) => s.id));
  const gone = old.filter((s) => !nextIds.has(s.id)).map((s) => s.id);
  if (gone.length) await tx.pipelineStage.deleteMany({ where: { jobId: job.id, id: { in: gone } } });
}

// ------------------------------------------------------------------ close ---

async function confirmedOf(tx: Db, jobId: string): Promise<number> {
  return tx.application.count({ where: { jobId, stageId: FINAL_STAGE_ID } });
}

/** PATCH /api/jobs/:id/close-request — the owner asks to close. */
export async function requestJobClose(actor: Actor, id: string): Promise<ApiJob> {
  const job = await ownJob(actor, id, "Only the job's owner can close it.");
  await prisma.$transaction(async (tx) => {
    const changed = await tx.job.updateMany({
      where: { id, status: "published", postedByRecruiterId: actor.id },
      data: { status: "closing", closeRequestedAt: new Date() },
    });
    if (changed.count !== 1) throw new HttpError(409, "Only a published job can be closed.", "Refresh the page.");
    const confirmed = await confirmedOf(tx, id);
    const adminIds = await companyAdminIds(tx, job.companyId);
    await emailCloseRequested(tx, adminIds, job, actor.user.name, confirmed);
    for (const adminId of adminIds) {
      await notify(
        tx,
        adminId,
        "close-requested",
        `${actor.user.name} asked to close "${job.title}" — ${confirmed} of ${job.vacancies} confirmed. Review it and finalize the close.`,
        `/admin/jobs/${id}`,
        id
      );
    }
    await audit(tx, actor.user, {
      companyId: job.companyId,
      action: "job.close-requested",
      targetType: "job",
      targetId: id,
      summary: `Asked to close the job "${job.title}" (${confirmed} of ${job.vacancies} confirmed).`,
    });
  });
  return loadJob(id);
}

/** DELETE /api/jobs/:id/close-request — the owner changes their mind. */
export async function cancelJobCloseRequest(actor: Actor, id: string): Promise<ApiJob> {
  const job = await ownJob(actor, id, "Only the job's owner can do this.");
  await prisma.$transaction(async (tx) => {
    const changed = await tx.job.updateMany({
      where: { id, status: "closing", postedByRecruiterId: actor.id },
      data: { status: "published", closeRequestedAt: null },
    });
    if (changed.count !== 1) throw new HttpError(409, "This job has no pending close request.", "Refresh the page.");
    for (const adminId of await companyAdminIds(tx, job.companyId)) {
      await notify(
        tx,
        adminId,
        "close-cancelled",
        `${actor.user.name} withdrew the request to close "${job.title}". It is open again.`,
        `/admin/jobs/${id}`,
        id
      );
    }
    await audit(tx, actor.user, {
      companyId: job.companyId,
      action: "job.close-withdrawn",
      targetType: "job",
      targetId: id,
      summary: `Withdrew the request to close the job "${job.title}".`,
    });
  });
  return loadJob(id);
}

/**
 * PATCH /api/admin/jobs/:id/close — the company admin's FINAL close.
 * Every applicant still in an open stage is rejected ("position closed") and
 * notified. If the job is over capacity, `choice` is mandatory: keep everyone,
 * or keep exactly `vacancies` confirmed candidates (the rest are rejected and
 * notified). The owner recruiter is notified of the closure.
 */
export async function finalizeJobClose(actor: Actor, id: string, body: JobCloseBody): Promise<ApiJob> {
  await companyJob(actor, id);
  await prisma.$transaction(async (tx) => {
    await lockJob(tx, id);
    const job = await tx.job.findUniqueOrThrow({ where: { id } });
    if (job.status === "draft") {
      throw new HttpError(409, "A draft job can't be closed.", "It isn't visible to candidates yet.");
    }
    // Two closes at once: the second one finds the job closed and changes nothing.
    if (job.status === "closed") throw new HttpError(409, "This job is already closed.", "Refresh the page.");

    const apps = await tx.application.findMany({
      where: { jobId: id },
      select: { id: true, stageId: true, outcome: true, candidateId: true },
    });
    const result = planFinalClose(
      { vacancies: job.vacancies, status: enums.jobStatus.fromDb(job.status) },
      apps.map((a) => ({ id: a.id, stageId: stageIdOf(a) })),
      body.choice
    );
    if (!result.ok) throw new HttpError(400, result.reason, "Make a choice and confirm again.");
    const { plan } = result;

    const reject = async (appIds: string[], reason: string, message: string) => {
      if (appIds.length === 0) return;
      const rows = apps.filter((a) => appIds.includes(a.id));
      await tx.application.updateMany({
        where: { id: { in: appIds } },
        data: { stageId: null, outcome: "rejected", rejectionReason: reason },
      });
      await tx.stageEvent.createMany({
        data: rows.map((a) => ({
          id: newId("stageEvent"),
          applicationId: a.id,
          stageId: "rejected",
          stageName: "Rejected",
          kind: "rejected" as const,
          label: "Application closed",
        })),
      });
      await notifyMany(
        tx,
        rows.map((a) => ({
          userId: a.candidateId,
          kind: "job-closed" as const,
          message,
          href: `/app/applications/${a.id}`,
          jobId: id,
        }))
      );
    };
    await reject(
      plan.rejectOpen,
      "This position has been closed.",
      `The position "${job.title}" has been closed, so your application was not taken forward.`
    );
    await reject(
      plan.rejectConfirmed,
      "The position has been filled.",
      `The position "${job.title}" has been filled. Thank you for your time — your application was not taken forward.`
    );

    await tx.job.update({ where: { id }, data: { status: "closed", closedAt: new Date(), closeRequestedAt: null } });

    const rejected = plan.rejectOpen.length + plan.rejectConfirmed.length;
    // The closing report (B15): where everyone still in the pipeline stood — counts only.
    const stages = await tx.pipelineStage.findMany({ where: { jobId: id }, orderBy: { order: "asc" }, select: { id: true, name: true } });
    await emailJobClosed(tx, job, actor.user, await companyAdminIds(tx, job.companyId), {
      selected: plan.keep.length,
      toldAtClose: rejected,
      atClose: stages.map((s) => ({ label: s.name, value: apps.filter((a) => a.stageId === s.id).length })),
    });
    await notify(
      tx,
      job.postedByRecruiterId,
      "job-closed",
      `${actor.user.name} closed "${job.title}". ${plan.keep.length} confirmed, ${plural(rejected, "applicant")} notified.`,
      `/recruiter/jobs/${id}/board`,
      id
    );
    // Counts only — the audit log never holds candidate data.
    await audit(tx, actor.user, {
      companyId: job.companyId,
      action: "job.closed",
      targetType: "job",
      targetId: id,
      summary: `Closed the job "${job.title}": ${plan.keep.length} confirmed, ${plural(rejected, "applicant")} rejected.`,
    });
  }, LONG_TX);
  // The imported exam files go with the close; the results stay (owner decision 2026-10-04).
  deleteExamFilesLater(id);
  return loadJob(id);
}

// ------------------------------------------------------------ admin views ---

/** A job plus the numbers the admin oversight screens need. */
export interface JobOverview extends ApiJob {
  ownerName: string;
  applicants: number;
  capacity: CapacityState;
}

const overviewInclude = { ...jobInclude, postedBy: { select: { name: true } } } as const;
type OverviewRow = JobRow & { postedBy: { name: string } };

/** Applicants and confirmed hires of each job, counted in the database. */
async function overviews(rows: OverviewRow[]): Promise<JobOverview[]> {
  const byStage = rows.length
    ? await prisma.application.groupBy({
        by: ["jobId", "stageId"],
        where: { jobId: { in: rows.map((j) => j.id) } },
        _count: { _all: true },
      })
    : [];
  const applicants = new Map<string, number>();
  const confirmed = new Map<string, number>();
  for (const row of byStage) {
    applicants.set(row.jobId, (applicants.get(row.jobId) ?? 0) + row._count._all);
    if (row.stageId === FINAL_STAGE_ID) confirmed.set(row.jobId, row._count._all);
  }
  return rows.map((j) => ({
    ...toApiJob(j),
    ownerName: j.postedBy.name,
    applicants: applicants.get(j.id) ?? 0,
    capacity: capacity(j, Array.from({ length: confirmed.get(j.id) ?? 0 }, () => FINAL_STAGE_ID)),
  }));
}

/** GET /api/admin/jobs — every job of the admin's company, any status; the
 *  ones waiting on the admin first. */
export async function listCompanyJobs(actor: Actor, query: AdminJobsQuery): Promise<JobOverview[]> {
  const q = query.q ?? "";
  const rows = await prisma.job.findMany({
    where: {
      companyId: companyIdOf(actor),
      ...(query.status && query.status !== "all" ? { status: query.status } : {}),
      ...(query.ownerId && query.ownerId !== "all" ? { postedByRecruiterId: query.ownerId } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" as const } },
              { location: { contains: q, mode: "insensitive" as const } },
              { postedBy: { name: { contains: q, mode: "insensitive" as const } } },
            ],
          }
        : {}),
    },
    include: overviewInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const waiting = (j: OverviewRow) => (j.status === "closing" ? 0 : 1);
  return overviews([...rows].sort((a, b) => waiting(a) - waiting(b)));
}

/** GET /api/admin/jobs/:id — only a job of the admin's own company. */
export async function getJobOverview(actor: Actor, id: string): Promise<JobOverview> {
  const job = await prisma.job.findUnique({ where: { id }, include: overviewInclude });
  if (!job || job.companyId !== companyIdOf(actor)) throw jobNotFound();
  return (await overviews([job]))[0]!;
}
