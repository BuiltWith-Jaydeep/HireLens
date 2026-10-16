// The fake server's jobs: the in-app mock body of lib/api/jobs.ts, which moved
// to HTTP in phases.md B10. The MSW handlers call these with the fake
// session's user as the actor; the real rules live in
// server/src/services/jobs.ts and are tested there with Supertest.
//
// Closing is two-step and manual (owner requests → the company's admin
// finalizes). Only the owner recruiter edits a job, and a job waiting for its
// close is locked. Every admin read and the final close are limited to the
// admin's own company; the public board shows only ACTIVE companies'
// published jobs, one page at a time.

import type { Job, JobInput, PublicJob, Role, StageMoves } from "@shared/types";
import { REJECTED_STAGE_ID } from "@shared/types";
import {
  capacity,
  isOpenKind,
  occupiedRemovedStages,
  planFinalClose,
  sorted,
  stageInfo,
  validatePipeline,
  type CloseChoice,
} from "@shared/pipeline";
import { didYouMean } from "@shared/suggest";
import { jobSchema } from "@shared/validation/jobSchema";
import { JOBS_PAGE_SIZE } from "@shared/validation/jobs";
import { ApiError } from "../../lib/api/client";
import type { AdminJobFilters, JobFilters, JobOverview, JobPage } from "../../lib/api/jobs";
import {
  audit,
  capacityOf,
  companyAdmins,
  examResultCounts,
  findCompany,
  jobApps,
  moveRecord,
  notify,
  requireAdmin,
  requireCompanyMember,
  syncCapacity,
  userName,
} from "./internal";
import { clone, db, nextId } from "./store";

const notFound = () =>
  new ApiError("We couldn't find that job — it may have been removed.", 404, "Go back to the job list.");

export function findJob(id: string): Job {
  const job = db.jobs.find((j) => j.id === id);
  if (!job) throw notFound();
  return job;
}

/** A job anyone may see on the board: published, by an ACTIVE company. */
function isPublic(j: Job): boolean {
  return j.status === "published" && findCompany(j.companyId)?.status === "active";
}

// ------------------------------------------------------------------ reads ---

/** GET /api/jobs — one page of the public board, newest first. */
function publicJob(job: Job): PublicJob {
  const copy: Partial<Job> = { ...job };
  delete copy.postedByRecruiterId;
  delete copy.closeRequestedAt;
  delete copy.capacityNotifiedAt;
  return copy as PublicJob;
}

export function fakeGetJobs(filters: JobFilters = {}): JobPage {
  const q = filters.q?.trim().toLowerCase() ?? "";
  const loc = filters.location?.trim().toLowerCase() ?? "";
  const type = filters.type && filters.type !== "all" ? filters.type : null;
  const page = Math.max(1, Number(filters.page) || 1);

  const rows = db.jobs
    .filter(isPublic)
    .filter((j) => (q ? `${j.title} ${j.company} ${j.location} ${j.description}`.toLowerCase().includes(q) : true))
    .filter((j) => (loc ? j.location.toLowerCase().includes(loc) : true))
    .filter((j) => (type ? j.type === type : true))
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));

  const suggestion =
    rows.length === 0 && q
      ? didYouMean(q, db.jobs.filter(isPublic).map((j) => `${j.title} ${j.location} ${j.company}`))
      : null;
  return clone({
    // Like the server (audit GB-016): the board never shows who owns a job.
    items: rows
      .slice((page - 1) * JOBS_PAGE_SIZE, page * JOBS_PAGE_SIZE)
      .map(publicJob),
    total: rows.length,
    page,
    pageSize: JOBS_PAGE_SIZE,
    suggestion,
  });
}

/** GET /api/jobs/locations */
export function fakeGetJobLocations(): string[] {
  return [...new Set(db.jobs.filter(isPublic).map((j) => j.location))].sort();
}

/** Is this user inside the job's company (its admin, or any of its recruiters)? */
function memberOf(job: Job, viewerId: string | null): { id: string; role: Role } | null {
  const u = viewerId ? db.users.find((x) => x.id === viewerId) : undefined;
  return u && (u.role === "admin" || u.role === "recruiter") && u.companyId === job.companyId ? u : null;
}

/** GET /api/jobs/:id — a DRAFT only for its owner or its company's admin; a
 *  job of a company that isn't active only for its own people. */
export function fakeGetJob(viewerId: string | null, id: string): Job {
  const job = findJob(id);
  const member = memberOf(job, viewerId);
  if (job.status === "draft" && !(member && (member.role === "admin" || member.id === job.postedByRecruiterId))) {
    throw notFound();
  }
  if (findCompany(job.companyId)?.status !== "active" && !member) throw notFound();
  return clone(job);
}

/** GET /api/jobs/mine */
export function fakeGetMyJobs(actorId: string): Job[] {
  requireCompanyMember(actorId);
  return clone(
    db.jobs.filter((j) => j.postedByRecruiterId === actorId).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
  );
}

// ----------------------------------------------------------- create / edit ---

