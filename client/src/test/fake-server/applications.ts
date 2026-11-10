// The fake server's applications and evaluations: the in-app mock bodies of
// lib/api/applications.ts and evaluations.ts, which moved to HTTP in
// phases.md B11. The MSW handlers call these with the fake session's user as
// the actor; the real rules live in server/src/services/{applications,
// evaluations}.ts and are tested there with Supertest.

import type { Application, ApplicationRecord, CandidateDetails, Evaluation, Job, ResumeFile, SimilarResume, User } from "@shared/types";
import { DECLINED_STAGE_ID, WITHDRAWN_STAGE_ID } from "@shared/types";
import { checkMove, isOpenKind, stageInfo, APPLIED_STAGE_ID } from "@shared/pipeline";
import { scoreJobMatch } from "@shared/demo/scoring";
import {
  APPLICATIONS_PER_DAY,
  DECLINE_REASON_MAX,
  DEFAULT_REJECTION_REASON,
  REJECTION_REASON_MAX,
} from "@shared/validation/jobs";
import { ApiError } from "../../lib/api/client";
import type { ApplyInput } from "../../lib/api/applications";
import { companyAdmins, findCompany, moveRecord, notify, syncCapacity, toApplication, toCandidateApplication } from "./internal";
import { clone, db, nextId } from "./store";
import { fakeClaimUpload } from "./uploads";

const forbidden = () => new ApiError("You don't have access to this.", 403, "Go back to your dashboard.");

function actorOf(actorId: string): User {
  const u = db.users.find((x) => x.id === actorId && !x.deletedAt && x.status === "active");
  if (!u) throw forbidden();
  return u;
}
function candidate(actorId: string): User {
  const u = actorOf(actorId);
  if (u.role !== "candidate") throw forbidden();
  return u;
}
/** A recruiter or admin, as the routes for the company's people require. */
function member(actorId: string): User {
  const u = actorOf(actorId);
  if (u.role !== "recruiter" && u.role !== "admin") throw forbidden();
  return u;
}

const jobOf = (jobId: string) => db.jobs.find((j) => j.id === jobId);

// ------------------------------------------------------------------ reads ---

/** GET /api/jobs/:jobId/applications — the job's owner recruiter or its
 *  company's admin; anyone else gets a 404. */
export function fakeGetApplications(actorId: string, jobId: string): Application[] {
  const u = member(actorId);
  const job = jobOf(jobId);
  const allowed =
    job && u.companyId === job.companyId && ((u.role === "recruiter" && job.postedByRecruiterId === u.id) || u.role === "admin");
  if (!allowed) throw new ApiError("We couldn't find that job's pipeline.", 404, "Go back to your jobs.");
  return db.applications
    .filter((a) => a.jobId === jobId)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .map(toApplication);
}

/** GET /api/applications/mine — the candidate's own applications (no scores). */
export function fakeGetMyApplications(actorId: string): Application[] {
  candidate(actorId);
  return db.applications
    .filter((a) => a.candidateId === actorId)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .map(toCandidateApplication);
}

function mine(actorId: string, id: string, action = "Go back to your applications."): ApplicationRecord {
  candidate(actorId);
  const app = db.applications.find((a) => a.id === id && a.candidateId === actorId);
  if (!app) throw new ApiError("We couldn't find that application.", 404, action);
  return app;
}

/** GET /api/applications/:id — only the candidate who owns it. */
export function fakeGetApplication(actorId: string, id: string): Application {
  return toCandidateApplication(mine(actorId, id));
}

/** GET /api/applications — every application of the recruiter's own jobs. */
export function fakeGetRecruiterApplications(actorId: string): Application[] {
  member(actorId);
  const jobIds = new Set(db.jobs.filter((j) => j.postedByRecruiterId === actorId).map((j) => j.id));
  return db.applications
    .filter((a) => jobIds.has(a.jobId))
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .map(toApplication);
}

// ------------------------------------------------------------------ apply ---

/** POST /api/applications — the signed-in candidate applies, with a checked
 *  upload (`resumeKey`) or the resume on their profile. */
