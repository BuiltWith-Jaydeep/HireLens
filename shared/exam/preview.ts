// The import preview — pure. Combines the separate steps into what the
// recruiter reviews BEFORE anything is written:
//   sheet → header row → column mapping → parsed rows (normalize.ts)
//         → candidate matches (matching.ts) → scores/categories (scoring.ts)
//         → the recruiter's per-row decisions (exclude / assign)
// Only rows whose final status is "ready" are sent to the adapter on
// confirm; the adapter re-checks every one of them.

import type {
  Application,
  ExamConfig,
  ExamImportRowInput,
  ExamResult,
  Job,
  PassFail,
  PipelineStage,
} from "../types/index.js";
import { detectMapping, findHeaderRow, validateMapping, type ColumnMapping, type DetectedMapping, type MappingIssue } from "./columns.js";
import { checkEligibility } from "./eligibility.js";
import { matchRows, type MatchCandidate, type RowMatch } from "./matching.js";
import { isFooterOrEmpty, parseRows, type ParsedRow } from "./normalize.js";
import { categorize, passFail, resolveScore, type ResolvedScore } from "./scoring.js";

/** One sheet as read from the file (the client's extract.ts or the server's PDF text). */
export interface ExtractedSheet {
  name: string;
  rows: string[][];
  /** The row number each row has in the file (1-based), so the preview can
   *  say "row 14" and mean the row the recruiter sees in Excel. */
  rowNumbers: number[];
}

export interface SheetTable {
  headers: string[];
  rows: string[][];
  rowNumbers: number[];
  /** 1-based row number of the header in the file. */
  headerRowNumber: number;
}

export function tableFromSheet(sheet: ExtractedSheet): SheetTable {
  const h = findHeaderRow(sheet.rows);
  const headers = sheet.rows[h] ?? [];
  const rows: string[][] = [];
  const rowNumbers: number[] = [];
  sheet.rows.slice(h + 1).forEach((r, i) => {
    if (isFooterOrEmpty(r)) return;
    rows.push(r);
    rowNumbers.push(sheet.rowNumbers[h + 1 + i]!);
  });
  return { headers, rows, rowNumbers, headerRowNumber: sheet.rowNumbers[h] ?? 1 };
}

export function initialMapping(table: SheetTable): DetectedMapping {
  return detectMapping(table.headers);
}

export type RowDecision = { kind: "exclude" } | { kind: "assign"; applicationId: string };

export type PreviewStatus = "ready" | "needs-review" | "unmatched" | "invalid" | "excluded";

export interface PreviewRow {
  parsed: ParsedRow;
  match: RowMatch;
  score: ResolvedScore;
  pass: PassFail;
  category: string | null;
  status: PreviewStatus;
  applicationId: string | null;
  matchedBy: RowMatch["matchedBy"] | "manual";
  /** The attempt number this row would create (previous attempts are kept). */
  attempt: number | null;
  /** Why the row can't be imported as it is. */
  problems: string[];
  warnings: string[];
}

export interface ExamPreview {
  rows: PreviewRow[];
  counts: Record<PreviewStatus, number> & { detected: number };
  mappingIssues: MappingIssue[];
  /** Ready rows for candidates who already have a result for this stage. */
  newAttempts: number;
  /** Warnings about the file as a whole (e.g. a different exam name). */
  fileWarnings: string[];
  commitRows: ExamImportRowInput[];
}

export interface PreviewContext {
  job: Pick<Job, "id" | "pipeline">;
  stage: PipelineStage & { exam: ExamConfig };
  /** THIS job's applications only. */
  apps: Application[];
  /** THIS job's stored exam results. */
  existing: ExamResult[];
}

/** Every application of the job, with its eligibility for this exam. */
export function matchCandidates(ctx: PreviewContext): MatchCandidate[] {
  return ctx.apps
    .filter((a) => a.jobId === ctx.job.id)
    .map((a) => ({
      applicationId: a.id,
      candidateId: a.candidateId,
      name: a.candidateName,
      email: a.candidateEmail,
      stageName: a.stage.name,
      eligibility: checkEligibility(ctx.job, ctx.stage.id, a),
    }));
}

