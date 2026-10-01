// Application endpoints — the core record (prd.md §5 module 3).
// The Kanban board is just getApplications(jobId) grouped by stage; every
// application's stage belongs to its own job's pipeline.

import type { Application, ApplicationRecord, Job } from "@shared/types";
import { DECLINED_STAGE_ID, WITHDRAWN_STAGE_ID } from "@shared/types";
import { checkMove, isOpenKind, stageInfo, APPLIED_STAGE_ID } from "@shared/pipeline";
import { scoreJobMatch } from "@shared/scoring";
import { ApiError, latency, maybeFail, nextId } from "./client";
import {
  companyAdmins,
  findCompany,
  moveRecord,
  notify,
  syncCapacity,
  toApplication,
  toCandidateApplication,
} from "./internal";
import { db } from "./store";

/** GET /api/jobs/:jobId/applications — recruiter/admin view (Kanban source).
 *  Only this job's applications are ever returned. With a `viewer` (the
 *  hooks always pass the signed-in user), only the job's owner recruiter or
 *  its company's admin may read them — anyone else gets a 404. */
export async function getApplications(
  jobId: string,
  viewer?: { id: string } | null
): Promise<Application[]> {
  await latency();
  maybeFail("load the pipeline", "Retry in a moment.");

  if (viewer) {
    const job = db.jobs.find((j) => j.id === jobId);
    const u = db.users.find((x) => x.id === viewer.id);
    const allowed =
      job &&
      u &&
      ((u.role === "recruiter" && job.postedByRecruiterId === u.id) ||
        (u.role === "admin" && u.companyId === job.companyId));
    if (!allowed) {
      throw new ApiError("We couldn't find that job's pipeline.", 404, "Go back to your jobs.");
    }
  }

  return db.applications
    .filter((a) => a.jobId === jobId)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .map(toApplication);
}

/** GET /api/me/applications — candidate's own applications (no scores). */
export async function getMyApplications(
  candidateId: string
): Promise<Application[]> {
  await latency();
  maybeFail("load your applications", "Retry in a moment.");

  return db.applications
    .filter((a) => a.candidateId === candidateId)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .map(toCandidateApplication);
}

/** GET /api/applications/:id — the candidate's Application Detail.
 *  Only the candidate who owns it can read it; anyone else gets the same 404
 *  as a missing id, so ids can't be probed. */
export async function getApplication(id: string, candidateId: string): Promise<Application> {
  await latency();
  maybeFail("load this application", "Retry in a moment.");

  const app = db.applications.find((a) => a.id === id && a.candidateId === candidateId);
  if (!app) {
    throw new ApiError(
      "We couldn't find that application.",
      404,
      "Go back to your applications."
    );
  }
  return toCandidateApplication(app);
}

/** All applications a recruiter owns, across their jobs (dashboard summary). */
export async function getRecruiterApplications(
  recruiterId: string
): Promise<Application[]> {
  await latency();
  maybeFail("load your applicants", "Retry in a moment.");

  const jobIds = new Set(
    db.jobs.filter((j) => j.postedByRecruiterId === recruiterId).map((j) => j.id)
  );
  return db.applications
    .filter((a) => jobIds.has(a.jobId))
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .map(toApplication);
}

export interface ApplyInput {
  jobId: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  coverNote?: string;
  resumeFileName: string;
  resumeSizeBytes: number;
}

/**
 * POST /api/applications — candidate applies.
 * Enforces one record per (job, candidate) pair and only published jobs.
 * After the application is created the job-match score is computed ONCE
 * (backend: one Gemini call with the job description) and stored on it.
 */