export function fakeApplyToJob(actorId: string, input: ApplyInput): Application {
  const user = candidate(actorId);
  const job = jobOf(input.jobId);
  if (!job || job.status !== "published" || findCompany(job.companyId)?.status !== "active") {
    throw new ApiError("This job is no longer accepting applications.", 409, "Browse the other open roles.");
  }
  if (db.applications.some((a) => a.jobId === input.jobId && a.candidateId === actorId)) {
    throw new ApiError("You have already applied to this job.", 409, "Open My Applications to check its status.");
  }

  const nowIso = new Date().toISOString();
  let profile = db.profiles.find((p) => p.userId === actorId);
  let resume: ResumeFile;
  if (input.resumeKey) {
    const upload = fakeClaimUpload(input.resumeKey, "resume", actorId);
    resume = {
      key: `resumes/${actorId}/${input.resumeKey.slice(4, 28)}.pdf`,
      fileName: upload.fileName,
      sizeBytes: upload.sizeBytes,
      uploadedAt: nowIso,
    };
    // An uploaded file is for this application; it becomes the profile's
    // resume only when the profile has none.
    if (!profile) {
      profile = { userId: actorId, headline: "", location: "", phone: "", skills: [], resume: clone(resume) };
      db.profiles.push(profile);
    } else if (!profile.resume) {
      profile.resume = clone(resume);
    }
  } else if (profile?.resume) {
    const { key, fileName, sizeBytes, uploadedAt, warning } = profile.resume;
    resume = { key, fileName, sizeBytes, uploadedAt, warning: warning ?? null };
  } else {
    throw new ApiError("Attach your resume to continue.", 400, "Upload a resume, or add one to your profile.");
  }

  const today = db.applications.filter((a) => a.candidateId === actorId && Date.now() - +new Date(a.createdAt) < 86_400_000);
  if (today.length >= APPLICATIONS_PER_DAY) {
    throw new ApiError(
      `You've reached today's limit of ${APPLICATIONS_PER_DAY} applications.`,
      429,
      "Come back tomorrow to apply to more jobs."
    );
  }

  const applied = stageInfo(job.pipeline, APPLIED_STAGE_ID);
  const coverNote = input.coverNote?.trim() || undefined;
  const record: ApplicationRecord = {
    id: nextId("app"),
    jobId: input.jobId,
    candidateId: actorId,
    jobTitle: job.title,
    company: job.company,
    candidateName: user.name,
    candidateEmail: user.email,
    stageId: APPLIED_STAGE_ID,
    rejectionReason: null,
    resume,
    coverNote,
    timeline: [{ stageId: APPLIED_STAGE_ID, stageName: applied.name, kind: applied.kind, at: nowIso, label: "Application submitted" }],
    latestScore: null,
    matchScore: null,
    matchFeedback: null,
    // The profile's skills as they are right now (the server stores them with the application).
    skills: [...(db.profiles.find((p) => p.userId === actorId)?.skills ?? [])],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  db.applications.unshift(record);

  // Job-match score — computed once, at submission.
  try {
    const match = scoreJobMatch({
      job,
      candidate: { headline: profile?.headline, skills: profile?.skills, coverNote, resumeFileName: resume.fileName },
    });
    record.matchScore = match.matchScore;
    record.matchFeedback = match.feedback;
    // The server's AI also writes these for the recruiter (B13).
    record.aiSummary = `${user.name} applied for ${job.title}.`;
    record.aiStrengths = profile?.skills?.slice(0, 3) ?? [];
    record.aiGaps = [];
  } catch {
    // leave unscored
  }

  notify(actorId, "stage-change", `Your application for "${job.title}" was received.`, {
    href: `/app/applications/${record.id}`,
    jobId: job.id,
  });
  notify(job.postedByRecruiterId, "new-applicant", `${user.name} applied to "${job.title}".`, {
    href: `/recruiter/jobs/${job.id}/board`,
    jobId: job.id,
  });
  return toCandidateApplication(record);
}

// ------------------------------------------------------------------ moves ---

/** Shared by both decline paths: move to Declined, keep the reason, notify,
 *  and re-check capacity (the seat is free again). */
function recordDecline(app: ApplicationRecord, job: Job, rawReason: string | undefined, by: "candidate" | "recruiter") {
  const reason = rawReason?.trim().slice(0, DECLINE_REASON_MAX) || null;
  moveRecord(app, job, DECLINED_STAGE_ID, by === "candidate" ? "You declined the offer" : "Marked as offer declined");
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
    notify(app.candidateId, "stage-change", `Your application for "${job.title}" was marked as offer declined.`, {
      href: `/app/applications/${app.id}`,
      jobId: job.id,
    });
  }
  for (const admin of companyAdmins(job.companyId)) {
    notify(admin.id, "offer-declined", `${app.candidateName} declined the offer for "${job.title}".${suffix}`, {
      href: `/admin/jobs/${job.id}`,
      jobId: job.id,
    });
  }
  syncCapacity(job);
}