export function buildPreview(
  table: SheetTable,
  mapping: ColumnMapping,
  conflicts: DetectedMapping["conflicts"],
  ctx: PreviewContext,
  decisions: Record<number, RowDecision> = {}
): ExamPreview {
  const config = ctx.stage.exam;
  const mappingIssues = validateMapping(mapping, { maxMarks: config.maxMarks, headers: table.headers, conflicts });
  const parsed = parseRows(table.rows, mapping, table.rowNumbers);
  const candidates = matchCandidates(ctx);
  const byApp = new Map(candidates.map((c) => [c.applicationId, c]));
  const matches = matchRows(parsed, candidates);

  const attempts = new Map<string, number>();
  for (const r of ctx.existing) {
    if (r.stageId !== ctx.stage.id || r.jobId !== ctx.job.id) continue;
    attempts.set(r.applicationId, Math.max(attempts.get(r.applicationId) ?? 0, r.attempt));
  }

  let rows: PreviewRow[] = parsed.map((p, i) => {
    const match = matches[i]!;
    const score = resolveScore(p, config);
    const decision = decisions[p.index];
    const warnings = [...p.warnings, ...(score.warning ? [score.warning] : [])];
    if (p.examName && config.examName?.trim() && p.examName.trim().toLowerCase() !== config.examName.trim().toLowerCase()) {
      warnings.push(`The file says exam "${p.examName}" but this stage is "${config.examName}".`);
    }
    const problems = [...p.errors, ...(score.error ? [score.error] : [])];

    let applicationId = match.status === "matched" ? match.applicationId : null;
    let matchedBy: PreviewRow["matchedBy"] = match.matchedBy;
    let status: PreviewStatus = match.status === "matched" ? "ready" : match.status;

    if (decision?.kind === "exclude") status = "excluded";
    else if (decision?.kind === "assign") {
      const c = byApp.get(decision.applicationId);
      if (c && c.eligibility.ok) {
        applicationId = c.applicationId;
        matchedBy = "manual";
        status = "ready";
      }
    }
    if (status === "ready" && problems.length) status = "invalid";

    const pct = score.percentage;
    const absent = p.absent;
    return {
      parsed: p,
      match,
      score,
      pass: passFail({ absent, percentage: pct, fileResult: p.fileResult }, config),
      category: absent ? null : categorize(pct, config.categories),
      status,
      applicationId: status === "excluded" ? null : applicationId,
      matchedBy,
      attempt: applicationId ? (attempts.get(applicationId) ?? 0) + 1 : null,
      problems,
      warnings,
    };
  });

  // A manual assignment must not create a second row for the same applicant.
  const seen = new Map<string, number>();
  rows = rows.map((r) => {
    if (r.status !== "ready" || !r.applicationId) return r;
    const prev = seen.get(r.applicationId);
    if (prev == null) {
      seen.set(r.applicationId, r.parsed.rowNumber);
      return r;
    }
    return {
      ...r,
      status: "needs-review",
      problems: [...r.problems, `Row ${prev} is already assigned to this applicant — exclude one of the two.`],
    };
  });

  const counts = { ready: 0, "needs-review": 0, unmatched: 0, invalid: 0, excluded: 0, detected: rows.length };
  for (const r of rows) counts[r.status] += 1;

  const fileWarnings: string[] = [];
  const examNames = [...new Set(parsed.map((p) => p.examName?.trim()).filter(Boolean))];
  if (examNames.length > 1) {
    fileWarnings.push(`This file mentions ${examNames.length} different exams (${examNames.join(", ")}). Check you uploaded the right export for this stage.`);
  }
  if (!rows.length) fileWarnings.push("A header row was found but there are no result rows under it.");

  const ready = rows.filter((r) => r.status === "ready");
  const blocked = mappingIssues.some((i) => i.level === "error");
  return {
    rows,
    counts,
    mappingIssues,
    newAttempts: ready.filter((r) => (r.attempt ?? 1) > 1).length,
    fileWarnings,
    commitRows: blocked
      ? []
      : ready.map((r) => ({
          applicationId: r.applicationId!,
          absent: r.parsed.absent,
          obtained: r.score.obtained,
          total: r.score.total,
          percentage: r.score.percentage,
          fileResult: r.parsed.fileResult,
          fileCategory: r.parsed.fileCategory,
          correct: r.parsed.correct,
          incorrect: r.parsed.incorrect,
          rank: r.parsed.rank,
          externalId: r.parsed.externalId,
          attemptLabel: r.parsed.attemptLabel,
          sourceRow: r.parsed.rowNumber,
        })),
  };
}
