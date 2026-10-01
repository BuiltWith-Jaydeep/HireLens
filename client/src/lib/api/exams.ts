// Exam result endpoints. One function per future REST endpoint.
// TODO(backend): swap each body for fetch(`${import.meta.env.VITE_API_URL}/...`).
//
// Parsing, OCR, mapping and matching run in the browser to build the preview
// (lib/exam/*). Nothing is stored until the recruiter confirms; then
// commitExamImport re-checks EVERY row like the backend will — the job, the
// stage (by id, and that it is an exam stage), that each application belongs
// to THIS job and is eligible for THIS stage, and no applicant twice — so a
// result for Job A → Exam 1 can never land under Job B → Exam 1.
//
// Importing never moves a candidate: it only stores attempts. Previous
// attempts are kept; the latest is the one shown on the board.
//
// Recruiter/admin only — no candidate-facing adapter returns exam results.

import type { ExamImport, ExamImportInput, ExamResult } from "@shared/types";
import { checkEligibility, isExamStage } from "@shared/exam/eligibility";
import { ApiError, clone, latency, maybeFail, nextId } from "./client";
import { db } from "./store";

/** GET /api/jobs/:jobId/exam-results — every attempt for this job's exam stages. */
export async function getExamResults(jobId: string): Promise<ExamResult[]> {
  await latency(200, 420);
  maybeFail("load the exam results", "Retry in a moment.");
  return clone(
    db.examResults
      .filter((r) => r.jobId === jobId)
      .sort((a, b) => a.attempt - b.attempt || +new Date(a.createdAt) - +new Date(b.createdAt))
  );
}

/** GET /api/jobs/:jobId/exam-imports — the import batches, newest first. */
export async function getExamImports(jobId: string): Promise<ExamImport[]> {
  await latency(200, 420);
  maybeFail("load the exam imports", "Retry in a moment.");
  return clone(
    db.examImports
      .filter((i) => i.jobId === jobId)
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
  );
}

export interface ExamImportOutcome {
  batch: ExamImport;
  results: ExamResult[];
}

/** POST /api/jobs/:jobId/stages/:stageId/exam-imports — the confirmed import. */
export async function commitExamImport(
  input: ExamImportInput,
  recruiterId: string
): Promise<ExamImportOutcome> {
  await latency(420, 800);
  maybeFail("import these exam results", "Nothing was saved — confirm the import again.");

  const job = db.jobs.find((j) => j.id === input.jobId);
  if (!job) throw new ApiError("We couldn't find that job — it may have been removed.", 404, "Go back to your jobs.");
  if (job.postedByRecruiterId !== recruiterId) {
    throw new ApiError("Only the job's owner can import exam results.", 403, "Ask the job's owner.");
  }
  if (job.status !== "published" && job.status !== "closing") {
    throw new ApiError(
      job.status === "closed" ? "This job is closed, so its results can't change." : "Publish this job before importing results.",
      409,
      "Refresh the board."
    );
  }
  const stage = job.pipeline.find((s) => s.id === input.stageId);
  if (!isExamStage(stage)) {
    throw new ApiError("That stage isn't an exam stage of this job.", 400, "Refresh the board and pick the exam stage again.");
  }
  if (!input.rows.length) {
    throw new ApiError("There are no rows ready to import.", 400, "Resolve or assign rows in the preview first.");
  }

  const seen = new Set<string>();
  for (const row of input.rows) {
    const app = db.applications.find((a) => a.id === row.applicationId);
    const at = `Row ${row.sourceRow}`;
    if (!app || app.jobId !== job.id) {
      // The isolation guarantee: never write into another job's application.
      throw new ApiError(`${at} belongs to an application that isn't part of this job.`, 400, "Nothing was saved — rebuild the preview.");
    }
    if (seen.has(app.id)) {
      throw new ApiError(`${at}: ${app.candidateName} appears more than once in this import.`, 400, "Keep one row per candidate.");
    }
    seen.add(app.id);
    const eligible = checkEligibility(job, stage.id, app);
    if (!eligible.ok) {
      throw new ApiError(`${at}: ${app.candidateName} — ${eligible.reason}`, 409, "Refresh the board — the candidate may have moved.");
    }
    if (!row.absent) {
      const pct = row.percentage;
      if (pct == null || !Number.isFinite(pct) || pct < 0 || pct > 100) {
        throw new ApiError(`${at} has no valid percentage.`, 400, "Fix the row in the preview.");
      }
      if (row.obtained != null && row.total != null && (row.total <= 0 || row.obtained < 0 || row.obtained > row.total)) {
        throw new ApiError(`${at} has marks outside 0–${row.total}.`, 400, "Fix the row in the preview.");
      }
    }
  }

  const now = new Date().toISOString();
  const batch: ExamImport = {
    id: nextId("exi"),
    jobId: job.id,
    stageId: stage.id,
    stageName: stage.name,
    fileName: input.fileName,
    source: input.source,
    rowCount: input.rowCount,
    imported: input.rows.length,
    unmatched: input.unmatched,
    needsReview: input.needsReview,
    excluded: input.excluded,
    invalid: input.invalid,
    importedBy: recruiterId,
    createdAt: now,
  };

  const results: ExamResult[] = input.rows.map((row) => {
    const app = db.applications.find((a) => a.id === row.applicationId)!;
    const previous = db.examResults
      .filter((r) => r.applicationId === app.id && r.stageId === stage.id && r.jobId === job.id)
      .reduce((n, r) => Math.max(n, r.attempt), 0);
    return {
      id: nextId("exr"),
      jobId: job.id,
      stageId: stage.id,
      applicationId: app.id,
      candidateId: app.candidateId,
      importId: batch.id,
      attempt: previous + 1,
      absent: row.absent,
      obtained: row.absent ? null : row.obtained,
      total: row.absent ? null : row.total,
      percentage: row.absent ? null : row.percentage,
      fileResult: row.absent ? null : row.fileResult,
      fileCategory: row.fileCategory ?? null,
      correct: row.correct ?? null,
      incorrect: row.incorrect ?? null,
      rank: row.rank ?? null,
      externalId: row.externalId ?? null,
      attemptLabel: row.attemptLabel ?? null,
      source: input.source,
      sourceRow: row.sourceRow,
      createdAt: now,
    };
  });

  db.examImports.unshift(batch);
  db.examResults.push(...results);
  return clone({ batch, results });
}

