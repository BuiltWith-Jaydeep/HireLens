// Application endpoints — the core record (prd.md §5 module 3).
// The Kanban board is just getApplications(jobId) grouped by stage; every
// application's stage belongs to its own job's pipeline.

import type { Application } from "../../types";
import { WITHDRAWN_STAGE_ID } from "../../types";
import { checkMove, isOpenKind, stageInfo, APPLIED_STAGE_ID } from "../pipeline";
import { scoreJobMatch } from "../scoring";
import { ApiError, latency, maybeFail, nextId } from "./client";
import {
  activeAdmins,
  moveRecord,
  notify,
  syncCapacity,
  toApplication,
  toCandidateApplication,
} from "./internal";
import { db } from "./store";

/** GET /api/jobs/:jobId/applications — recruiter/admin view (Kanban source).
 *  Only this job's applications are ever returned. */
export async function getApplications(jobId: string): Promise<Application[]> {
  await latency();
  maybeFail("load the pipeline", "Retry in a moment.");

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

/** GET /api/applications/:id — the candidate's Application Detail. */
export async function getApplication(id: string): Promise<Application> {
  await latency();
  maybeFail("load this application", "Retry in a moment.");

  const app = db.applications.find((a) => a.id === id);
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
  if (!job || job.status !== "published") {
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

/**
 * PATCH /api/applications/:id/stage — the Kanban drag.
 *
 * The same rules the board shows (lib/pipeline.ts checkMove) are enforced
 * here, so a bad drop is refused like the backend will refuse it. This is the
 * pivotal event: it notifies the candidate, alerts admins when a candidate
 * reaches the final stage, and re-checks the job's capacity. It never closes
 * the job.
 */
export async function updateApplicationStage(
  applicationId: string,
  stageId: string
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
    for (const admin of activeAdmins()) {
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
 * PATCH /api/applications/:id/withdraw — candidate withdraws.
 * The record is KEPT with the Withdrawn outcome (history, UML), and the job's
 * recruiter is notified. Allowed from any stage before the final one.
 */
export async function withdrawApplication(id: string): Promise<Application> {
  await latency(320, 600);
  maybeFail("withdraw this application", "Try again in a moment.");

  const app = db.applications.find((a) => a.id === id);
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
