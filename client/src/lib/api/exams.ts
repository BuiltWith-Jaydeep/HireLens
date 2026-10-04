// Exam result endpoints — on the server since phases.md B14
// (server/src/services/exams.ts). The server reads who is asking from the
// session cookie: a job's owner recruiter imports and removes an import; the
// owner and the company's admin read. No candidate-facing route returns exam
// results.
//
// A spreadsheet is parsed in the browser to build the preview (lib/exam/*); a
// PDF is read on the server (readExamPdf). Nothing is stored until the
// recruiter confirms; then the server re-checks EVERY row — the job, the stage
// (by id, and that it is an exam stage), that each application belongs to THIS
// job and is eligible for THIS stage, and no applicant twice — and refuses the
// whole import over one bad row.
//
// Importing never moves a candidate: it only stores attempts. Previous
// attempts are kept; the latest is the one shown on the board.

import type { ExamImport, ExamImportInput, ExamResult } from "@shared/types";
import type { ExamTextResult } from "@shared/validation/exams";
import { http } from "./http";

const job = (jobId: string) => `/jobs/${encodeURIComponent(jobId)}`;

/** GET /api/jobs/:jobId/exam-results — every attempt for this job's exam stages. */
export async function getExamResults(jobId: string): Promise<ExamResult[]> {
  return http.get<ExamResult[]>(`${job(jobId)}/exam-results`);
}

/** GET /api/jobs/:jobId/exam-imports — the import batches, newest first. */
export async function getExamImports(jobId: string): Promise<ExamImport[]> {
  return http.get<ExamImport[]>(`${job(jobId)}/exam-imports`);
}

export interface ExamImportOutcome {
  batch: ExamImport;
  results: ExamResult[];
}

/** POST /api/jobs/:jobId/stages/:stageId/exam-imports — the confirmed import. */
export async function commitExamImport(input: ExamImportInput): Promise<ExamImportOutcome> {
  const { jobId, stageId, ...body } = input;
  return http.post<ExamImportOutcome>(`${job(jobId)}/stages/${encodeURIComponent(stageId)}/exam-imports`, body);
}

/** DELETE /api/jobs/:jobId/exam-imports/:importId — the owner takes back a
 *  wrong import: its results and its file go. */
export async function removeExamImport(jobId: string, importId: string): Promise<void> {
  await http.delete<void>(`${job(jobId)}/exam-imports/${encodeURIComponent(importId)}`);
}

/** POST /api/exam-text — the rows of an uploaded exam PDF: its own text, or
 *  read by OCR when it is a scan. A scan can take most of a minute. */
export async function readExamPdf(key: string): Promise<ExamTextResult> {
  return http.post<ExamTextResult>("/exam-text", { key });
}
