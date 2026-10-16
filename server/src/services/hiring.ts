// What the jobs, applications and evaluations services share (phases.md B10 +
// B11) — the server side of the mock's internal.ts helpers: a job as the API
// returns it, the row lock that keeps a job's changes in order, a move with
// its timeline row, and the once-per-crossing capacity notice.
import { capacity, capacityMessage, capacityNoticeAction, stageInfo, FINAL_STAGE_ID } from "@shared/pipeline.js";
import type { ExamConfig, Job as ApiJob, OutcomeStageId, PipelineStage as ApiStage, PublicJob, StageInfo } from "@shared/types/index.js";
import type { Job, PipelineStage } from "../generated/prisma/client.js";
import type { Db } from "../lib/accounts.js";
import { enums } from "../lib/enums.js";
import { newId } from "../lib/ids.js";
import { notify } from "../lib/notify.js";
import { emailCapacityReached } from "./eventEmails.js";

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export const OUTCOMES: readonly string[] = ["rejected", "withdrawn", "declined"];

export const jobInclude = { stages: true, company: { select: { name: true, status: true } } } as const;
export type JobRow = Job & { stages: PipelineStage[]; company: { name: string; status: string } };

/** A job's stages as the API spells them: `type` and `exam` only on exam stages. */
export function toPipeline(stages: PipelineStage[]): ApiStage[] {
  return [...stages]
    .sort((a, b) => a.order - b.order)
    .map((s) => {
      const stage: ApiStage = { id: s.id, name: s.name, order: s.order };
      if (s.type === "exam") {
        stage.type = "exam";
        if (s.exam) stage.exam = s.exam as unknown as ExamConfig;
      }
      return stage;
    });
}

export function toApiJob(j: JobRow): ApiJob {
  return {
    id: j.id,
    title: j.title,
    description: j.description,
    responsibilities: j.responsibilities,
    requirements: j.requirements,
    companyId: j.companyId,
    // The display name comes from the company row — never stored on the job (S12).
    company: j.company.name,
    location: j.location,
    type: enums.jobType.fromDb(j.type),
    salaryMin: j.salaryMin,
    salaryMax: j.salaryMax,
    vacancies: j.vacancies,
    pipeline: toPipeline(j.stages),
    status: enums.jobStatus.fromDb(j.status),
    postedByRecruiterId: j.postedByRecruiterId,
    createdAt: j.createdAt.toISOString(),
    closeRequestedAt: iso(j.closeRequestedAt),
    closedAt: iso(j.closedAt),
    capacityNotifiedAt: iso(j.capacityNotifiedAt),
  };
}

/** A job as the public board, a guest, a candidate or another company sees it. */
export type { PublicJob };

export function toPublicJob(j: JobRow): PublicJob {
  const { postedByRecruiterId: _owner, closeRequestedAt: _asked, capacityNotifiedAt: _notified, ...rest } = toApiJob(j);
  return rest;
}

/**
 * Hold the job's row until the transaction ends. Every change to a job, its
 * pipeline or one of its applications takes this first, so an edit, a move
 * and a close of the same job happen one after another — never interleaved.
 */
export async function lockJob(tx: Db, jobId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "Job" WHERE "id" = ${jobId} FOR UPDATE`;
}

/** The same, shared: many candidates may apply at once, but not during a close. */
export async function lockJobShared(tx: Db, jobId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "Job" WHERE "id" = ${jobId} FOR SHARE`;
}

/** The company's admin who can act (one per company by rule; a list so callers
 *  never assume). Other companies' admins never hear about this company's jobs. */
export async function companyAdminIds(tx: Db, companyId: string): Promise<string[]> {
  const rows = await tx.user.findMany({
    where: { role: "admin", companyId, status: "active", deletedAt: null },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

/** The id the API shows for where an application sits: its stage or its outcome. */
export const stageIdOf = (a: { stageId: string | null; outcome: string | null }): string => a.outcome ?? a.stageId ?? "";

const MOVE_LABEL: Partial<Record<StageInfo["kind"], string>> = {
  rejected: "Application closed",
  withdrawn: "Application withdrawn",
  declined: "Offer declined",
};

/** Move one application to a stage of its job or to an outcome, and add the
 *  timeline row. Returns the stage's display info. */
export async function moveApplication(
  tx: Db,
  applicationId: string,
  pipeline: ApiStage[],
  toId: string,
  opts: { label?: string; rejectionReason?: string; declineReason?: string | null } = {}
): Promise<StageInfo> {
  const info = stageInfo(pipeline, toId);
  const outcome = OUTCOMES.includes(toId);
  await tx.application.update({
    where: { id: applicationId },
    data: {
      stageId: outcome ? null : toId,
      outcome: outcome ? enums.applicationOutcome.toDb(toId as OutcomeStageId) : null,
      ...(opts.rejectionReason !== undefined ? { rejectionReason: opts.rejectionReason } : {}),
      ...(opts.declineReason !== undefined ? { declineReason: opts.declineReason } : {}),
    },
  });
  await tx.stageEvent.create({
    data: {
      id: newId("stageEvent"),
      applicationId,
      stageId: toId,
      stageName: info.name,
      kind: enums.stageKind.toDb(info.kind),
      label: opts.label ?? MOVE_LABEL[info.kind] ?? `Moved to ${info.name}`,
    },
  });
  return info;
}

/**
 * Re-evaluate a job's capacity after anything that changes its confirmed count
 * or its vacancies. Reaching the vacancies NEVER changes the job's status — it
 * only tells the owner and the company's admin, once per crossing. Call it
 * with the job's row locked.
 */
export async function syncCapacity(tx: Db, jobId: string): Promise<void> {
  const job = await tx.job.findUniqueOrThrow({ where: { id: jobId } });
  if (job.status === "closed" || job.status === "draft") return;
  const confirmed = await tx.application.count({ where: { jobId, stageId: FINAL_STAGE_ID } });
  const state = capacity(job, Array.from({ length: confirmed }, () => FINAL_STAGE_ID));
  const action = capacityNoticeAction({ capacityNotifiedAt: iso(job.capacityNotifiedAt) }, state);

  if (action === "reset") {
    await tx.job.update({ where: { id: jobId }, data: { capacityNotifiedAt: null } });
    return;
  }
  if (action !== "notify") return;

  await tx.job.update({ where: { id: jobId }, data: { capacityNotifiedAt: new Date() } });
  const message = capacityMessage(job.title, state);
  await notify(tx, job.postedByRecruiterId, "capacity-reached", message, `/recruiter/jobs/${job.id}/board`, job.id);
  const adminIds = await companyAdminIds(tx, job.companyId);
  for (const adminId of adminIds) {
    await notify(tx, adminId, "capacity-reached", message, `/admin/jobs/${job.id}`, job.id);
  }
  const owner = await tx.user.findUnique({ where: { id: job.postedByRecruiterId }, select: { name: true } });
  await emailCapacityReached(tx, adminIds, job, owner?.name ?? "—", confirmed);
}