function assertPipeline(pipeline: JobInput["pipeline"]) {
  const issues = validatePipeline(pipeline);
  if (issues.length) {
    throw new ApiError(`The hiring pipeline isn't valid: ${issues[0].message}`, 400, "Fix the highlighted stage and save again.");
  }
}

/** A job candidates can see must pass the whole form (a draft needs only its title). */
function assertPublishable(job: Job) {
  const parsed = jobSchema.safeParse(job);
  if (!parsed.success) throw new ApiError(parsed.error.issues[0].message, 400, "Fill in the rest of the job form, then publish.");
}

/** POST /api/jobs — the job belongs to the recruiter's company (S12). */
export function fakeCreateJob(actorId: string, input: JobInput): Job {
  const { user, company } = requireCompanyMember(actorId);
  if (user.role !== "recruiter") {
    throw new ApiError("Only recruiters post jobs.", 403, "Ask one of your recruiters to post it.");
  }
  assertPipeline(input.pipeline);

  const job: Job = {
    id: nextId("job"),
    title: input.title.trim(),
    description: input.description,
    responsibilities: input.responsibilities,
    requirements: input.requirements,
    companyId: company.id,
    company: company.name,
    location: input.location,
    type: input.type,
    salaryMin: input.salaryMin,
    salaryMax: input.salaryMax,
    vacancies: input.vacancies,
    pipeline: sorted(input.pipeline).map((s, order) => ({ ...s, name: s.name.trim(), order })),
    status: input.status,
    postedByRecruiterId: actorId,
    createdAt: new Date().toISOString(),
  };
  if (job.status === "published") assertPublishable(job);
  db.jobs.unshift(job);
  if (job.status === "published") auditJob(user, job, "job.published", `Published the job "${job.title}".`);
  return clone(job);
}

function auditJob(actor: Parameters<typeof audit>[0], job: Job, action: Parameters<typeof audit>[1]["action"], summary: string) {
  audit(actor, { companyId: job.companyId, action, targetType: "job", targetId: job.id, summary });
}

/** The job, if the actor is the recruiter who owns it (another company's job
 *  is the 404 of a missing one). */
function ownJob(actorId: string, id: string, refusal: string): { job: Job; user: ReturnType<typeof requireCompanyMember>["user"] } {
  const { user, company } = requireCompanyMember(actorId);
  const job = findJob(id);
  if (job.companyId !== company.id) throw notFound();
  if (user.role !== "recruiter" || job.postedByRecruiterId !== actorId) {
    throw new ApiError(refusal, 403, "Ask the owner or an admin.");
  }
  return { job, user };
}

/** PATCH /api/jobs/:id — the owner recruiter only (see the server's notes). */
export function fakeUpdateJob(actorId: string, id: string, input: Partial<JobInput>, stageMoves: StageMoves = {}): Job {
  const { job, user } = ownJob(actorId, id, "Only the job's owner can edit it.");
  if (job.status === "closed") {
    throw new ApiError("This job is closed, so it can't be edited.", 409, "Post a new job instead.");
  }
  if (job.status === "closing") {
    throw new ApiError(
      "This job is waiting for its close, so it can't be edited.",
      409,
      "Withdraw the close request first, then edit the job."
    );
  }

  // Everything is checked on a copy first: a refused save changes nothing.
  const draft: Job = clone(job);
  let moves: { stageId: string; name: string; target: string }[] = [];
  if (input.pipeline) {
    assertPipeline(input.pipeline);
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
    const occupied = occupiedRemovedStages(job.pipeline, next, jobApps(job.id).map((a) => a.stageId));
    for (const removed of occupied) {
      const target = stageMoves[removed.stageId];
      const targetKind = target && next.some((s) => s.id === target) ? stageInfo(next, target).kind : null;
      if (!target || !targetKind || !isOpenKind(targetKind)) {
        throw new ApiError(
          `"${removed.name}" still has ${removed.count} candidate${removed.count === 1 ? "" : "s"}. Choose an open stage to move them to before removing it.`,
          409,
          "Pick a destination stage and save again."
        );
      }
    }
    draft.pipeline = next;
    moves = occupied.map((r) => ({ stageId: r.stageId, name: r.name, target: stageMoves[r.stageId] }));
  }

  const rest: Partial<JobInput> = { ...input };
  delete rest.pipeline;
  delete rest.status;
  // The company comes from the company record, never from the form (S12).
  delete rest.company;
  Object.assign(draft, rest);
  if (rest.title) draft.title = rest.title.trim();
  // Only a draft can change status here (the Publish button).
  const publishing = job.status === "draft" && input.status === "published";
  if (publishing) draft.status = "published";
  if (draft.status === "published") assertPublishable(draft);

  Object.assign(job, draft);
  for (const move of moves) {
    for (const app of jobApps(job.id).filter((a) => a.stageId === move.stageId)) {
      const info = moveRecord(app, job, move.target, `Moved to ${stageInfo(job.pipeline, move.target).name} (stage "${move.name}" was removed)`);
      notify(app.candidateId, "stage-change", `Your application for "${job.title}" moved to ${info.name}.`, {
        href: `/app/applications/${app.id}`,
        jobId: job.id,
      });
    }
  }
  if (publishing) auditJob(user, job, "job.published", `Published the job "${job.title}".`);
  syncCapacity(job);
  return clone(job);
}