/** PATCH /api/applications/:id/stage — the Kanban drag, by the job's owner. */
export function fakeUpdateApplicationStage(
  actorId: string,
  applicationId: string,
  body: { stageId: string; fromStageId?: string; reason?: string }
): Application {
  const u = member(actorId);
  const app = db.applications.find((a) => a.id === applicationId);
  const job = app && jobOf(app.jobId);
  if (!app || !job || job.companyId !== u.companyId) {
    throw new ApiError("We couldn't find that application — it may have been withdrawn.", 404, "Refresh the board.");
  }
  if (u.role !== "recruiter" || job.postedByRecruiterId !== u.id) {
    throw new ApiError("Only the job's owner can move candidates.", 403, "Ask the owner.");
  }
  if (body.fromStageId !== undefined && body.fromStageId !== app.stageId) {
    throw new ApiError("This candidate was moved by someone else.", 409, "Refresh the board to see where they are now.");
  }
  const check = checkMove(job, app.stageId, body.stageId);
  if (!check.ok) throw new ApiError(check.reason, 400, "The card has been put back.");

  if (body.stageId === DECLINED_STAGE_ID) {
    recordDecline(app, job, body.reason, "recruiter");
    return toApplication(app);
  }

  const info = moveRecord(app, job, body.stageId);
  if (info.kind === "rejected") {
    app.rejectionReason = body.reason?.trim().slice(0, REJECTION_REASON_MAX) || DEFAULT_REJECTION_REASON;
  }
  notify(
    app.candidateId,
    "stage-change",
    info.kind === "rejected"
      ? `Your application for "${job.title}" was not taken forward.`
      : `Your application for "${job.title}" moved to ${info.name}.`,
    { href: `/app/applications/${app.id}`, jobId: job.id }
  );
  // The company's admin is alerted whenever a candidate is hired (final stage).
  if (info.kind === "final") {
    for (const admin of companyAdmins(job.companyId)) {
      notify(admin.id, "candidate-hired", `${app.candidateName} was selected for "${job.title}" (${info.name}).`, {
        href: `/admin/jobs/${job.id}`,
        jobId: job.id,
      });
    }
  }
  syncCapacity(job);
  return toApplication(app);
}

/** PATCH /api/applications/:id/decline — the candidate turns the offer down. */
export function fakeDeclineOffer(actorId: string, id: string, reason?: string): Application {
  const app = mine(actorId, id, "Refresh the page.");
  const job = jobOf(app.jobId)!;
  if (!checkMove(job, app.stageId, DECLINED_STAGE_ID).ok) {
    throw new ApiError(
      "This offer can no longer be declined.",
      409,
      job.status === "closed" ? "The job has been closed — contact the recruiter directly." : "Refresh the page to see the latest status."
    );
  }
  recordDecline(app, job, reason, "candidate");
  return toCandidateApplication(app);
}

/** PATCH /api/applications/:id/withdraw — the candidate withdraws. */
export function fakeWithdrawApplication(actorId: string, id: string): Application {
  const app = mine(actorId, id, "Refresh the page.");
  const job = jobOf(app.jobId)!;
  if (!isOpenKind(stageInfo(job.pipeline, app.stageId).kind) || job.status === "closed") {
    throw new ApiError("This application can no longer be withdrawn.", 409, "It has already reached a final decision.");
  }
  moveRecord(app, job, WITHDRAWN_STAGE_ID);
  notify(job.postedByRecruiterId, "application-withdrawn", `${app.candidateName} withdrew from "${job.title}".`, {
    href: `/recruiter/jobs/${job.id}/board`,
    jobId: job.id,
  });
  return toCandidateApplication(app);
}

