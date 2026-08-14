// Application endpoints — the core record (prd.md §5 module 3).
// The Kanban board is just getApplications(jobId) grouped by `stage`.

import type { Application, Stage } from "../../types";
import { STAGE_LABEL } from "../../types";
import { ApiError, clone, latency, maybeFail, nextId } from "./client";
import { db } from "./store";

/** GET /api/jobs/:jobId/applications — recruiter view (Kanban source). */
export async function getApplications(jobId: string): Promise<Application[]> {
  await latency();
  maybeFail("load the pipeline", "Retry in a moment.");

  const rows = db.applications
    .filter((a) => a.jobId === jobId)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  return clone(rows);
}

/** GET /api/me/applications — candidate's own applications. */
export async function getMyApplications(
  candidateId: string
): Promise<Application[]> {
  await latency();
  maybeFail("load your applications", "Retry in a moment.");

  const rows = db.applications
    .filter((a) => a.candidateId === candidateId)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  return clone(rows);
}

/** GET /api/applications/:id */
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
  return clone(app);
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
  const rows = db.applications
    .filter((a) => jobIds.has(a.jobId))
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  return clone(rows);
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
 * Enforces one record per (job, candidate) pair (prd.md §5).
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
  if (!job) {
    throw new ApiError(
      "That job is no longer accepting applications.",
      404,
      "Browse the other open roles."
    );
  }

  const nowIso = new Date().toISOString();
  const app: Application = {
    id: nextId("app"),
    jobId: input.jobId,
    candidateId: input.candidateId,
    jobTitle: job.title,
    company: job.company,
    candidateName: input.candidateName,
    candidateEmail: input.candidateEmail,
    stage: "applied",
    resume: {
      key: `resumes/${input.candidateId}-${Date.now()}.pdf`,
      fileName: input.resumeFileName,
      sizeBytes: input.resumeSizeBytes,
      uploadedAt: nowIso,
    },
    coverNote: input.coverNote,
    timeline: [
      { stage: "applied", at: nowIso, label: "Application submitted" },
    ],
    latestScore: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  db.applications.unshift(app);

  // Notify the recruiter who owns the job (pages-and-dataflow.md Scenario D).
  db.notifications.unshift({
    id: nextId("n"),
    userId: job.postedByRecruiterId,
    kind: "new-applicant",
    message: `${input.candidateName} applied to "${job.title}".`,
    read: false,
    href: `/recruiter/jobs/${job.id}/board`,
    createdAt: nowIso,
  });

  return clone(app);
}

/**
 * PATCH /api/applications/:id/stage — the Kanban drag.
 *
 * THIS IS THE PIVOTAL EVENT (pages-and-dataflow.md Scenario D): one stage
 * change fans out to a notification for the candidate (and, in the backend
 * phase, an email through Resend).
 */
export async function updateApplicationStage(
  applicationId: string,
  stage: Stage
): Promise<Application> {
  await latency(360, 700);
  maybeFail(
    "move this candidate",
    "The card has been put back — try the move again."
  );

  const app = db.applications.find((a) => a.id === applicationId);
  if (!app) {
    throw new ApiError(
      "We couldn't find that application — it may have been withdrawn.",
      404,
      "Refresh the board."
    );
  }

  const nowIso = new Date().toISOString();
  app.stage = stage;
  app.updatedAt = nowIso;
  app.timeline.push({
    stage,
    at: nowIso,
    label:
      stage === "hired"
        ? "Offer accepted — hired"
        : stage === "rejected"
          ? "Application closed"
          : `Moved to ${STAGE_LABEL[stage]}`,
  });

  // Effect 1: in-app notification for the candidate.
  db.notifications.unshift({
    id: nextId("n"),
    userId: app.candidateId,
    kind: "stage-change",
    message: `Your application for "${app.jobTitle}" moved to ${STAGE_LABEL[stage]}.`,
    read: false,
    href: `/app/applications/${app.id}`,
    createdAt: nowIso,
  });
  // Effect 2 (email via Resend) lands in the backend phase.

  return clone(app);
}

/** DELETE /api/applications/:id — candidate withdraws (MAY-have, wired for reuse). */
export async function withdrawApplication(id: string): Promise<void> {
  await latency(320, 600);
  maybeFail("withdraw this application", "Try again in a moment.");

  const idx = db.applications.findIndex((a) => a.id === id);
  if (idx < 0) {
    throw new ApiError(
      "We couldn't find that application.",
      404,
      "Refresh the page."
    );
  }
  db.applications.splice(idx, 1);
}
