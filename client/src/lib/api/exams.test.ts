// Exam adapter — the "server side" guarantees: isolation per job and per
// stage, kept attempts, eligibility, ownership, no automatic moves, and
// pipeline edits that would orphan results are refused.
// Seed: job-8 has Exam 1 (id exam-1, "in it or past it") and Exam 2 (id
// exam-2, "only in it"); job-5 has one exam stage "Exam" (id exam).

import { describe, expect, it } from "vitest";
import {
  commitExamImport,
  createJob,
  finalizeJobClose,
  getApplications,
  getExamImports,
  getExamResults,
  getJob,
  removeExamImport,
  requestJobClose,
  updateJob,
} from "../../test/hiring";
import { buildPipeline } from "@shared/pipeline";
import { jobInput } from "../../test/fixtures";
import type { ExamImportInput, ExamImportRowInput } from "@shared/types";

const row = (applicationId: string, obtained: number, total = 50, sourceRow = 2): ExamImportRowInput => ({
  applicationId,
  absent: false,
  obtained,
  total,
  percentage: Math.round((obtained / total) * 10000) / 100,
  fileResult: null,
  sourceRow,
});
const input = (jobId: string, stageId: string, rows: ExamImportRowInput[]): Omit<ExamImportInput, "fileKey"> => ({
  jobId,
  stageId,
  fileName: "results.xlsx",
  source: "excel",
  rowCount: rows.length,
  rows,
  unmatched: 0,
  needsReview: 0,
  excluded: 0,
  invalid: 0,
});
const AMIT = "u-rec-1";

