// Exam stages and exam results.
//
// An exam is a TYPE of pipeline stage, not a global stage: a job may have
// none, one or several (Exam 1, Coding Test, Exam 2…). Each exam stage keeps
// its own configuration on the stage itself, and every imported result is
// keyed by (jobId, stageId, applicationId) — never by stage name — so two
// jobs that both have an "Exam 1" can never see each other's results.
//
// Results are recruiter/admin only: candidate-facing adapters never return
// them (same rule as evaluations and match scores).

export type StageType = "normal" | "exam";

/** Which of the job's applications may receive a result for this exam. */
export type ExamEligibility = "in-stage" | "reached" | "any";

export const EXAM_ELIGIBILITY_LABEL: Record<ExamEligibility, string> = {
  "in-stage": "Only candidates in this stage",
  reached: "In this stage or past it",
  any: "Any application of the job",
};

/** A score band: rows at or above `minPercent` (and below the next band) get
 *  this name. Bands are per exam stage and fully editable. */
export interface ExamCategory {
  id: string;
  name: string;
  minPercent: number;
}

export interface ExamConfig {
  /** Optional display name of the external exam, e.g. "Technical Aptitude Test". */
  examName?: string;
  /** Used when the file has no Total column. */
  maxMarks: number | null;
  /** When set, pass/fail is calculated from it; otherwise the file's own
   *  Result/Status column is used (if any). */
  passPercent: number | null;
  categories: ExamCategory[];
  eligibility: ExamEligibility;
}

/** Where a result's rows were read from. `pdf-text` = a PDF's own text, read
 *  on the server; `ocr` = a scan (or a PDF whose text held no table) read by
 *  the AI — never guaranteed correct, so the preview says so (B14). */
export type ExamSource = "excel" | "csv" | "pdf-text" | "ocr";

export const EXAM_SOURCE_LABEL: Record<ExamSource, string> = {
  excel: "Excel",
  csv: "CSV",
  "pdf-text": "PDF text",
  ocr: "OCR",
};

/** One stored exam attempt. Pass/fail and category are DERIVED at read time
 *  from the stage's current config (see lib/exam/scoring.ts), so editing the
 *  bands never leaves stored results out of sync. */
export interface ExamResult {
  id: string;
  jobId: string;
  stageId: string;
  applicationId: string;
  candidateId: string;
  /** The import batch this attempt came from. */
  importId: string;
  /** 1-based, per (application, stage). A re-import adds a new attempt. */
  attempt: number;
  absent: boolean;
  obtained: number | null;
  total: number | null;
  percentage: number | null;
  /** The file's own pass/fail, if it had a Result/Status column. */
  fileResult: "pass" | "fail" | null;
  fileCategory?: string | null;
  correct?: number | null;
  incorrect?: number | null;
  rank?: string | null;
  /** Roll no. / enrollment id as written in the file (display only). */
  externalId?: string | null;
  attemptLabel?: string | null;
  source: ExamSource;
  /** Row number in the uploaded file (1-based, header = row 1). */
  sourceRow: number;
  createdAt: string;
}

export interface ExamImport {
  id: string;
  jobId: string;
  stageId: string;
  /** Snapshot of the stage name at import time. */
  stageName: string;
  fileName: string;
  source: ExamSource;
  /** Data rows detected in the file. */
  rowCount: number;
  imported: number;
  unmatched: number;
  needsReview: number;
  excluded: number;
  invalid: number;
  importedBy: string;
  /** Who imported it, by name (the server fills it in). */
  importedByName?: string;
  /** The imported file in storage — null once the job closed and it was deleted. */
  fileKey?: string | null;
  /** SHA-256 of the file as uploaded: the same file is recognised again. */
  fileSha256?: string | null;
  createdAt: string;
}

/** One row the recruiter confirmed for import — what the client sends. */
export interface ExamImportRowInput {
  applicationId: string;
  absent: boolean;
  obtained: number | null;
  total: number | null;
  percentage: number | null;
  fileResult: "pass" | "fail" | null;
  fileCategory?: string | null;
  correct?: number | null;
  incorrect?: number | null;
  rank?: string | null;
  externalId?: string | null;
  attemptLabel?: string | null;
  sourceRow: number;
}

export interface ExamImportInput {
  jobId: string;
  stageId: string;
  fileName: string;
  source: ExamSource;
  /** The checked upload (tmp/…) of the file these rows were read from — it is
   *  kept in storage until the job closes. */
  fileKey: string;
  rowCount: number;
  rows: ExamImportRowInput[];
  /** Counts shown in the preview, stored on the batch for the summary. */
  unmatched: number;
  needsReview: number;
  excluded: number;
  invalid: number;
}

export type PassFail = "pass" | "fail" | null;
