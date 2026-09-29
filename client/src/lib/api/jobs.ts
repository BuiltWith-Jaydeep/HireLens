// Job endpoints. One function per future REST endpoint.
// TODO(backend): swap each body for fetch(`${import.meta.env.VITE_API_URL}/...`).
// Signatures stay identical, so no page component changes (architecture.md §3).
//
// Closing is a deliberate two-step, manual decision — reaching the vacancies
// never closes a job:
//   1. the owner recruiter REQUESTS the close  → status "closing"
//      (hidden from the board, no new applications, pipeline still workable)
//   2. an admin FINALIZES it                   → status "closed"
//      (open applicants are rejected; if over capacity the admin decides who
//      stays). An admin may also close any published job directly.

import type { Job, JobInput, JobStatus, JobType, Role, StageMoves } from "../../types";
import { REJECTED_STAGE_ID } from "../../types";
import {
  capacity,
  isOpenKind,
  occupiedRemovedStages,
  planFinalClose,
  sorted,
  stageInfo,
  validatePipeline,
  type CapacityState,
  type CloseChoice,
} from "../pipeline";
import { ApiError, clone, latency, maybeFail, nextId } from "./client";
import {
  activeAdmins,
  capacityOf,
  examResultCounts,
  jobApps,
  moveRecord,
  notify,
  syncCapacity,
  userName,
} from "./internal";
import { db } from "./store";

export interface JobFilters {
  /** Free-text match over title, company and location. */
  q?: string;
  location?: string;
  type?: JobType | "all";
}

/** GET /api/jobs — public list; only PUBLISHED jobs are ever returned. */
export async function getJobs(filters: JobFilters = {}): Promise<Job[]> {
  await latency();
  maybeFail("load the job list", "Retry in a moment.");

  const q = filters.q?.trim().toLowerCase() ?? "";
  const loc = filters.location?.trim().toLowerCase() ?? "";
  const type = filters.type && filters.type !== "all" ? filters.type : null;

  const rows = db.jobs
    .filter((j) => j.status === "published")
    .filter((j) =>
      q
        ? `${j.title} ${j.company} ${j.location} ${j.description}`
            .toLowerCase()
            .includes(q)
        : true
    )
    .filter((j) => (loc ? j.location.toLowerCase().includes(loc) : true))
    .filter((j) => (type ? j.type === type : true))
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));

  return clone(rows);
}

/** GET /api/jobs/:id — published, closing and closed jobs for anyone; a
 *  DRAFT only for its owner or an admin (anyone else gets the same 404 as a
 *  missing id, so unpublished postings can't be read by URL). */
export async function getJob(
  id: string,
  viewer?: { id: string; role: Role } | null
): Promise<Job> {
  await latency();
  maybeFail("load this job", "Retry in a moment.");
  const job = findJob(id);
  if (job.status === "draft" && viewer?.role !== "admin" && viewer?.id !== job.postedByRecruiterId) {
    throw notFound();
  }
  return clone(job);
}

/** GET /api/recruiters/:id/jobs — a recruiter's own postings (all statuses). */
export async function getRecruiterJobs(recruiterId: string): Promise<Job[]> {
  await latency();
  maybeFail("load your jobs", "Retry in a moment.");

  const rows = db.jobs
    .filter((j) => j.postedByRecruiterId === recruiterId)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  return clone(rows);
}

/** The distinct locations across published jobs — powers the filter dropdown. */
export async function getJobLocations(): Promise<string[]> {
  await latency(120, 240);
  const set = new Set(
    db.jobs.filter((j) => j.status === "published").map((j) => j.location)
  );
  return [...set].sort();
}

// ----------------------------------------------------------- create/edit ---

function assertPipeline(input: Pick<JobInput, "pipeline">) {
  const issues = validatePipeline(input.pipeline);
  if (issues.length) {
    throw new ApiError(
      `The hiring pipeline isn't valid: ${issues[0].message}`,
      400,
      "Fix the highlighted stage and save again."
    );
  }
}

/** POST /api/jobs — Save as draft or Publish. */
export async function createJob(
  input: JobInput,
  recruiterId: string
): Promise<Job> {
  await latency(420, 760);
  maybeFail("save this job", "Your changes were not lost — try saving again.");
  assertPipeline(input);

  const job: Job = {
    id: nextId("job"),
    title: input.title.trim(),
    description: input.description,
    responsibilities: input.responsibilities,
    requirements: input.requirements,
    company: input.company,
    location: input.location,
    type: input.type,
    salaryMin: input.salaryMin,
    salaryMax: input.salaryMax,
    vacancies: input.vacancies,
    pipeline: sorted(input.pipeline).map((s, order) => ({ ...s, name: s.name.trim(), order })),
    status: input.status,
    postedByRecruiterId: recruiterId,
    createdAt: new Date().toISOString(),
  };
  db.jobs.unshift(job);
  return clone(job);
}

