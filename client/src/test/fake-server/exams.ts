// The fake server's exam results — the mock bodies the exam adapters ran on
// before phases.md B14, with the rules the server follows
// (server/src/services/exams.ts): the owner recruiter imports and removes an
// import; the owner and the company's admin read; every confirmed row is
// re-checked and one bad row refuses the whole import; the file is kept with
// the import and goes when the import is removed or the job closes.
//
// Stand-in for reading a PDF (the real reader and its AI live in server/src
// and are tested there): a file whose name contains "scan" comes back as OCR
// text with typical misreads, "busy" as a busy reader, anything else as the
// PDF's own text.

import { checkEligibility, isExamStage } from "@shared/exam/eligibility";
import { cleanRows, parseTextTable } from "@shared/exam/textTable";
import type { ExamImport, ExamImportInput, ExamResult, Job } from "@shared/types";
import type { ExamTextResult } from "@shared/validation/exams";
import { ApiError, clone, nextId } from "../../lib/api/client";
import { requireCompanyMember } from "../../lib/api/internal";
import { db } from "../../lib/api/store";
import { fakeClaimUpload, fakeUploadName } from "./uploads";

const boardNotFound = () => new ApiError("We couldn't find that job's pipeline.", 404, "Go back to your jobs.");

/** The job, for its owner recruiter or its company's admin — anyone else gets a 404. */
function readableJob(actorId: string, jobId: string): Job {
  const { user } = requireCompanyMember(actorId);
  const job = db.jobs.find((j) => j.id === jobId);
  if (!job || job.companyId !== user.companyId || (user.role === "recruiter" && job.postedByRecruiterId !== actorId)) throw boardNotFound();
  return job;
}

function ownJob(actorId: string, jobId: string, what: string): Job {
  const { user } = requireCompanyMember(actorId);
  const job = db.jobs.find((j) => j.id === jobId);
  if (!job || job.companyId !== user.companyId) {
    throw new ApiError("We couldn't find that job — it may have been removed.", 404, "Go back to your jobs.");
  }
  if (user.role !== "recruiter" || job.postedByRecruiterId !== actorId) {
    throw new ApiError(`Only the job's owner can ${what}.`, 403, "Ask the job's owner.");
  }
  return job;
}

function assertOpen(job: Job) {
  if (job.status === "published" || job.status === "closing") return;
  throw new ApiError(
    job.status === "closed" ? "This job is closed, so its results can't change." : "Publish this job before importing results.",
    409,
    "Refresh the board."
  );
}

/** GET /api/jobs/:jobId/exam-results */
export function fakeGetExamResults(actorId: string, jobId: string): ExamResult[] {
  readableJob(actorId, jobId);
  return clone(
    db.examResults
      .filter((r) => r.jobId === jobId)
      .sort((a, b) => a.attempt - b.attempt || +new Date(a.createdAt) - +new Date(b.createdAt))
  );
}

/** GET /api/jobs/:jobId/exam-imports — a closed job's files are gone. */
export function fakeGetExamImports(actorId: string, jobId: string): ExamImport[] {
  const job = readableJob(actorId, jobId);
  return clone(
    db.examImports
      .filter((i) => i.jobId === jobId)
      .map((i) => (job.status === "closed" ? { ...i, fileKey: null } : i))
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
  );
}

