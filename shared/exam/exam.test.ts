// Pure exam modules, each tested on its own concern: column mapping,
// row normalization, score calculation/categorisation, matching, preview.

import { describe, expect, it } from "vitest";
import { detectMapping, findHeaderRow, validateMapping, type ColumnMapping } from "./columns.js";
import { nameKey, parseRows, type ParsedRow } from "./normalize.js";
import { categorize, defaultExamConfig, passFail, resolveScore, validateExamConfig } from "./scoring.js";
import { matchRows, type MatchCandidate } from "./matching.js";
import { buildPreview, tableFromSheet } from "./preview.js";
import { checkEligibility } from "./eligibility.js";
import { parseTextTable } from "./textTable.js";
import type { Application, ExamConfig, PipelineStage } from "../types/index.js";

const cfg = (over: Partial<ExamConfig> = {}): ExamConfig => ({ ...defaultExamConfig(), ...over });

// ------------------------------------------------------------- mapping ---

describe("column mapping (scenario 7: different column names)", () => {
  it.each([
    [["Name", "Email", "Marks", "Total"], { name: 0, email: 1, obtained: 2, total: 3 }],
    [["Candidate Name", "Email Address", "Obtained Marks", "Total Marks"], { name: 0, email: 1, obtained: 2, total: 3 }],
    [["Student Name", "E-mail ID", "Score", "Max Marks", "Result"], { name: 0, email: 1, obtained: 2, total: 3, result: 4 }],
    [["Roll No", "Full Name", "Marks Obtained (out of 50)", "Percentage"], { rollNo: 0, name: 1, obtained: 2, percentage: 3 }],
    [["Candidate ID", "Score (%)", "Status"], { candidateId: 0, percentage: 1, result: 2 }],
    [["Enrollment Number", "First Name", "Last Name", "%", "Pass/Fail"], { rollNo: 0, firstName: 1, lastName: 2, percentage: 3, result: 4 }],
  ])("maps %j", (headers, expected) => {
    const { mapping, conflicts } = detectMapping(headers as string[]);
    expect(conflicts).toEqual([]);
    for (const [field, col] of Object.entries(expected)) expect(mapping[field as keyof ColumnMapping]).toBe(col);
  });

  it("never maps Percentile as a percentage, or S.No as anything", () => {
    const { mapping, ignored } = detectMapping(["S.No", "Name", "Marks", "Percentile"]);
    expect(mapping.percentage).toBeNull();
    expect(ignored).toEqual([0, 3]);
  });

  it("leaves a field unmapped when two columns look like it, and says so", () => {
    const d = detectMapping(["Name", "Marks", "Score", "Total"]);
    expect(d.mapping.obtained).toBeNull();
    expect(d.conflicts).toEqual([{ field: "obtained", columns: [1, 2] }]);
    const issues = validateMapping(d.mapping, { maxMarks: null, headers: ["Name", "Marks", "Score", "Total"], conflicts: d.conflicts });
    expect(issues.some((i) => i.level === "error" && /both look like Obtained marks/.test(i.message))).toBe(true);
  });

  it("finds the header row below title lines", () => {
    expect(findHeaderRow([["Result Sheet"], ["Batch 2026"], ["Name", "Email", "Marks"], ["A", "a@x.com", "4"]])).toBe(2);
  });
});

describe("missing required columns (scenario 8)", () => {
  const issuesFor = (headers: string[], maxMarks: number | null = null) => {
    const d = detectMapping(headers);
    return validateMapping(d.mapping, { maxMarks, headers, conflicts: d.conflicts }).filter((i) => i.level === "error");
  };
  it("no identifier column", () => expect(issuesFor(["Marks", "Total"])[0].message).toMatch(/identifies the candidate/));
  it("no marks column", () => expect(issuesFor(["Name", "Email"])[0].message).toMatch(/No marks column/));
  it("marks without total and no stage max marks", () =>
    expect(issuesFor(["Name", "Marks"])[0].message).toMatch(/no Total column/));
  it("marks without total is fine when the stage sets max marks", () => expect(issuesFor(["Name", "Marks"], 50)).toEqual([]));
});

