// Column normalization + mapping — pure.
//
// Exam software exports use all kinds of headers ("Candidate Name", "Student
// Name", "Marks Obtained (out of 50)", "Score (%)"…). This layer recognises
// common variants and proposes a mapping from our fields to the file's
// columns. It is deliberately CONSERVATIVE: only exact matches of a known
// variant (after normalising case, spacing and punctuation) are mapped, and
// when two columns look like the same field NEITHER is mapped — the recruiter
// picks. A wrong column is never mapped silently.

export type ExamField =
  | "applicationId"
  | "candidateId"
  | "rollNo"
  | "name"
  | "firstName"
  | "lastName"
  | "email"
  | "examName"
  | "attempt"
  | "obtained"
  | "total"
  | "percentage"
  | "correct"
  | "incorrect"
  | "result"
  | "attendance"
  | "rank"
  | "category";

export interface FieldDef {
  field: ExamField;
  label: string;
  /** Normalised header variants (see headerKey). */
  variants: string[];
}

export const EXAM_FIELDS: FieldDef[] = [
  { field: "applicationId", label: "Application ID", variants: ["applicationid", "appid", "applicationno", "applicationnumber", "hirelensid"] },
  { field: "candidateId", label: "Candidate ID", variants: ["candidateid", "studentid", "userid", "applicantid", "candidateno", "candidatecode"] },
  { field: "rollNo", label: "Roll no. / Enrollment ID", variants: ["rollno", "rollnumber", "roll", "enrollmentid", "enrollmentno", "enrollmentnumber", "enrolmentid", "enrolmentno", "enrolmentnumber", "registrationno", "registrationnumber", "regno", "hallticketno", "hallticket", "seatno"] },
  { field: "name", label: "Candidate name", variants: ["name", "candidatename", "studentname", "fullname", "applicantname", "nameofcandidate", "nameofstudent", "candidate", "student"] },
  { field: "firstName", label: "First name", variants: ["firstname", "givenname", "fname"] },
  { field: "lastName", label: "Last name", variants: ["lastname", "surname", "familyname", "lname"] },
  { field: "email", label: "Email", variants: ["email", "emailaddress", "emailid", "mail", "mailid", "candidateemail", "studentemail", "emailaddr"] },
  { field: "examName", label: "Exam name", variants: ["exam", "examname", "testname", "test", "assessment", "assessmentname", "paper", "papername", "quizname"] },
  { field: "attempt", label: "Attempt", variants: ["attempt", "attemptno", "attemptnumber", "attemptid", "sessionid"] },
  { field: "obtained", label: "Obtained marks", variants: ["marks", "score", "obtainedmarks", "marksobtained", "totalscore", "scored", "points", "securedmarks", "markssecured", "obtained", "totalmarksobtained", "yourscore"] },
  { field: "total", label: "Total marks", variants: ["total", "totalmarks", "maxmarks", "maximummarks", "fullmarks", "outof", "maxscore", "maximumscore", "totalpoints", "maxpoints"] },
  { field: "percentage", label: "Percentage", variants: ["percentage", "percent", "pct", "scorepercentage", "percentagescore", "percentageobtained"] },
  { field: "correct", label: "Correct answers", variants: ["correct", "correctanswers", "noofcorrect", "right", "rightanswers", "correctcount"] },
  { field: "incorrect", label: "Incorrect answers", variants: ["incorrect", "incorrectanswers", "wrong", "wronganswers", "noofincorrect", "noofwrong", "incorrectcount"] },
  { field: "result", label: "Pass / fail", variants: ["result", "status", "passfail", "outcome", "qualified", "finalresult", "resultstatus"] },
  { field: "attendance", label: "Attendance", variants: ["attendance", "present", "presentabsent", "attended", "attendancestatus"] },
  { field: "rank", label: "Rank", variants: ["rank", "position", "overallrank", "meritrank"] },
  { field: "category", label: "Category / grade", variants: ["category", "grade", "band", "level", "division"] },
];

export const FIELD_LABEL = Object.fromEntries(EXAM_FIELDS.map((f) => [f.field, f.label])) as Record<ExamField, string>;

/** Field → column index, or null when that field isn't in the file. */
export type ColumnMapping = Record<ExamField, number | null>;

export function emptyMapping(): ColumnMapping {
  return Object.fromEntries(EXAM_FIELDS.map((f) => [f.field, null])) as ColumnMapping;
}

/** "Marks Obtained (out of 50)" → "marksobtained"; "E-mail ID" → "emailid". */
export function headerKey(header: string, keepParens = false): string {
  const base = keepParens ? header : header.replace(/\(.*?\)|\[.*?\]/g, " ");
  return base.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
}

/** Headers that must never be taken for a percentage or a score. */
const NEVER = new Set(["percentile", "sno", "srno", "slno", "serialno", "sr", "no", "index", "date", "time", "duration", "timetaken", "phone", "mobile"]);