/** POST /api/jobs/:jobId/stages/:stageId/exam-imports */
export function fakeCommitExamImport(
  actorId: string,
  jobId: string,
  stageId: string,
  input: Omit<ExamImportInput, "jobId" | "stageId">
): { batch: ExamImport; results: ExamResult[] } {
  const job = ownJob(actorId, jobId, "import exam results");
  const fileName = fakeUploadName(input.fileKey, "exam", actorId);
  assertOpen(job);
  const stage = job.pipeline.find((s) => s.id === stageId);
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
    if (row.absent) continue;
    const pct = row.percentage;
    if (pct == null || !Number.isFinite(pct) || pct < 0 || pct > 100) {
      throw new ApiError(`${at} has no valid percentage.`, 400, "Fix the row in the preview.");
    }
    const { obtained, total } = row;
    if ((total != null && total <= 0) || (obtained != null && obtained < 0) || (obtained != null && total != null && obtained > total)) {
      throw new ApiError(`${at} has marks outside 0–${total ?? "the total"}.`, 400, "Fix the row in the preview.");
    }
  }

  fakeClaimUpload(input.fileKey, "exam", actorId);
  const now = new Date().toISOString();
  const id = nextId("exi");
  const batch: ExamImport = {
    id,
    jobId: job.id,
    stageId: stage.id,
    stageName: stage.name,
    fileName,
    source: input.source,
    rowCount: input.rowCount,
    imported: input.rows.length,
    unmatched: input.unmatched,
    needsReview: input.needsReview,
    excluded: input.excluded,
    invalid: input.invalid,
    importedBy: actorId,
    importedByName: db.users.find((u) => u.id === actorId)?.name,
    fileKey: `exams/${job.id}/${id}${fileName.slice(fileName.lastIndexOf("."))}`,
    fileSha256: null,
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

/** DELETE /api/jobs/:jobId/exam-imports/:importId */
export function fakeRemoveExamImport(actorId: string, jobId: string, importId: string): void {
  const job = ownJob(actorId, jobId, "remove an import");
  assertOpen(job);
  const at = db.examImports.findIndex((i) => i.id === importId && i.jobId === jobId);
  if (at < 0) throw new ApiError("We couldn't find that import — it may already have been removed.", 404, "Refresh the board.");
  db.examImports.splice(at, 1);
  db.examResults = db.examResults.filter((r) => r.importId !== importId);
}

/** GET /api/files/exams/… — the owner and the admin, while the job is open. */
export function fakeExamFileUrl(actorId: string, key: string): { url: string } | null {
  const batch = db.examImports.find((i) => i.fileKey === key);
  if (!batch) return null;
  const gone = () => new ApiError("This file is no longer available.", 404, "It is deleted when its import is removed or the job closes.");
  let job: Job;
  try {
    job = readableJob(actorId, batch.jobId);
  } catch {
    throw gone();
  }
  if (job.status === "closed") throw gone();
  return { url: `http://storage.test/get/${key}?disposition=attachment` };
}

const PDF_TEXT = ["Technical Aptitude Test - Result Sheet", "Candidate Name | Email | Marks | Total", "Rohan Mehta | rohan@example.com | 45 | 50", "Ananya Rao | ananya@example.com | 32 | 50"];
// What OCR typically does: an upper-cased name, a dropped email, a digit read as the letter O, an unreadable row.
const OCR_TEXT = ["Candidate Name | Email | Marks | Total", "ROHAN MEHTA | rohan@example.com | 45 | 50", "Ananya Rao | | 3O | 50", "R@hu1 K. | | 41 | 50"];

/** POST /api/exam-text { key } */
export function fakeReadExamPdf(actorId: string, key: string): ExamTextResult {
  const name = fakeUploadName(key, "exam", actorId).toLowerCase();
  if (!name.endsWith(".pdf")) throw new ApiError("Only a PDF is read on the server.", 400, "Choose the file again.");
  if (name.includes("busy")) {
    throw new ApiError("This PDF can't be read right now — the OCR reader is busy.", 503, "Try again in a few minutes, or upload the excel or csv export instead.");
  }
  const scan = name.includes("scan");
  return {
    source: scan ? "ocr" : "pdf-text",
    sheets: [{ name: scan ? "OCR text" : "PDF text", ...cleanRows(parseTextTable((scan ? OCR_TEXT : PDF_TEXT).join("\n"))) }],
    notice: scan
      ? "This PDF is scanned (images only), so it was read with OCR."
      : "This PDF has a text layer, so its text was read directly (no OCR needed).",
  };
}