export async function applyToJob(input: ApplyInput): Promise<Application> {
  await latency(500, 900);
  maybeFail("submit your application", "Your file is still attached — try again.");

  const duplicate = db.applications.find(
    (a) => a.jobId === input.jobId && a.candidateId === input.candidateId
  );
  if (duplicate) {
    throw new ApiError(
      "You have already applied to this job.",
      409,
      "Open My Applications to check its status."
    );
  }

  const job = db.jobs.find((j) => j.id === input.jobId);
  if (!job || job.status !== "published" || findCompany(job.companyId)?.status !== "active") {
    throw new ApiError(
      "This job is no longer accepting applications.",
      409,
      "Browse the other open roles."
    );
  }

  const nowIso = new Date().toISOString();
  const applied = stageInfo(job.pipeline, APPLIED_STAGE_ID);
  const record = {
    id: nextId("app"),
    jobId: input.jobId,
    candidateId: input.candidateId,
    jobTitle: job.title,
    company: job.company,
    candidateName: input.candidateName,
    candidateEmail: input.candidateEmail,
    stageId: APPLIED_STAGE_ID,
    rejectionReason: null,
    resume: {
      key: `resumes/${input.candidateId}-${Date.now()}.pdf`,
      fileName: input.resumeFileName,
      sizeBytes: input.resumeSizeBytes,
      uploadedAt: nowIso,
    },
    coverNote: input.coverNote,
    timeline: [
      {
        stageId: APPLIED_STAGE_ID,
        stageName: applied.name,
        kind: applied.kind,
        at: nowIso,
        label: "Application submitted",
      },
    ],
    latestScore: null,
    matchScore: null as number | null,
    matchFeedback: null as string[] | null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  db.applications.unshift(record);

  // Job-match score — computed once, at submission. A scoring failure never
  // blocks the application; the card simply shows "Not scored".
  try {
    const profile = db.profiles.find((p) => p.userId === input.candidateId);
    const match = scoreJobMatch({
      job,
      candidate: {
        headline: profile?.headline,
        skills: profile?.skills,
        coverNote: input.coverNote,
        resumeFileName: input.resumeFileName,
      },
    });
    record.matchScore = match.matchScore;
    record.matchFeedback = match.feedback;
  } catch {
    // leave unscored
  }

  // UML 3.2.3: notify the candidate and the job's recruiter.
  notify(
    input.candidateId,
    "stage-change",
    `Your application for "${job.title}" was received.`,
    { href: `/app/applications/${record.id}`, jobId: job.id }
  );
  notify(
    job.postedByRecruiterId,
    "new-applicant",
    `${input.candidateName} applied to "${job.title}".`,
    { href: `/recruiter/jobs/${job.id}/board`, jobId: job.id }
  );

  return toCandidateApplication(record);
}

/** Longest optional reason accepted when an offer is declined. */
export const DECLINE_REASON_MAX = 300;

/**
 * PATCH /api/applications/:id/stage — the Kanban drag.
 *
 * The same rules the board shows (lib/pipeline.ts checkMove) are enforced
 * here, so a bad drop is refused like the backend will refuse it. This is the
 * pivotal event: it notifies the candidate, alerts admins when a candidate
 * reaches the final stage, and re-checks the job's capacity. It never closes
 * the job.
 *
 * Moving a final-stage card to Declined records that the candidate turned the
 * offer down (the recruiter marks it, e.g. after a call); `reason` is
 * optional and only used for that move.
 */
export async function updateApplicationStage(
  applicationId: string,
  stageId: string,
  opts: { reason?: string } = {}
): Promise<Application> {
  await latency(360, 700);
  maybeFail(
    "move this candidate",
    "The card has been put back — try the move again."
  );

  const app = db.applications.find((a) => a.id === applicationId);
  const job = app && db.jobs.find((j) => j.id === app.jobId);
  if (!app || !job) {
    throw new ApiError(
      "We couldn't find that application — it may have been withdrawn.",
      404,
      "Refresh the board."
    );
  }

  const check = checkMove(job, app.stageId, stageId);
  if (!check.ok) {
    throw new ApiError(check.reason, 400, "The card has been put back.");
  }

  if (stageId === DECLINED_STAGE_ID) {
    recordDecline(app, job, opts.reason, "recruiter");
    return toApplication(app);
  }

  const info = moveRecord(app, job, stageId);
  if (info.kind === "rejected") app.rejectionReason = "Not selected for this role.";

  // Effect 1: in-app notification for the candidate.
  notify(
    app.candidateId,
    "stage-change",
    info.kind === "rejected"
      ? `Your application for "${job.title}" was not taken forward.`
      : `Your application for "${job.title}" moved to ${info.name}.`,
    { href: `/app/applications/${app.id}`, jobId: job.id }
  );
  // Effect 2 (email via Resend) lands in the backend phase.

  // UML: admins are alerted whenever a candidate is hired (final stage).
  if (info.kind === "final") {
    for (const admin of companyAdmins(job.companyId)) {
      notify(
        admin.id,
        "candidate-hired",
        `${app.candidateName} was selected for "${job.title}" (${info.name}).`,
        { href: `/admin/jobs/${job.id}`, jobId: job.id }
      );
    }
  }

  syncCapacity(job);
  return toApplication(app);
}

/**
 * PATCH /api/applications/:id/decline — the candidate turns the offer down.
 * Only from the job's final stage, only while the job isn't closed, and only
 * by the candidate who owns the application. The seat is freed (capacity is
 * re-checked) and the recruiter + admins are notified.
 */
export async function declineOffer(
  id: string,
  candidateId: string,
  reason?: string
): Promise<Application> {
  await latency(320, 600);
  maybeFail("decline this offer", "Try again in a moment.");

  const app = db.applications.find((a) => a.id === id && a.candidateId === candidateId);
  const job = app && db.jobs.find((j) => j.id === app.jobId);
  if (!app || !job) {
    throw new ApiError("We couldn't find that application.", 404, "Refresh the page.");
  }
  const check = checkMove(job, app.stageId, DECLINED_STAGE_ID);
  if (!check.ok) {
    throw new ApiError(
      "This offer can no longer be declined.",
      409,
      job.status === "closed"
        ? "The job has been closed — contact the recruiter directly."
        : "Refresh the page to see the latest status."
    );
  }

  recordDecline(app, job, reason, "candidate");
  return toCandidateApplication(app);
}

/** Shared by both decline paths: move to Declined, keep the reason, notify,
 *  and re-check capacity (the seat is free again). */
function recordDecline(
  app: ApplicationRecord,
  job: Job,
  rawReason: string | undefined,
  by: "candidate" | "recruiter"
) {
  const reason = rawReason?.trim().slice(0, DECLINE_REASON_MAX) || null;
  moveRecord(
    app,
    job,
    DECLINED_STAGE_ID,
    by === "candidate" ? "You declined the offer" : "Marked as offer declined"
  );
  app.declineReason = reason;

  const suffix = reason ? ` Reason: "${reason}"` : "";
  if (by === "candidate") {
    notify(
      job.postedByRecruiterId,
      "offer-declined",
      `${app.candidateName} declined the offer for "${job.title}". The seat is open again.${suffix}`,
      { href: `/recruiter/jobs/${job.id}/board`, jobId: job.id }
    );
  } else {
    notify(
      app.candidateId,
      "stage-change",
      `Your application for "${job.title}" was marked as offer declined.`,
      { href: `/app/applications/${app.id}`, jobId: job.id }
    );
  }
  for (const admin of companyAdmins(job.companyId)) {
    notify(
      admin.id,
      "offer-declined",
      `${app.candidateName} declined the offer for "${job.title}".${suffix}`,
      { href: `/admin/jobs/${job.id}`, jobId: job.id }
    );
  }
  syncCapacity(job);
}

/**
 * PATCH /api/applications/:id/withdraw — candidate withdraws.
 * The record is KEPT with the Withdrawn outcome (history, UML), and the job's
 * recruiter is notified. Allowed from any stage before the final one, and
 * only by the candidate who owns the application.
 */
export async function withdrawApplication(id: string, candidateId: string): Promise<Application> {
  await latency(320, 600);
  maybeFail("withdraw this application", "Try again in a moment.");

  const app = db.applications.find((a) => a.id === id && a.candidateId === candidateId);
  const job = app && db.jobs.find((j) => j.id === app.jobId);
  if (!app || !job) {
    throw new ApiError(
      "We couldn't find that application.",
      404,
      "Refresh the page."
    );
  }
  const current = stageInfo(job.pipeline, app.stageId);
  if (!isOpenKind(current.kind) || job.status === "closed") {
    throw new ApiError(
      "This application can no longer be withdrawn.",
      409,
      "It has already reached a final decision."
    );
  }

  moveRecord(app, job, WITHDRAWN_STAGE_ID);
  notify(
    job.postedByRecruiterId,
    "application-withdrawn",
    `${app.candidateName} withdrew from "${job.title}".`,
    { href: `/recruiter/jobs/${job.id}/board`, jobId: job.id }
  );
  return toCandidateApplication(app);
}