export function fieldForHeader(header: string): ExamField | null {
  const key = headerKey(header);
  const full = headerKey(header, true);
  if (NEVER.has(key) || /percentile/.test(full)) return null;
  // "%" anywhere in the header ("%", "Score (%)", "Marks %") means a percentage.
  if (header.includes("%")) return "percentage";
  if (!key && !full) return null;
  for (const def of EXAM_FIELDS) {
    if (def.variants.includes(key) || def.variants.includes(full)) return def.field;
  }
  return null;
}

export interface MappingConflict {
  field: ExamField;
  columns: number[];
}

export interface DetectedMapping {
  mapping: ColumnMapping;
  /** Two or more columns looked like the same field — none of them mapped. */
  conflicts: MappingConflict[];
  /** Columns that matched no known field (shown as "ignored"). */
  ignored: number[];
}

export function detectMapping(headers: string[]): DetectedMapping {
  const hits = new Map<ExamField, number[]>();
  const ignored: number[] = [];
  headers.forEach((h, i) => {
    const f = fieldForHeader(h ?? "");
    if (!f) {
      if (String(h ?? "").trim()) ignored.push(i);
      return;
    }
    hits.set(f, [...(hits.get(f) ?? []), i]);
  });

  const mapping = emptyMapping();
  const conflicts: MappingConflict[] = [];
  for (const [field, cols] of hits) {
    if (cols.length === 1) mapping[field] = cols[0]!;
    else conflicts.push({ field, columns: cols });
  }
  return { mapping, conflicts, ignored };
}

/** How many cells of a row look like known headers — used to find the
 *  header row when an export has title lines above it. */
export function headerScore(row: string[]): number {
  return new Set(row.map((c) => fieldForHeader(String(c ?? ""))).filter(Boolean)).size;
}

/** The first row (within the first 15) that looks most like a header. */
export function findHeaderRow(rows: string[][]): number {
  let best = -1;
  let bestScore = 0;
  rows.slice(0, 15).forEach((r, i) => {
    const s = headerScore(r);
    if (s > bestScore) {
      best = i;
      bestScore = s;
    }
  });
  if (bestScore >= 2) return best;
  // No recognisable header: fall back to the first non-empty row, and let the
  // mapping step ask the recruiter.
  return Math.max(0, rows.findIndex((r) => r.some((c) => String(c ?? "").trim())));
}

export interface MappingIssue {
  level: "error" | "warning";
  message: string;
}

/**
 * Is this mapping good enough to import? Blocking errors: no way to identify
 * a candidate, no marks, marks with no total, one column used twice.
 */
export function validateMapping(
  mapping: ColumnMapping,
  opts: { maxMarks: number | null; headers: string[]; conflicts?: MappingConflict[] }
): MappingIssue[] {
  const issues: MappingIssue[] = [];
  const has = (f: ExamField) => mapping[f] != null;
  const col = (i: number) => `"${opts.headers[i] || `Column ${i + 1}`}"`;

  for (const c of opts.conflicts ?? []) {
    if (!has(c.field)) {
      issues.push({
        level: "error",
        message: `${c.columns.map(col).join(" and ")} both look like ${FIELD_LABEL[c.field]} — choose which one to use.`,
      });
    }
  }

  const used = new Map<number, ExamField[]>();
  for (const def of EXAM_FIELDS) {
    const i = mapping[def.field];
    if (i != null) used.set(i, [...(used.get(i) ?? []), def.field]);
  }
  for (const [i, fields] of used) {
    if (fields.length > 1) {
      issues.push({
        level: "error",
        message: `${col(i)} is mapped to ${fields.map((f) => FIELD_LABEL[f]).join(" and ")} — a column can feed only one field.`,
      });
    }
  }

  const ids = has("applicationId") || has("candidateId") || has("rollNo");
  const names = has("name") || has("firstName");
  if (!ids && !has("email") && !names) {
    issues.push({
      level: "error",
      message: "No column identifies the candidate. Map an ID, Email or Name column.",
    });
  } else if (!ids && !has("email")) {
    issues.push({
      level: "warning",
      message: "Only names identify candidates, so matching is by exact name. Anything ambiguous goes to Needs review.",
    });
  }

  if (!has("obtained") && !has("percentage")) {
    issues.push({ level: "error", message: "No marks column found. Map Obtained marks or Percentage." });
  } else if (has("obtained") && !has("total") && !has("percentage") && opts.maxMarks == null) {
    issues.push({
      level: "error",
      message: "Marks are mapped but there's no Total column, and this exam stage has no Maximum marks. Map a Total column or set Maximum marks on the stage.",
    });
  }

  if (has("rollNo") && !has("applicationId") && !has("candidateId")) {
    issues.push({
      level: "warning",
      message: "Roll numbers are used only when they equal a HireLens application or candidate ID.",
    });
  }
  return issues;
}
