// Request shapes and limits of the exam routes (phases.md B14). The rules with
// a message of their own (the job, the stage, each row) are checked in the
// service with the shared exam code; these schemas only bound what a request
// may carry.

import { z } from "zod";
import type { ExamSource } from "../types/index.js";
import type { ExtractedSheet } from "../exam/preview.js";
import { uploadKey } from "./upload.js";

/** Rows one import may carry (the request body is capped at 1 MB). */
export const MAX_EXAM_ROWS = 2000;
/** Pages of a PDF the AI may be asked to read (owner decision 2026-10-04). */
export const MAX_AI_PDF_PAGES = 3;
/** Pages of a PDF whose own text is read (free — no AI). */
export const MAX_EXAM_PDF_PAGES = 50;
/** PDFs one recruiter may have the AI read in an hour (owner decision 2026-10-04). */
export const AI_PDF_READS_PER_HOUR = 10;

const id = z.string().min(1).max(100);
const mark = z.number().nullable();
const label = z.string().max(200).nullish();

const rowSchema = z.object({
  applicationId: id,
  absent: z.boolean(),
  obtained: mark,
  total: mark,
  percentage: mark,
  fileResult: z.enum(["pass", "fail"]).nullable(),
  fileCategory: label,
  correct: mark.optional(),
  incorrect: mark.optional(),
  rank: label,
  externalId: label,
  attemptLabel: label,
  sourceRow: z.number().int().min(1).max(1_000_000),
});

const count = z.number().int().min(0).max(1_000_000);

/** POST /api/jobs/:id/stages/:stageId/exam-imports — the confirmed import. */
export const examImportSchema = z.object({
  fileName: z.string().trim().min(1, "The file needs a name.").max(1000),
  source: z.enum(["excel", "csv", "pdf-text", "ocr"]),
  fileKey: uploadKey,
  rowCount: count,
  // An empty list has a message of its own (the service answers it).
  rows: z.array(rowSchema).max(MAX_EXAM_ROWS, `One import can hold at most ${MAX_EXAM_ROWS} results — split the file.`),
  unmatched: count,
  needsReview: count,
  excluded: count,
  invalid: count,
});
export type ExamImportBody = z.infer<typeof examImportSchema>;

export const examStageParamsSchema = z.object({ id, stageId: id });
export const examImportParamsSchema = z.object({ id, importId: id });

/** POST /api/exam-text */
export const examTextSchema = z.object({ key: uploadKey });

/** What the server read from a PDF: the same shape the browser builds from a spreadsheet. */
export interface ExamTextResult {
  source: Extract<ExamSource, "pdf-text" | "ocr">;
  sheets: ExtractedSheet[];
  /** Why this path was taken, shown to the recruiter. */
  notice: string;
}