// ----------------------------------------------------------- normalize ---

describe("row normalization", () => {
  const headers = ["Name", "Email", "Marks", "Total", "Result"];
  const map = detectMapping(headers).mapping;
  const parse = (row: string[]) => parseRows([row], map, [2])[0];

  it("reads 45/50, 84%, absent markers, and pass/fail words", () => {
    const slash = parseRows([["A", "", "45/50", "", ""]], detectMapping(["Name", "Email", "Marks", "Total", "Result"]).mapping, [2])[0];
    expect([slash.obtained, slash.total]).toEqual([45, 50]);
    expect(parse(["A", "", "AB", "50", ""]).absent).toBe(true);
    expect(parse(["A", "", "", "50", "Absent"]).absent).toBe(true);
    expect(parse(["A", "", "40", "50", "Qualified"]).fileResult).toBe("pass");
    expect(parse(["A", "", "10", "50", "Not Qualified"]).fileResult).toBe("fail");
  });

  it("flags non-numeric marks and blank marks without an absent marker", () => {
    expect(parse(["A", "", "4O", "50", ""]).errors[0]).toMatch(/isn't a number/);
    expect(parse(["A", "", "", "50", ""]).errors[0]).toMatch(/No marks/);
  });

  it("ignores invalid emails for matching (warning, not a crash)", () => {
    const r = parse(["A", "not-an-email", "40", "50", ""]);
    expect(r.email).toBeNull();
    expect(r.warnings[0]).toMatch(/isn't a valid email/);
  });

  it("name keys ignore case, punctuation, spacing and word order", () => {
    expect(nameKey("  SHARMA,  Priya. ")).toBe(nameKey("Priya Sharma"));
    expect(nameKey("Zoë Das")).toBe(nameKey("zoe das"));
  });
});

// -------------------------------------------------------------- scoring ---

describe("score calculation + categorisation (configurable, not hard-coded)", () => {
  it("total comes from the file, else the stage's max marks; never guessed", () => {
    expect(resolveScore({ absent: false, obtained: 40, total: 50, percentage: null }, { maxMarks: 100 })).toMatchObject({ percentage: 80, totalSource: "file" });
    expect(resolveScore({ absent: false, obtained: 40, total: null, percentage: null }, { maxMarks: 50 })).toMatchObject({ percentage: 80, totalSource: "stage" });
    expect(resolveScore({ absent: false, obtained: 40, total: null, percentage: null }, { maxMarks: null }).error).toMatch(/No total marks/);
  });

  it("rejects marks above the total and out-of-range percentages", () => {
    expect(resolveScore({ absent: false, obtained: 60, total: 50, percentage: null }, { maxMarks: null }).error).toMatch(/higher than the total/);
    expect(resolveScore({ absent: false, obtained: null, total: null, percentage: 120 }, { maxMarks: null }).error).toMatch(/between 0 and 100/);
  });

  it("uses the stage's own bands, whatever they are", () => {
    const bands = [
      { id: "a", name: "Distinction", minPercent: 85 },
      { id: "b", name: "Merit", minPercent: 50 },
    ];
    expect(categorize(90, bands)).toBe("Distinction");
    expect(categorize(60, bands)).toBe("Merit");
    expect(categorize(40, bands)).toBeNull();
    expect(categorize(95, defaultExamConfig().categories)).toBe("Excellent");
  });

  it("pass mark on the stage wins; otherwise the file's Result column", () => {
    expect(passFail({ absent: false, percentage: 55, fileResult: "pass" }, { passPercent: 60 })).toBe("fail");
    expect(passFail({ absent: false, percentage: 55, fileResult: "pass" }, { passPercent: null })).toBe("pass");
    expect(passFail({ absent: true, percentage: null, fileResult: null }, { passPercent: 60 })).toBeNull();
  });

  it("validates the stage config", () => {
    expect(validateExamConfig(cfg({ passPercent: 120 }))[0]).toMatch(/pass mark/);
    expect(validateExamConfig(cfg({ maxMarks: 0 }))[0]).toMatch(/Maximum marks/);
    expect(
      validateExamConfig(cfg({ categories: [{ id: "1", name: "A", minPercent: 50 }, { id: "2", name: "a", minPercent: 60 }] }))[0]
    ).toMatch(/share a name/);
  });
});

// ------------------------------------------------------------- matching ---

const cand = (id: string, name: string, email: string, ok = true): MatchCandidate => ({
  applicationId: id,
  candidateId: `u-${id}`,
  name,
  email,
  stageName: "Exam 1",
  eligibility: ok ? { ok: true } : { ok: false, reason: "Currently in Applied" },
});
const people = [
  cand("app-a", "Priya Sharma", "priya@example.com"),
  cand("app-b", "Aarav Kumar", "aarav.kumar@example.com"),
  cand("app-c", "Aarav Kumar", "aarav.k@example.com"),
  cand("app-d", "Ravi Das", "ravi@example.com", false),
];
const rowsOf = (cells: string[][], headers = ["Candidate ID", "Name", "Email", "Marks", "Total"]) =>
  parseRows(cells, detectMapping(headers).mapping, cells.map((_, i) => i + 2));

describe("matching", () => {
  it("prefers ID, then email, then exact normalised name", () => {
    const three = [people[0], cand("app-e", "Meera Joshi", "meera@example.com"), cand("app-f", "Dev Patel", "dev@example.com")];
    const m = matchRows(
      rowsOf([
        ["app-a", "Someone Else", "", "40", "50"],
        ["", "Wrong Name", "meera@example.com", "40", "50"],
        ["", "patel, DEV", "", "40", "50"],
      ]),
      three
    );
    expect(m.map((x) => [x.status, x.applicationId, x.matchedBy])).toEqual([
      ["matched", "app-a", "id"],
      ["matched", "app-e", "email"],
      ["matched", "app-f", "name"],
    ]);
  });

  it("the same applicant in two rows of one file → both Need review", () => {
    const m = matchRows(rowsOf([["", "", "priya@example.com", "40", "50"], ["app-a", "", "", "30", "50"]]), [people[0]]);
    expect(m.map((x) => x.status)).toEqual(["needs-review", "needs-review"]);
    expect(m[0].reason).toMatch(/rows 2, 3/);
  });

  it("an ambiguous name is Needs review, never auto-assigned (scenario 9)", () => {
    const [m] = matchRows(rowsOf([["", "Aarav Kumar", "", "40", "50"]]), people);
    expect(m.status).toBe("needs-review");
    expect(m.applicationId).toBeNull();
    expect(m.options.sort()).toEqual(["app-b", "app-c"]);
  });

  it("an email disambiguates the same name", () => {
    const [m] = matchRows(rowsOf([["", "Aarav Kumar", "aarav.k@example.com", "40", "50"]]), people);
    expect(m).toMatchObject({ status: "matched", applicationId: "app-c", matchedBy: "email" });
  });

  it("unknown people stay unmatched (scenario 10); ineligible ones say why", () => {
    const m = matchRows(rowsOf([["", "Nobody Here", "nobody@x.com", "40", "50"], ["", "Ravi Das", "", "40", "50"]]), people);
    expect(m[0]).toMatchObject({ status: "unmatched" });
    expect(m[1]).toMatchObject({ status: "unmatched", reason: "Currently in Applied" });
  });

  it("an ID and an email that disagree need review", () => {
    const [m] = matchRows(rowsOf([["app-a", "", "ravi@example.com", "40", "50"]]), people);
    expect(m.status).toBe("needs-review");
  });
});

// ---------------------------------------------------------- eligibility ---

describe("eligibility per exam stage", () => {
  const pipeline: PipelineStage[] = [
    { id: "applied", name: "Applied", order: 0 },
    { id: "e1", name: "Exam 1", order: 1, type: "exam", exam: cfg({ eligibility: "reached" }) },
    { id: "tech", name: "Tech", order: 2 },
    { id: "e2", name: "Exam 2", order: 3, type: "exam", exam: cfg({ eligibility: "in-stage" }) },
    { id: "final", name: "Selected", order: 4 },
  ];
  const job = { pipeline };
  it("in-stage accepts only the stage's cards", () => {
    expect(checkEligibility(job, "e2", { stageId: "e2" }).ok).toBe(true);
    expect(checkEligibility(job, "e2", { stageId: "tech" }).ok).toBe(false);
  });
  it("reached accepts the stage and anything after it, not before or rejected", () => {
    expect(checkEligibility(job, "e1", { stageId: "tech" }).ok).toBe(true);
    expect(checkEligibility(job, "e1", { stageId: "applied" }).ok).toBe(false);
    expect(checkEligibility(job, "e1", { stageId: "rejected" }).ok).toBe(false);
  });
  it("a normal stage is never an exam target", () => {
    expect(checkEligibility(job, "tech", { stageId: "tech" }).ok).toBe(false);
  });
});

// -------------------------------------------------------------- preview ---

describe("preview", () => {
  const stage = { id: "e1", name: "Exam 1", order: 1, type: "exam" as const, exam: cfg({ maxMarks: 50, passPercent: 40 }) };
  const job = { id: "job-x", pipeline: [{ id: "applied", name: "Applied", order: 0 }, stage, { id: "final", name: "Hired", order: 2 }] };
  const app = (id: string, name: string, email: string, stageId = "e1") =>
    ({ id, jobId: "job-x", candidateId: `u-${id}`, candidateName: name, candidateEmail: email, stageId, stage: { name: "Exam 1" } }) as unknown as Application;
  const apps = [app("a1", "Priya Sharma", "priya@example.com"), app("a2", "Rohan Mehta", "rohan@example.com")];
  const sheet = {
    name: "S",
    rows: [["Name", "Email", "Marks"], ["Priya Sharma", "priya@example.com", "45"], ["Ghost", "ghost@x.com", "10"], ["Rohan Mehta", "", "AB"]],
    rowNumbers: [1, 2, 3, 4],
  };
  const table = tableFromSheet(sheet);
  const d = detectMapping(table.headers);

  it("counts matched / unmatched and computes score, category, pass", () => {
    const p = buildPreview(table, d.mapping, d.conflicts, { job, stage, apps, existing: [] });
    expect(p.counts).toMatchObject({ detected: 3, ready: 2, unmatched: 1 });
    expect(p.rows[0]).toMatchObject({ category: "Excellent", pass: "pass", attempt: 1 });
    expect(p.rows[0].score.percentage).toBe(90);
    expect(p.commitRows.map((r) => [r.applicationId, r.absent])).toEqual([["a1", false], ["a2", true]]);
  });

  it("decisions exclude rows or assign unmatched ones, never twice to one applicant", () => {
    const p = buildPreview(table, d.mapping, d.conflicts, { job, stage, apps, existing: [] }, {
      0: { kind: "exclude" },
      1: { kind: "assign", applicationId: "a2" },
    });
    expect(p.rows[0].status).toBe("excluded");
    expect(p.rows[1]).toMatchObject({ status: "ready", matchedBy: "manual", applicationId: "a2" });
    expect(p.rows[2].status).toBe("needs-review"); // a2 is now taken by row 3
  });

  it("numbers a re-import as the next attempt (scenario 5)", () => {
    const existing = [{ applicationId: "a1", stageId: "e1", jobId: "job-x", attempt: 1 }] as never;
    const p = buildPreview(table, d.mapping, d.conflicts, { job, stage, apps, existing });
    expect(p.rows[0].attempt).toBe(2);
    expect(p.newAttempts).toBe(1);
  });

  it("imports nothing while the mapping has errors", () => {
    const p = buildPreview(table, { ...d.mapping, obtained: null }, [], { job, stage, apps, existing: [] });
    expect(p.commitRows).toEqual([]);
    expect(p.mappingIssues[0].level).toBe("error");
  });
});

// ------------------------------------------------- PDF text and OCR text ---

describe("text read from a PDF (scenario 11)", () => {
  // What the server hands back: a PDF's own text, and what OCR typically does
  // to a scan — an upper-cased name, a dropped email, a digit read as a letter,
  // a row nobody can read.
  const PDF_TEXT = [
    "Exam Result Sheet",
    "",
    "Candidate Name | Email | Marks Obtained | Total Marks",
    "Priya Sharma | priya@example.com | 45 | 50",
    "Rohan Mehta | rohan@example.com | 30 | 50",
    "Ananya Rao | ananya@example.com | 21 | 50",
  ].join("\n");
  const OCR_TEXT = [
    "Candidate Name | Email | Marks Obtained | Total Marks",
    "  PRIYA SHARMA  | priya@example.com | 45 | 50",
    "Rohan Mehta | | 30 | 50",
    "Ananya Rao | ananya@example.com | 2O | 50",
    "R@hu1 K. | | 41 | 50",
  ].join("\n");
  it("goes through the same table/mapping flow as a spreadsheet", () => {
    const rows = parseTextTable(PDF_TEXT);
    const table = tableFromSheet({ name: "t", rows, rowNumbers: rows.map((_, i) => i + 1) });
    const d = detectMapping(table.headers);
    expect(validateMapping(d.mapping, { maxMarks: 50, headers: table.headers }).filter((i) => i.level === "error")).toEqual([]);
    expect(table.rows).toHaveLength(3);
  });

  it("OCR misreads are caught by validation, never silently fixed", () => {
    const rows = parseTextTable(OCR_TEXT);
    const table = tableFromSheet({ name: "t", rows, rowNumbers: rows.map((_, i) => i + 1) });
    const parsed = parseRows(table.rows, detectMapping(table.headers).mapping, table.rowNumbers);
    expect(parsed.some((r) => r.errors.some((e) => /isn't a number/.test(e)))).toBe(true);
    expect(parsed).toHaveLength(4); // 3 roster rows + 1 unreadable extra
  });
});

describe("a name one letter off is offered, never assigned (S-008)", () => {
  const cand = (applicationId: string, name: string): MatchCandidate => ({
    applicationId, candidateId: `c-${applicationId}`, name, email: `${applicationId}@x.test`, stageName: "Exam", eligibility: { ok: true },
  });
  const row = (name: string) => ({ index: 0, rowNumber: 2, name, email: "", ids: [] } as unknown as ParsedRow);
  it("Kavya Kaale → needs review with Kavya Kale as the only option", () => {
    const [m] = matchRows([row("Kavya Kaale")], [cand("a1", "Kavya Kale"), cand("a2", "Rohan Shah")]);
    expect(m).toMatchObject({ status: "needs-review", applicationId: null, options: ["a1"] });
    expect(m!.reason).toMatch(/Did you mean Kavya Kale/);
  });
  it("two near names stay unmatched, and a far name stays unmatched", () => {
    expect(matchRows([row("Kavya Kaale")], [cand("a1", "Kavya Kale"), cand("a2", "Kavya Kalle")])[0]!.status).toBe("unmatched");
    expect(matchRows([row("Somebody Else")], [cand("a1", "Kavya Kale")])[0]!.status).toBe("unmatched");
  });
});