// ------------------------------------------------------------------ close ---

/** PATCH /api/jobs/:id/close-request — the owner asks to close. */
export function fakeRequestJobClose(actorId: string, id: string): Job {
  const { job, user } = ownJob(actorId, id, "Only the job's owner can close it.");
  if (job.status !== "published") {
    throw new ApiError("Only a published job can be closed.", 409, "Refresh the page.");
  }
  job.status = "closing";
  job.closeRequestedAt = new Date().toISOString();

  const cap = capacityOf(job);
  for (const admin of companyAdmins(job.companyId)) {
    notify(
      admin.id,
      "close-requested",
      `${user.name} asked to close "${job.title}" — ${cap.confirmed} of ${cap.vacancies} confirmed. Review it and finalize the close.`,
      { href: `/admin/jobs/${job.id}`, jobId: job.id }
    );
  }
  auditJob(user, job, "job.close-requested", `Asked to close the job "${job.title}" (${cap.confirmed} of ${cap.vacancies} confirmed).`);
  return clone(job);
}

/** DELETE /api/jobs/:id/close-request — the owner changes their mind. */
export function fakeCancelJobCloseRequest(actorId: string, id: string): Job {
  const { job, user } = ownJob(actorId, id, "Only the job's owner can do this.");
  if (job.status !== "closing") {
    throw new ApiError("This job has no pending close request.", 409, "Refresh the page.");
  }
  job.status = "published";
  job.closeRequestedAt = null;
  for (const admin of companyAdmins(job.companyId)) {
    notify(admin.id, "close-cancelled", `${user.name} withdrew the request to close "${job.title}". It is open again.`, {
      href: `/admin/jobs/${job.id}`,
      jobId: job.id,
    });
  }
  auditJob(user, job, "job.close-withdrawn", `Withdrew the request to close the job "${job.title}".`);
  return clone(job);
}

/** PATCH /api/admin/jobs/:id/close — the company admin's FINAL close. */
export function fakeFinalizeJobClose(actorId: string, id: string, choice: CloseChoice | null): Job {
  const { admin, company } = requireAdmin(actorId);
  const job = findJob(id);
  if (job.companyId !== company.id) throw notFound();
  if (job.status === "draft") {
    throw new ApiError("A draft job can't be closed.", 409, "It isn't visible to candidates yet.");
  }
  if (job.status === "closed") throw new ApiError("This job is already closed.", 409, "Refresh the page.");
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

  const rejected = plan.rejectOpen.length + plan.rejectConfirmed.length;
  notify(
    job.postedByRecruiterId,
    "job-closed",
    `${admin.name} closed "${job.title}". ${plan.keep.length} confirmed, ${rejected} applicant${rejected === 1 ? "" : "s"} notified.`,
    { href: `/recruiter/jobs/${job.id}/board`, jobId: job.id }
  );
  auditJob(
    admin,
    job,
    "job.closed",
    `Closed the job "${job.title}": ${plan.keep.length} confirmed, ${rejected} applicant${rejected === 1 ? "" : "s"} rejected.`
  );
  return clone(job);
}

// ------------------------------------------------------------ admin views ---

function overview(job: Job): JobOverview {
  const apps = jobApps(job.id);
  return clone({
    ...job,
    ownerName: userName(job.postedByRecruiterId),
    applicants: apps.length,
    capacity: capacity(job, apps.map((a) => a.stageId)),
  });
}

/** GET /api/admin/jobs — every job of the admin's company, any status. */
export function fakeGetAllJobs(actorId: string, filters: AdminJobFilters = {}): JobOverview[] {
  const { company } = requireAdmin(actorId);
  const q = filters.q?.trim().toLowerCase() ?? "";
  return db.jobs
    .filter((j) => j.companyId === company.id)
    .filter((j) => (filters.status && filters.status !== "all" ? j.status === filters.status : true))
    .filter((j) => (filters.ownerId && filters.ownerId !== "all" ? j.postedByRecruiterId === filters.ownerId : true))
    .filter((j) => (q ? `${j.title} ${j.location} ${userName(j.postedByRecruiterId)}`.toLowerCase().includes(q) : true))
    .sort((a, b) => {
      // Jobs waiting on the admin come first.
      const w = (j: Job) => (j.status === "closing" ? 0 : 1);
      return w(a) - w(b) || +new Date(b.createdAt) - +new Date(a.createdAt);
    })
    .map(overview);
}

/** GET /api/admin/jobs/:id — only a job of the admin's own company. */
export function fakeGetJobOverview(actorId: string, id: string): JobOverview {
  const { company } = requireAdmin(actorId);
  const job = findJob(id);
  if (job.companyId !== company.id) throw notFound();
  return overview(job);
}
