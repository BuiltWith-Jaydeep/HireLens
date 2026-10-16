// For tests of the hiring domain (jobs, applications, evaluations), on the
// server since phases.md B10 + B11. The switched adapters take no actor: the
// server reads it from the session cookie. These give a test the old shape
// back — it names who acts, the fake session becomes that user for the one
// call, and the session a rendered page runs on is put back afterwards.
//
//   const job = await createJob(jobInput("Job A", STAGES_A), "u-rec-1");
//   await updateApplicationStage(app.id, stage);      // as the job's owner
//   await finalizeJobClose(job.id, "u-admin-1", null);

import * as api from "../lib/api";
import type { AdminJobFilters, JobFilters } from "../lib/api";
import { db } from "./fake-server/store";
import { fakeGetApplications, fakeGetEvaluations } from "./fake-server/applications";
import { fakeGetJob } from "./fake-server/jobs";
import { fakeSession, setFakeSession } from "./fake-server/session";
import { fakeCheckedUpload } from "./fake-server/uploads";
import type { CloseChoice } from "@shared/pipeline";
import type { ExamImportInput, JobInput, PublicJob, StageMoves } from "@shared/types";

/** Run one call as this user (null = a guest), then restore the session. */
async function as<T>(actorId: string | null, run: () => Promise<T>): Promise<T> {
  const before = fakeSession();
  // Already them: nothing to switch (a rendered page keeps its session).
  if ((before?.id ?? null) === actorId) return run();
  setFakeSession(actorId ? (db.users.find((u) => u.id === actorId) ?? null) : null);
  try {
    return await run();
  } finally {
    setFakeSession(before);
  }
}

const ownerOfJob = (jobId: string) => db.jobs.find((j) => j.id === jobId)?.postedByRecruiterId ?? null;
const ownerOfApp = (applicationId: string) => ownerOfJob(db.applications.find((a) => a.id === applicationId)?.jobId ?? "");

// ------------------------------------------------------------------- jobs ---

/** The public board's first page, as the old list. */
export const getJobs = async (filters: JobFilters = {}): Promise<PublicJob[]> => (await api.getJobs(filters)).items;

/** A job as `viewer` sees it. Left out: read straight from the fake server
 *  as a guest, without touching the session a rendered page runs on. */
export const getJob = async (id: string, viewer?: { id: string; role?: string } | null) =>
  viewer ? as(viewer.id, () => api.getJob(id)) : fakeGetJob(null, id);

export const getRecruiterJobs = (recruiterId: string) => as(recruiterId, () => api.getRecruiterJobs());

export const createJob = (input: JobInput, recruiterId: string) => as(recruiterId, () => api.createJob(input));

/** Edited by the job's owner. */
export const updateJob = (id: string, input: Partial<JobInput>, stageMoves: StageMoves = {}) =>
  as(ownerOfJob(id), () => api.updateJob(id, input, stageMoves));

export const requestJobClose = (id: string, recruiterId: string) => as(recruiterId, () => api.requestJobClose(id));

export const cancelJobCloseRequest = (id: string, recruiterId: string) => as(recruiterId, () => api.cancelJobCloseRequest(id));

export const finalizeJobClose = (id: string, adminId: string, choice: CloseChoice | null) =>
  as(adminId, () => api.finalizeJobClose(id, choice));

export const getAllJobs = (adminId: string, filters: AdminJobFilters = {}) => as(adminId, () => api.getAllJobs(filters));

export const getJobOverview = (id: string, adminId: string) => as(adminId, () => api.getJobOverview(id));

// ----------------------------------------------------------- applications ---

/** A job's board as `viewer` reads it. Left out: read straight from the fake
 *  server as the job's owner, without touching the session. */
export const getApplications = async (jobId: string, viewer?: { id: string } | null) =>
  viewer ? as(viewer.id, () => api.getApplications(jobId)) : fakeGetApplications(ownerOfJob(jobId) ?? "", jobId);

export const getMyApplications = (candidateId: string) => as(candidateId, () => api.getMyApplications());

export const getApplication = (id: string, candidateId: string) => as(candidateId, () => api.getApplication(id));

export const getRecruiterApplications = (recruiterId: string) => as(recruiterId, () => api.getRecruiterApplications());

export interface TestApplyInput {
  jobId: string;
  candidateId: string;
  candidateName?: string;
  candidateEmail?: string;
  coverNote?: string;
  resumeFileName: string;
  resumeSizeBytes: number;
}

/** A candidate applies with the resume on their profile — which this puts
 *  there first, so a test names the file like it used to. */
export function applyToJob(input: TestApplyInput) {
  const resume = {
    key: `resumes/${input.candidateId}/${input.resumeFileName}`,
    fileName: input.resumeFileName,
    sizeBytes: input.resumeSizeBytes,
    uploadedAt: new Date().toISOString(),
  };
  const profile = db.profiles.find((p) => p.userId === input.candidateId);
  if (profile) profile.resume = resume;
  else db.profiles.push({ userId: input.candidateId, headline: "", location: "", phone: "", skills: [], resume });
  return as(input.candidateId, () => api.applyToJob({ jobId: input.jobId, coverNote: input.coverNote }));
}

/** Moved by the job's owner. */
export const updateApplicationStage = (applicationId: string, stageId: string, opts: { reason?: string; fromStageId?: string } = {}) =>
  as(ownerOfApp(applicationId), () => api.updateApplicationStage(applicationId, stageId, opts));

export const declineOffer = (id: string, candidateId: string, reason?: string) => as(candidateId, () => api.declineOffer(id, reason));

export const withdrawApplication = (id: string, candidateId: string) => as(candidateId, () => api.withdrawApplication(id));

// ------------------------------------------------------------ evaluations ---

/** Read by the job's owner, straight from the fake server. */
export const getEvaluations = async (applicationId: string) => fakeGetEvaluations(ownerOfApp(applicationId) ?? "", applicationId);

export const addEvaluation = (input: { applicationId: string; score: number; note: string }, recruiterId: string) =>
  as(recruiterId, () => api.addEvaluation(input));

// ------------------------------------------------------------------ exams ---

/** A confirmed import as `recruiterId`, with a checked upload standing for the file. */
export const commitExamImport = (input: Omit<ExamImportInput, "fileKey">, recruiterId: string) =>
  as(recruiterId, () => api.commitExamImport({ ...input, fileKey: fakeCheckedUpload(recruiterId, "exam", input.fileName) }));

/** Read as the job's owner. */
export const getExamResults = (jobId: string) => as(ownerOfJob(jobId), () => api.getExamResults(jobId));
export const getExamImports = (jobId: string) => as(ownerOfJob(jobId), () => api.getExamImports(jobId));
export const removeExamImport = (jobId: string, importId: string, recruiterId: string) =>
  as(recruiterId, () => api.removeExamImport(jobId, importId));