// ------------------------------------------------------------- evaluations ---

/** The application with its job, if it is one of the actor's company's. */
function companyApplication(u: User, applicationId: string) {
  const app = db.applications.find((a) => a.id === applicationId);
  const job = app && jobOf(app.jobId);
  if (!app || !job || job.companyId !== u.companyId) {
    throw new ApiError("We couldn't find that application.", 404, "Refresh the board.");
  }
  return { app, job };
}

/** GET /api/applications/:id/evaluations — the owner recruiter or the admin. */
export function fakeGetEvaluations(actorId: string, applicationId: string): Evaluation[] {
  const u = member(actorId);
  const { job } = companyApplication(u, applicationId);
  if (u.role !== "admin" && job.postedByRecruiterId !== u.id) {
    throw new ApiError("We couldn't find that application.", 404, "Refresh the board.");
  }
  return clone(
    db.evaluations.filter((e) => e.applicationId === applicationId).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
  );
}

/** POST /api/evaluations — the job's owner; the writer and the stage are the
 *  server's own. */
export function fakeAddEvaluation(actorId: string, input: { applicationId: string; score: number; note: string }): Evaluation {
  const u = member(actorId);
  if (!Number.isInteger(input.score) || input.score < 1 || input.score > 10) {
    throw new ApiError("A score must be between 1 and 10.", 400, "Adjust the score and save again.");
  }
  const { app, job } = companyApplication(u, input.applicationId);
  if (u.role !== "recruiter" || job.postedByRecruiterId !== u.id) {
    throw new ApiError("Only the job's owner can evaluate its candidates.", 403, "Ask the owner.");
  }
  if (job.status === "closed") {
    throw new ApiError("This job is closed, so evaluations can't be added.", 409, "Its pipeline is read-only now.");
  }
  const stage = stageInfo(job.pipeline, app.stageId);
  const evaluation: Evaluation = {
    id: nextId("ev"),
    applicationId: app.id,
    recruiterId: u.id,
    recruiterName: u.name,
    score: input.score,
    note: (input.note ?? "").trim(),
    stageId: stage.id,
    stageName: stage.name,
    createdAt: new Date().toISOString(),
  };
  db.evaluations.unshift(evaluation);
  // Keep the denormalized score on the application so Kanban cards show it.
  app.latestScore = input.score;
  return clone(evaluation);
}

/** GET /api/applications/:id/candidate — the candidate's signup details (B19, D4). */
export function fakeGetCandidateDetails(actorId: string, applicationId: string): CandidateDetails {
  const u = member(actorId);
  const { app, job } = companyApplication(u, applicationId);
  if (u.role !== "admin" && job.postedByRecruiterId !== u.id) {
    throw new ApiError("We couldn't find that application.", 404, "Refresh the board.");
  }
  const p = db.profiles.find((profile) => profile.userId === app.candidateId);
  return {
    fatherName: p?.fatherName ?? null,
    experienceLevel: p?.experienceLevel ?? null,
    preferredLocation: p?.preferredLocation ?? null,
    expectedSalary: p?.expectedSalary ?? null,
    workPreference: p?.workPreference ?? null,
    photoKey: p?.photoKey ?? null,
  };
}

/** GET /api/applications/:id/similar-resumes — the fake knows only "the very
 *  same file" (the real server also compares the text's meaning). */
export function fakeGetSimilarResumes(actorId: string, applicationId: string): SimilarResume[] {
  const u = member(actorId);
  const { app, job } = companyApplication(u, applicationId);
  if (u.role !== "admin" && job.postedByRecruiterId !== u.id) {
    throw new ApiError("We couldn't find that application.", 404, "Refresh the board.");
  }
  if (!app.resume) return [];
  return db.applications
    .filter((a) => a.jobId === app.jobId && a.id !== app.id && a.resume?.key === app.resume!.key)
    .slice(0, 10)
    .map((a) => ({ applicationId: a.id, candidateName: a.candidateName, kind: "same-file" as const }));
}
