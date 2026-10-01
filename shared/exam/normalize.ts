// Row normalization — pure. Applies a ColumnMapping to raw text cells and
// turns them into typed values ("45/50", "84 %", "AB", "Passed"…). It knows
// nothing about candidates, stages or scores: matching and score calculation
// happen later, in their own modules.

import type { ColumnMapping, ExamField } from "./columns.js";

export interface ParsedRow {
  /** Index in the data rows (0-based). */
  index: number;
  /** Row number as the recruiter sees it in the file (1-based). */
  rowNumber: number;
  /** Every ID-like value in the row (application / candidate / roll no.). */
  ids: string[];
  name: string | null;
  email: string | null;
  externalId: string | null;
  examName: string | null;
  attemptLabel: string | null;
  obtained: number | null;
  total: number | null;
  percentage: number | null;
  absent: boolean;
  fileResult: "pass" | "fail" | null;
  fileCategory: string | null;
  correct: number | null;
  incorrect: number | null;
  rank: string | null;
  /** Blocking problems with this row's values. */
  errors: string[];
  warnings: string[];
}

const ABSENT = new Set(["ab", "abs", "absent", "a", "notattended", "didnotattend", "noshow", "notappeared", "na-absent"]);
const PRESENT = new Set(["p", "present", "yes", "y", "attended", "appeared"]);
const PASS = new Set(["pass", "passed", "p", "qualified", "cleared", "selected", "shortlisted", "yes", "y", "success"]);
const FAIL = new Set(["fail", "failed", "f", "notqualified", "disqualified", "notcleared", "rejected", "no", "n", "unsuccessful"]);
const BLANK = new Set(["", "-", "--", "na", "n/a", "nil", "null", "none"]);

const key = (v: string) => v.toLowerCase().replace(/[^a-z/-]/g, "");

export function cellText(v: unknown): string {
  return String(v ?? "").replace(/\s+/g, " ").trim();
}

export function isBlank(v: string): boolean {
  return BLANK.has(v.toLowerCase());
}

/** "45", "45.5", "1,234", "45 marks" → number; anything else → NaN. */
export function parseNumber(raw: string): number {
  const t = raw.replace(/,/g, "").replace(/\s*(marks?|pts?|points?)$/i, "").trim();
  if (!/^[-+]?\d+(\.\d+)?$/.test(t)) return Number.NaN;
  return Number(t);
}

export function normalizeEmail(raw: string): string | null {
  const t = raw.trim().toLowerCase().replace(/^mailto:/, "");
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? t : null;
}

/** Case/space/punctuation-insensitive AND word-order-insensitive name key:
 *  "  SHARMA,  Priya. " and "Priya Sharma" give the same key. */
export function nameKey(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(" ");
}

export function parseRows(rows: string[][], mapping: ColumnMapping, rowNumbers: number[]): ParsedRow[] {
  const get = (row: string[], f: ExamField): string => {
    const i = mapping[f];
    return i == null ? "" : cellText(row[i]);
  };

  return rows.map((row, index) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const num = (f: ExamField, label: string): number | null => {
      const raw = get(row, f);
      if (isBlank(raw)) return null;
      const n = parseNumber(raw.replace(/%$/, ""));
      if (Number.isNaN(n)) {
        errors.push(`${label} "${raw}" isn't a number.`);
        return null;
      }
      return n;
    };

    // ---- identity ----
    const ids = (["applicationId", "candidateId", "rollNo"] as ExamField[])
      .map((f) => get(row, f))
      .filter((v) => !isBlank(v));
    const first = get(row, "firstName");
    const last = get(row, "lastName");
    const name = get(row, "name") || [first, last].filter(Boolean).join(" ") || null;
    const rawEmail = get(row, "email");
    let email: string | null = null;
    if (!isBlank(rawEmail)) {
      email = normalizeEmail(rawEmail);
      if (!email) warnings.push(`"${rawEmail}" isn't a valid email, so it's ignored for matching.`);
    }

    // ---- attendance / result ----
    const attendance = key(get(row, "attendance"));
    const resultRaw = get(row, "result");
    const result = key(resultRaw);
    const obtainedRaw = get(row, "obtained");
    // In an Attendance column a plain "No" also means absent.
    let absent =
      ABSENT.has(attendance) || attendance === "no" || attendance === "n" ||
      ABSENT.has(result) || ABSENT.has(key(obtainedRaw));
    if (attendance && PRESENT.has(attendance)) absent = false;

    // ---- marks: "45/50" carries both obtained and total ----
    let obtained: number | null = null;
    let total: number | null = null;
    const slash = obtainedRaw.match(/^\s*([\d.,]+)\s*\/\s*([\d.,]+)\s*$/);
    if (absent) {
      obtained = null;
    } else if (slash) {
      obtained = parseNumber(slash[1]!);
      total = parseNumber(slash[2]!);
    } else if (!isBlank(obtainedRaw)) {
      if (/%\s*$/.test(obtainedRaw) && mapping.percentage == null) {
        // The "Score" column actually holds a percentage.
        warnings.push(`"${obtainedRaw}" looks like a percentage — read as ${obtainedRaw.replace(/\s*%$/, "")}%.`);
      }
      obtained = num("obtained", "Marks");
    }
    if (!absent && mapping.total != null) {
      const t = num("total", "Total");
      if (t != null) {
        if (total != null && t !== total) warnings.push(`Marks say out of ${total} but Total says ${t} — using ${t}.`);
        total = t;
      }
    }
    let percentage = absent ? null : num("percentage", "Percentage");
    if (!absent && percentage == null && obtained != null && /%\s*$/.test(obtainedRaw) && mapping.percentage == null) {
      percentage = obtained;
      obtained = null;
    }

    let fileResult: "pass" | "fail" | null = null;
    if (!absent && result) {
      if (PASS.has(result)) fileResult = "pass";
      else if (FAIL.has(result)) fileResult = "fail";
      else if (!isBlank(resultRaw)) warnings.push(`Result "${resultRaw}" isn't a recognised pass/fail value — ignored.`);
    }

    if (!absent && obtained == null && percentage == null && !errors.length) {
      errors.push("No marks — leave the row out, or mark it Absent in the file.");
    }
    if (!ids.length && !email && !name) errors.push("No name, email or ID in this row.");

    const optionalText = (f: ExamField) => {
      const v = get(row, f);
      return isBlank(v) ? null : v;
    };

    return {
      index,
      rowNumber: rowNumbers[index] ?? index + 1,
      ids,
      name,
      email,
      externalId: optionalText("rollNo"),
      examName: optionalText("examName"),
      attemptLabel: optionalText("attempt"),
      obtained,
      total,
      percentage,
      absent,
      fileResult,
      fileCategory: optionalText("category"),
      correct: absent ? null : num("correct", "Correct answers"),
      incorrect: absent ? null : num("incorrect", "Incorrect answers"),
      rank: optionalText("rank"),
      errors,
      warnings,
    };
  });
}

/** Rows that are completely empty (or a trailing "Total/Average" footer). */
export function isFooterOrEmpty(row: string[]): boolean {
  const cells = row.map(cellText).filter((c) => c);
  if (!cells.length) return true;
  return cells.length <= 3 && /^(total|grand total|average|avg|mean|summary|count)\b/i.test(cells[0]!);
}
