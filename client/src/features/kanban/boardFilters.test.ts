import { describe, expect, it } from "vitest";
import type { Application, ExamResult, Job } from "@shared/types";
import { applyFilters, countActive, NO_FILTERS, readFilters, writeFilters, type BoardFilters } from "./boardFilters";

const app = (id: string, over: Partial<Application> = {}): Application =>
  ({
    id,
    stageId: "applied",
    matchScore: null,
    skills: [],
    createdAt: "2026-11-05T10:00:00",
    ...over,
  }) as Application;

const job = {
  pipeline: [
    { id: "applied", name: "Applied", kind: "applied", position: 0 },
    { id: "exam", name: "Exam", type: "exam", kind: "active", position: 1, exam: { passPercent: 50, categories: [] } },
    { id: "final", name: "Selected", kind: "final", position: 2 },
  ],
} as unknown as Pick<Job, "pipeline">;

const result = (applicationId: string, over: Partial<ExamResult>): ExamResult =>
  ({ applicationId, stageId: "exam", attempt: 1, absent: false, percentage: null, fileResult: null, ...over }) as ExamResult;

const f = (over: Partial<BoardFilters>): BoardFilters => ({ ...NO_FILTERS, ...over });
const ids = (list: Application[]) => list.map((a) => a.id);

describe("URL round trip", () => {
  it("writes only what is set, keeps other keys, and reads it back", () => {
    const filters = f({ band: "high", stages: ["exam", "final"], exam: "passed", from: "2026-11-01", to: "2026-11-09", skills: ["React", "Go"] });
    const url = writeFilters(new URLSearchParams("candidate=a1"), filters);
    expect(url.get("candidate")).toBe("a1");
    expect(readFilters(url)).toEqual(filters);
    expect(writeFilters(url, NO_FILTERS).toString()).toBe("candidate=a1");
  });
  it("a custom range replaces the band in the URL", () => {
    const url = writeFilters(new URLSearchParams(), f({ band: "mid", min: 70, max: 90 }));
    expect(url.get("band")).toBeNull();
    expect(readFilters(url)).toMatchObject({ band: "all", min: 70, max: 90 });
  });
  it("ignores junk and swaps a reversed range", () => {
    const got = readFilters(new URLSearchParams("band=x&min=abc&max=150&exam=zzz&from=nope&stage=&skill=%20&min=1"));
    expect(got).toEqual(NO_FILTERS);
    expect(readFilters(new URLSearchParams("min=80&max=20"))).toMatchObject({ min: 20, max: 80 });
  });
});

describe("applyFilters", () => {
  const apps = [
    app("a", { matchScore: 92, skills: ["React", "TypeScript"], stageId: "exam", createdAt: "2026-11-02T09:00:00" }),
    app("b", { matchScore: 65, skills: ["React Native"], createdAt: "2026-11-05T09:00:00" }),
    app("c", { matchScore: 30, skills: ["Go"], createdAt: "2026-11-08T23:30:00" }),
    app("d", { matchScore: null, skills: [], createdAt: "2026-11-09T01:00:00" }),
  ];
  const results = [result("a", { percentage: 80 }), result("b", { percentage: 20 }), result("c", { absent: true })];
  const run = (over: Partial<BoardFilters>) => ids(applyFilters(apps, f(over), job, results));

  it("no filters returns the same list", () => {
    expect(applyFilters(apps, NO_FILTERS, job, results)).toBe(apps);
    expect(countActive(NO_FILTERS)).toBe(0);
  });
  it("score band, and a custom range that skips unscored", () => {
    expect(run({ band: "high" })).toEqual(["a"]);
    expect(run({ band: "none" })).toEqual(["d"]);
    expect(run({ min: 60 })).toEqual(["a", "b"]);
    expect(run({ min: 30, max: 65 })).toEqual(["b", "c"]);
    expect(run({ band: "high", min: 0, max: 40 })).toEqual(["c"]);
  });
  it("stage", () => {
    expect(run({ stages: ["exam"] })).toEqual(["a"]);
    expect(run({ stages: ["exam", "applied"] })).toEqual(["a", "b", "c", "d"]);
  });
  it("exam result", () => {
    expect(run({ exam: "passed" })).toEqual(["a"]);
    expect(run({ exam: "failed" })).toEqual(["b"]);
    expect(run({ exam: "absent" })).toEqual(["c"]);
    expect(run({ exam: "none" })).toEqual(["d"]);
    expect(run({ exam: "any" })).toEqual(["a", "b", "c", "d"]);
  });
  it("applied date, inclusive on both ends", () => {
    expect(run({ from: "2026-11-05", to: "2026-11-08" })).toEqual(["b", "c"]);
    expect(run({ from: "2026-11-09" })).toEqual(["d"]);
    expect(run({ to: "2026-11-02" })).toEqual(["a"]);
  });
  it("skills: all must match, part of a skill counts, case ignored, none stored never matches", () => {
    expect(run({ skills: ["react"] })).toEqual(["a", "b"]);
    expect(run({ skills: ["react", "typescript"] })).toEqual(["a"]);
    expect(run({ skills: ["python"] })).toEqual([]);
  });
  it("filters combine, and the count of separate filters is right", () => {
    const both = f({ band: "high", skills: ["react"], stages: ["exam"] });
    expect(ids(applyFilters(apps, both, job, results))).toEqual(["a"]);
    expect(countActive(both)).toBe(3);
    expect(countActive(f({ min: 5, max: 9 }))).toBe(1);
  });
});