/**
 * PATCH /api/jobs/:id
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
export async function updateJob(
  id: string,
  input: Partial<JobInput>,
  stageMoves: StageMoves = {}
): Promise<Job> {
  await latency(420, 760);
  maybeFail("save this job", "Your changes were not lost — try saving again.");

  const job = findJob(id);
  if (job.status === "closed") {
    throw new ApiError(
      "This job is closed, so it can't be edited.",
      409,
      "Post a new job instead."
    );
  }

  if (input.pipeline) {
    assertPipeline({ pipeline: input.pipeline });
    const next = sorted(input.pipeline).map((s, order) => ({ ...s, name: s.name.trim(), order }));
    const counts = examResultCounts(job.id);
    for (const old of job.pipeline) {
      if (!counts[old.id]) continue;
      const kept = next.find((s) => s.id === old.id);
      if (!kept || kept.type !== "exam") {
        throw new ApiError(
          `"${old.name}" already has ${counts[old.id]} imported exam result${counts[old.id] === 1 ? "" : "s"}, so it can't be ${kept ? "changed to a normal stage" : "removed"}.`,
          409,
          "Keep it as an exam stage."
        );
      }
    }
    const apps = jobApps(job.id);
    const occupied = occupiedRemovedStages(job.pipeline, next, apps.map((a) => a.stageId));

    for (const removed of occupied) {
      const target = stageMoves[removed.stageId];
      const targetKind = target ? stageInfo(next, target).kind : null;
      if (!target || !next.some((s) => s.id === target) || !targetKind || !isOpenKind(targetKind)) {
        throw new ApiError(
          `"${removed.name}" still has ${removed.count} candidate${removed.count === 1 ? "" : "s"}. Choose an open stage to move them to before removing it.`,
          409,
          "Pick a destination stage and save again."
        );
      }
    }

    job.pipeline = next;
    for (const removed of occupied) {
      const target = stageMoves[removed.stageId];
      for (const app of apps.filter((a) => a.stageId === removed.stageId)) {
        const info = moveRecord(
          app,
          job,
          target,
          `Moved to ${stageInfo(next, target).name} (stage "${removed.name}" was removed)`
        );
        notify(
          app.candidateId,
          "stage-change",
          `Your application for "${job.title}" moved to ${info.name}.`,
          { href: `/app/applications/${app.id}`, jobId: job.id }
        );
      }
    }
  }

  const rest: Partial<JobInput> = { ...input };
  delete rest.pipeline;
  delete rest.status;
  Object.assign(job, rest);
  if (rest.title) job.title = rest.title.trim();
  // Only a draft can change status here (the Publish button). Closing is its
  // own two-step flow below.
  if (input.status && job.status === "draft") job.status = input.status;

  syncCapacity(job);
  return clone(job);
}

// ----------------------------------------------------------------- close ---

/** PATCH /api/jobs/:id/close-request — the owner asks to close. */
export async function requestJobClose(
  id: string,
  recruiterId: string
): Promise<Job> {
  await latency(300, 560);
  maybeFail("request closing this job", "Try again in a moment.");

  const job = findJob(id);
  if (job.postedByRecruiterId !== recruiterId) {
    throw new ApiError("Only the job's owner can close it.", 403, "Ask the owner or an admin.");
  }
  if (job.status !== "published") {
    throw new ApiError("Only a published job can be closed.", 409, "Refresh the page.");
  }

  job.status = "closing";
  job.closeRequestedAt = new Date().toISOString();

  const cap = capacityOf(job);
  for (const admin of activeAdmins()) {
    notify(
      admin.id,
      "close-requested",
      `${userName(recruiterId)} asked to close "${job.title}" — ${cap.confirmed} of ${cap.vacancies} confirmed. Review it and finalize the close.`,
      { href: `/admin/jobs/${job.id}`, jobId: job.id }
    );
  }
  return clone(job);
}

/** DELETE /api/jobs/:id/close-request — the owner changes their mind. */
export async function cancelJobCloseRequest(
  id: string,
  recruiterId: string
): Promise<Job> {
  await latency(300, 560);
  maybeFail("withdraw the close request", "Try again in a moment.");

  const job = findJob(id);
  if (job.postedByRecruiterId !== recruiterId) {
    throw new ApiError("Only the job's owner can do this.", 403, "Ask the owner or an admin.");
  }
  if (job.status !== "closing") {
    throw new ApiError("This job has no pending close request.", 409, "Refresh the page.");
  }

  job.status = "published";
  job.closeRequestedAt = null;
  for (const admin of activeAdmins()) {
    notify(
      admin.id,
      "close-cancelled",
      `${userName(recruiterId)} withdrew the request to close "${job.title}". It is open again.`,
      { href: `/admin/jobs/${job.id}`, jobId: job.id }
    );
  }
  return clone(job);
}

