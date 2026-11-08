// Exam score calculation + categorisation — pure, no React, no store.
//
// Kept apart from extraction (extract.ts / mockOcr.ts), column mapping
// (columns.ts), candidate matching (matching.ts) and Kanban state (the
// adapter): this file only turns marks into a percentage, a pass/fail and a
// category, using the exam stage's OWN configuration. Nothing is hard-coded
// except the editable default bands a new exam stage starts with.

import { LABEL_MESSAGE, isLabel } from "../validation/fieldRules.js";
import type {
  ExamCategory,
  ExamConfig,
  ExamResult,
  PassFail,
} from "../types/index.js";

export const EXAM_NAME_MAX = 60;
export const CATEGORY_NAME_MAX = 24;
export const MAX_CATEGORIES = 8;

let catSeq = 0;
export function newCategoryId(): string {
  catSeq += 1;
  return `cat-${Date.now().toString(36)}${catSeq}`;
}

/** The starting bands for a new exam stage — the recruiter can rename,
 *  re-threshold, add or remove every one of them. */
export function defaultCategories(): ExamCategory[] {
  return [
    { id: newCategoryId(), name: "Excellent", minPercent: 90 },
    { id: newCategoryId(), name: "Good", minPercent: 75 },
    { id: newCategoryId(), name: "Average", minPercent: 60 },
    { id: newCategoryId(), name: "Low", minPercent: 0 },
  ];
}

export function defaultExamConfig(): ExamConfig {
  return {
    examName: "",
    maxMarks: null,
    passPercent: null,
    categories: defaultCategories(),
    eligibility: "in-stage",
  };
}

// ------------------------------------------------------------ validation ---

export function validateExamConfig(config: ExamConfig): string[] {
  const issues: string[] = [];
  if ((config.examName ?? "").trim().length > EXAM_NAME_MAX) {
    issues.push(`Keep the exam name under ${EXAM_NAME_MAX} characters.`);
  }
  if (!isLabel(config.examName ?? "")) issues.push(`Exam name: ${LABEL_MESSAGE.toLowerCase()}`);
  if (config.maxMarks != null && (!Number.isFinite(config.maxMarks) || config.maxMarks <= 0)) {
    issues.push("Maximum marks must be a number above 0.");
  }
  if (
    config.passPercent != null &&
    (!Number.isFinite(config.passPercent) || config.passPercent < 0 || config.passPercent > 100)
  ) {
    issues.push("The pass mark must be between 0 and 100%.");
  }
  if (config.categories.length > MAX_CATEGORIES) {
    issues.push(`Keep it to ${MAX_CATEGORIES} categories or fewer.`);
  }
  const names = new Set<string>();
  const mins = new Set<number>();
  for (const c of config.categories) {
    const name = c.name.trim();
    if (!name) issues.push("Give every category a name.");
    else if (!isLabel(name)) issues.push(`Category names: ${LABEL_MESSAGE.toLowerCase()}`);
    else if (name.length > CATEGORY_NAME_MAX) {
      issues.push(`Keep category names under ${CATEGORY_NAME_MAX} characters.`);
    }
    if (!Number.isFinite(c.minPercent) || c.minPercent < 0 || c.minPercent > 100) {
      issues.push(`"${name || "A category"}" needs a minimum between 0 and 100%.`);
    }
    const key = name.toLowerCase();
    if (key && names.has(key)) issues.push("Two categories can't share a name.");
    names.add(key);
    if (mins.has(c.minPercent)) issues.push("Two categories can't start at the same %.");
    mins.add(c.minPercent);
  }
  return [...new Set(issues)];
}

// ----------------------------------------------------------------- score ---

export interface ScoreInput {
  absent: boolean;
  obtained: number | null;
  total: number | null;
  percentage: number | null;
}