describe("exam import", () => {
  it("stores results against that job + stage and moves nobody", async () => {
    const before = (await getApplications("job-8")).map((a) => [a.id, a.stageId]);
    const { batch, results } = await commitExamImport(input("job-8", "exam-1", [row("app-40", 45), row("app-41", 20)]), AMIT);

    expect(batch).toMatchObject({ jobId: "job-8", stageId: "exam-1", stageName: "Exam 1", imported: 2 });
    expect(results.map((r) => [r.applicationId, r.stageId, r.percentage, r.attempt])).toEqual([
      ["app-40", "exam-1", 90, 1],
      ["app-41", "exam-1", 40, 1],
    ]);
    // Scenario 14 + "no silent moves": stages unchanged.
    expect((await getApplications("job-8")).map((a) => [a.id, a.stageId])).toEqual(before);
    expect(await getExamImports("job-8")).toHaveLength(1);
  });

  it("keeps earlier attempts on a re-import (scenario 5)", async () => {
    await commitExamImport(input("job-8", "exam-1", [row("app-40", 20)]), AMIT);
    await commitExamImport(input("job-8", "exam-1", [row("app-40", 44)]), AMIT);
    const mine = (await getExamResults("job-8")).filter((r) => r.applicationId === "app-40");
    expect(mine.map((r) => [r.attempt, r.obtained])).toEqual([
      [1, 20],
      [2, 44],
    ]);
  });

  it("keeps two exam stages independent, even for the same candidate (scenarios 3 + 4)", async () => {
    // app-46 is in Exam 2 — past Exam 1, which accepts "in it or past it".
    await commitExamImport(input("job-8", "exam-1", [row("app-46", 30)]), AMIT);
    await commitExamImport(input("job-8", "exam-2", [row("app-46", 88, 100)]), AMIT);
    const mine = (await getExamResults("job-8")).filter((r) => r.applicationId === "app-46");
    expect(mine.map((r) => [r.stageId, r.percentage, r.attempt])).toEqual([
      ["exam-1", 60, 1],
      ["exam-2", 88, 1],
    ]);
  });

  it("never writes into another job's application (scenario 12)", async () => {
    // app-28 is job-5's applicant; job-5 even has a stage called "Exam".
    await expect(commitExamImport(input("job-8", "exam-1", [row("app-28", 30)]), AMIT)).rejects.toThrow(/isn't part of this job/);
    // …and job-8's results never show under job-5.
    await commitExamImport(input("job-8", "exam-1", [row("app-40", 30)]), AMIT);
    expect(await getExamResults("job-5")).toEqual([]);
    expect((await getExamResults("job-8")).every((r) => r.jobId === "job-8")).toBe(true);
  });

  it("uses the stage id, not the name — two jobs with an 'Exam 1' stay apart", async () => {
    const other = await createJob(
      jobInput("Twin", ["Applied", "Exam 1", "Selected"], { pipeline: buildPipeline(["Applied", "Exam 1", "Selected"], ["Exam 1"]) }),
      AMIT
    );
    const otherExam = other.pipeline[1].id;
    expect(otherExam).not.toBe("exam-1");
    await expect(commitExamImport(input("job-8", otherExam, [row("app-40", 30)]), AMIT)).rejects.toThrow(/isn't an exam stage of this job/);
  });

  it("enforces the stage's eligibility rule", async () => {
    // Exam 2 accepts only candidates in it; app-45 is in Technical Interview.
    await expect(commitExamImport(input("job-8", "exam-2", [row("app-45", 70, 100)]), AMIT)).rejects.toThrow(/Currently in Technical Interview/);
    // Rejected candidates are not "past" Exam 1.
    await expect(commitExamImport(input("job-8", "exam-1", [row("app-49", 30)]), AMIT)).rejects.toThrow(/Currently in Rejected/);
  });

  it("refuses: other recruiters, normal stages, duplicates, bad marks, closed jobs", async () => {
    await expect(commitExamImport(input("job-8", "exam-1", [row("app-40", 30)]), "u-rec-2")).rejects.toThrow(/Only the job's owner/);
    await expect(commitExamImport(input("job-8", "tech", [row("app-45", 30)]), AMIT)).rejects.toThrow(/isn't an exam stage/);
    await expect(commitExamImport(input("job-8", "exam-1", [row("app-40", 30), row("app-40", 31)]), AMIT)).rejects.toThrow(/more than once/);
    await expect(commitExamImport(input("job-8", "exam-1", [{ ...row("app-40", 30), obtained: 60 }]), AMIT)).rejects.toThrow(/outside 0–50/);

    await finalizeJobClose("job-5", "u-admin-1", { mode: "keep-all" });
    await expect(commitExamImport(input("job-5", "exam", [row("app-28", 30)]), AMIT)).rejects.toThrow(/closed/);
  });

  it("still works while the job is closing (board still workable)", async () => {
    await requestJobClose("job-8", AMIT);
    const { results } = await commitExamImport(input("job-8", "exam-1", [row("app-40", 30)]), AMIT);
    expect(results).toHaveLength(1);
  });

  it("stores Absent attempts with no score", async () => {
    const { results } = await commitExamImport(
      input("job-8", "exam-1", [{ ...row("app-42", 0), absent: true, obtained: null, total: null, percentage: null }]),
      AMIT
    );
    expect(results[0]).toMatchObject({ absent: true, obtained: null, percentage: null });
  });
});

describe("removing an import", () => {
  it("the owner takes back a wrong import: its results go, other imports stay, and the file is listed until then", async () => {
    const first = await commitExamImport(input("job-8", "exam-1", [row("app-40", 20)]), AMIT);
    const wrong = await commitExamImport(input("job-8", "exam-1", [row("app-40", 44), row("app-41", 10, 50, 3)]), AMIT);
    expect(wrong.batch.fileKey).toMatch(/^exams\/job-8\//);

    await expect(removeExamImport("job-8", wrong.batch.id, "u-rec-2")).rejects.toThrow(/Only the job's owner/);
    await removeExamImport("job-8", wrong.batch.id, AMIT);
    expect((await getExamImports("job-8")).map((i) => i.id)).toEqual([first.batch.id]);
    expect((await getExamResults("job-8")).map((r) => [r.applicationId, r.obtained])).toEqual([["app-40", 20]]);
    await expect(removeExamImport("job-8", wrong.batch.id, AMIT)).rejects.toThrow(/couldn't find that import/);
  });

  it("a closed job's imports can't be removed, and their files are gone", async () => {
    const { batch } = await commitExamImport(input("job-5", "exam", [row("app-28", 30)]), AMIT);
    await finalizeJobClose("job-5", "u-admin-1", { mode: "keep-all" });
    await expect(removeExamImport("job-5", batch.id, AMIT)).rejects.toThrow(/closed/);
    expect((await getExamImports("job-5"))[0].fileKey).toBeNull();
  });
});

describe("pipeline edits vs stored results", () => {
  it("an exam stage with results can't be removed or made normal", async () => {
    await commitExamImport(input("job-8", "exam-2", [row("app-46", 70, 100)]), AMIT);
    const job = await getJob("job-8");

    const normal = job.pipeline.map((s) => (s.id === "exam-2" ? { ...s, type: "normal" as const, exam: undefined } : s));
    await expect(updateJob("job-8", { pipeline: normal })).rejects.toThrow(/can't be changed to a normal stage/);

    const removed = job.pipeline.filter((s) => s.id !== "exam-2");
    await expect(updateJob("job-8", { pipeline: removed }, { "exam-2": "tech" })).rejects.toThrow(/can't be removed/);

    // Editing its settings (e.g. the bands) is fine.
    const tweaked = job.pipeline.map((s) =>
      s.id === "exam-2" && s.exam ? { ...s, exam: { ...s.exam, passPercent: 50 } } : s
    );
    await expect(updateJob("job-8", { pipeline: tweaked })).resolves.toBeTruthy();
  });

  it("an exam stage without results can still be switched back", async () => {
    const job = await getJob("job-8");
    const normal = job.pipeline.map((s) => (s.id === "exam-1" ? { id: s.id, name: s.name, order: s.order } : s));
    const saved = await updateJob("job-8", { pipeline: normal });
    expect(saved.pipeline.find((s) => s.id === "exam-1")?.type).toBeUndefined();
  });
});