/**
 * PATCH /api/admin/jobs/:id/close — the admin's FINAL close.
 * Every applicant still in an open stage is rejected ("position closed") and
 * notified. If the job is over capacity, `choice` is mandatory: keep everyone,
 * or keep exactly `vacancies` confirmed candidates (the rest are rejected and
 * notified). The owner recruiter is notified of the closure.
 */
export async function finalizeJobClose(
  id: string,
  adminId: string,
  choice: CloseChoice | null
): Promise<Job> {
  await latency(500, 900);
  maybeFail("close this job", "Nothing was changed — try again.");

  const job = findJob(id);
  if (job.status === "draft") {
    throw new ApiError("A draft job can't be closed.", 409, "It isn't visible to candidates yet.");
  }
  const apps = jobApps(job.id);
  const result = planFinalClose(job, apps, choice);
  if (!result.ok) throw new ApiError(result.reason, 400, "Make a choice and confirm again.");

  const { plan } = result;
  const reject = (appIds: string[], reason: string, message: string) => {
    for (const app of apps.filter((a) => appIds.includes(a.id))) {
      moveRecord(app, job, REJECTED_STAGE_ID);
      app.rejectionReason = reason;
      notify(app.candidateId, "job-closed", message.replace("{job}", job.title), {
        href: `/app/applications/${app.id}`,
        jobId: job.id,
      });
    }
  };
  reject(
    plan.rejectOpen,
    "This position has been closed.",
    'The position "{job}" has been closed, so your application was not taken forward.'
  );
  reject(
    plan.rejectConfirmed,
    "The position has been filled.",
    'The position "{job}" has been filled. Thank you for your time — your application was not taken forward.'
  );

  job.status = "closed";
  job.closedAt = new Date().toISOString();
  job.closeRequestedAt = null;

  notify(
    job.postedByRecruiterId,
    "job-closed",
    `${userName(adminId)} closed "${job.title}". ${plan.keep.length} confirmed, ${plan.rejectOpen.length + plan.rejectConfirmed.length} applicant${plan.rejectOpen.length + plan.rejectConfirmed.length === 1 ? "" : "s"} notified.`,
    { href: `/recruiter/jobs/${job.id}/board`, jobId: job.id }
  );
  // TODO(backend): email the closing stats to admins (decided later).
  return clone(job);
}

// ----------------------------------------------------------- admin views ---

/** A job plus the numbers the admin oversight screens need. */
export interface JobOverview extends Job {
  ownerName: string;
  applicants: number;
  capacity: CapacityState;
}

export interface AdminJobFilters {
  q?: string;
  status?: JobStatus | "all";
  ownerId?: string | "all";
}

function overview(job: Job): JobOverview {
  const apps = jobApps(job.id);
  return clone({
    ...job,
    ownerName: userName(job.postedByRecruiterId),
    applicants: apps.length,
    capacity: capacity(job, apps.map((a) => a.stageId)),
  });
}

/** GET /api/admin/jobs — every job in the org, any status. */
export async function getAllJobs(filters: AdminJobFilters = {}): Promise<JobOverview[]> {
  await latency();
  maybeFail("load the jobs", "Retry in a moment.");

  const q = filters.q?.trim().toLowerCase() ?? "";
  return db.jobs
    .filter((j) => (filters.status && filters.status !== "all" ? j.status === filters.status : true))
    .filter((j) => (filters.ownerId && filters.ownerId !== "all" ? j.postedByRecruiterId === filters.ownerId : true))
    .filter((j) =>
      q ? `${j.title} ${j.location} ${userName(j.postedByRecruiterId)}`.toLowerCase().includes(q) : true
    )
    .sort((a, b) => {
      // Jobs waiting on the admin come first.
      const w = (j: Job) => (j.status === "closing" ? 0 : 1);
      return w(a) - w(b) || +new Date(b.createdAt) - +new Date(a.createdAt);
    })
    .map(overview);
}

/** GET /api/admin/jobs/:id */
export async function getJobOverview(id: string): Promise<JobOverview> {
  await latency();
  maybeFail("load this job", "Retry in a moment.");
  return overview(findJob(id));
}

const notFound = () =>
  new ApiError(
    "We couldn't find that job — it may have been removed.",
    404,
    "Go back to the job list."
  );

function findJob(id: string): Job {
  const job = db.jobs.find((j) => j.id === id);
  if (!job) throw notFound();
  return job;
}