export interface ResolvedScore {
  obtained: number | null;
  total: number | null;
  percentage: number | null;
  /** Where the total came from — shown in the preview so nothing is hidden. */
  totalSource: "file" | "stage" | null;
  /** Blocking: the row can't be imported as it is. */
  error?: string;
  /** Non-blocking notes shown next to the row. */
  warning?: string | undefined;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Work out obtained / total / percentage for one row. The order is:
 *   total  = the file's Total column → else the stage's Maximum marks
 *   %      = obtained ÷ total        → else the file's Percentage column
 * Nothing is ever guessed: a row with marks but no way to know the total is
 * an error, not a silent 100.
 */
export function resolveScore(row: ScoreInput, config: Pick<ExamConfig, "maxMarks">): ResolvedScore {
  if (row.absent) {
    return { obtained: null, total: null, percentage: null, totalSource: null };
  }

  const total = row.total ?? config.maxMarks ?? null;
  const totalSource = row.total != null ? "file" : config.maxMarks != null ? "stage" : null;
  const fail = (error: string): ResolvedScore => ({
    obtained: row.obtained,
    total,
    percentage: null,
    totalSource,
    error,
  });

  if (row.obtained != null) {
    if (row.obtained < 0) return fail("Marks can't be negative.");
    if (total != null) {
      if (total <= 0) return fail("Total marks must be above 0.");
      if (row.obtained > total) {
        return fail(`Marks (${row.obtained}) are higher than the total (${total}).`);
      }
      const pct = round2((row.obtained / total) * 100);
      const warning =
        row.percentage != null && Math.abs(row.percentage - pct) > 1
          ? `The file says ${row.percentage}% but ${row.obtained}/${total} is ${pct}% — using ${pct}%.`
          : undefined;
      return { obtained: row.obtained, total, percentage: pct, totalSource, warning };
    }
    if (row.percentage != null) {
      if (row.percentage < 0 || row.percentage > 100) return fail("Percentage must be between 0 and 100.");
      return { obtained: row.obtained, total: null, percentage: round2(row.percentage), totalSource: null };
    }
    return fail("No total marks — map a Total column or set Maximum marks on this exam stage.");
  }

  if (row.percentage != null) {
    if (row.percentage < 0 || row.percentage > 100) return fail("Percentage must be between 0 and 100.");
    return { obtained: null, total, percentage: round2(row.percentage), totalSource };
  }
  return fail("No marks or percentage in this row.");
}

// ------------------------------------------------------ pass / category ---

/** Stage pass mark wins; without one, the file's own Result column is used. */
export function passFail(
  result: { absent: boolean; percentage: number | null; fileResult: PassFail },
  config: Pick<ExamConfig, "passPercent">
): PassFail {
  if (result.absent) return null;
  if (config.passPercent != null && result.percentage != null) {
    return result.percentage >= config.passPercent ? "pass" : "fail";
  }
  return result.fileResult ?? null;
}

export function passSource(
  result: { absent: boolean; percentage: number | null; fileResult: PassFail },
  config: Pick<ExamConfig, "passPercent">
): "stage" | "file" | null {
  if (result.absent) return null;
  if (config.passPercent != null && result.percentage != null) return "stage";
  return result.fileResult ? "file" : null;
}

/** The highest band whose minimum the percentage reaches. */
export function categorize(
  percentage: number | null,
  categories: ExamCategory[]
): string | null {
  if (percentage == null) return null;
  const band = [...categories]
    .sort((a, b) => b.minPercent - a.minPercent)
    .find((c) => percentage >= c.minPercent);
  return band?.name.trim() || null;
}

// --------------------------------------------------------------- reading ---

/** A stored attempt with its derived pass/fail + category. */
export interface ExamResultView extends ExamResult {
  pass: PassFail;
  category: string | null;
}

export function viewResult(result: ExamResult, config: ExamConfig): ExamResultView {
  return {
    ...result,
    pass: passFail(result, config),
    category: categorize(result.percentage, config.categories),
  };
}

export const resultKey = (applicationId: string, stageId: string) => `${applicationId}::${stageId}`;

/** Latest attempt per (application, stage). */
export function latestResults(results: ExamResult[]): Map<string, ExamResult> {
  const map = new Map<string, ExamResult>();
  for (const r of results) {
    const key = resultKey(r.applicationId, r.stageId);
    const prev = map.get(key);
    if (!prev || r.attempt > prev.attempt) map.set(key, r);
  }
  return map;
}

export interface ExamStageStats {
  /** Cards currently sitting in the exam column. */
  inStage: number;
  /** Applications with at least one result for this stage. */
  withResult: number;
  attended: number;
  absent: number;
  passed: number;
  failed: number;
  /** Cards in the column that have no result yet. */
  awaiting: number;
}

export function examStageStats(
  stageId: string,
  config: ExamConfig,
  apps: { id: string; stageId: string }[],
  results: ExamResult[]
): ExamStageStats {
  const latest = [...latestResults(results.filter((r) => r.stageId === stageId)).values()];
  const inStage = apps.filter((a) => a.stageId === stageId);
  const has = new Set(latest.map((r) => r.applicationId));
  const views = latest.map((r) => viewResult(r, config));
  return {
    inStage: inStage.length,
    withResult: latest.length,
    attended: views.filter((r) => !r.absent).length,
    absent: views.filter((r) => r.absent).length,
    passed: views.filter((r) => r.pass === "pass").length,
    failed: views.filter((r) => r.pass === "fail").length,
    awaiting: inStage.filter((a) => !has.has(a.id)).length,
  };
}

/** "42/50 · 84%" style text for a result. */
export function formatMarks(r: Pick<ExamResult, "absent" | "obtained" | "total" | "percentage">): string {
  if (r.absent) return "Absent";
  const marks = r.obtained != null && r.total != null ? `${r.obtained}/${r.total}` : r.obtained != null ? `${r.obtained} marks` : null;
  const pct = r.percentage != null ? `${r.percentage}%` : null;
  return [marks, pct].filter(Boolean).join(" · ") || "—";
}
