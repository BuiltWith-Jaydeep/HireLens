// The board's applicant filters (Phase 6): AI score (a band or a custom range),
// stage, exam result, applied date and skills. Pure functions, so the URL
// round-trip and the matching are tested without a screen.
//
// The filters live in the page URL (?band=high&stage=…&skill=react) so a view
// can be shared or reloaded. Filtering only decides which cards are SHOWN; it
// never moves a card and never changes the pipeline rules.
//
// Skills are the ones the candidate had on their profile WHEN THEY APPLIED
// (Application.skills). Every typed skill must be there (a typed word matches
// part of a skill: "react" finds "React Native").

import { isExamStage } from "@shared/exam/eligibility";
import { latestResults, passFail, resultKey } from "@shared/exam/scoring";
import { scoreBand, type ScoreBand } from "@shared/scoring";
import type { Application, ExamResult, Job } from "@shared/types";

export type ExamFilter = "any" | "passed" | "failed" | "absent" | "none";

export interface BoardFilters {
  band: ScoreBand;
  /** Custom AI score range (0–100). When either is set it replaces the band. */
  min: number | null;
  max: number | null;
  /** Stage ids; empty = every stage. */
  stages: string[];
  exam: ExamFilter;
  /** Applied on or after / on or before, as yyyy-mm-dd ("" = no limit). */
  from: string;
  to: string;
  skills: string[];
}

export const NO_FILTERS: BoardFilters = { band: "all", min: null, max: null, stages: [], exam: "any", from: "", to: "", skills: [] };

export const EXAM_FILTER_LABEL: Record<ExamFilter, string> = {
  any: "Any exam result",
  passed: "Passed",
  failed: "Did not pass",
  absent: "Absent",
  none: "No result yet",
};

const BANDS: ScoreBand[] = ["all", "high", "mid", "low", "none"];
const EXAMS = Object.keys(EXAM_FILTER_LABEL) as ExamFilter[];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The URL keys this module owns; every other key is left alone. */
const KEYS = ["band", "min", "max", "stage", "exam", "from", "to", "skill"] as const;
export const SKILL_MAX = 40;
export const SKILLS_MAX = 10;

const score = (v: string | null): number | null => {
  if (v === null || !/^\d{1,3}$/.test(v)) return null;
  const n = Number(v);
  return n >= 0 && n <= 100 ? n : null;
};
const day = (v: string | null) => (v && DAY.test(v) && !Number.isNaN(+new Date(v)) ? v : "");

/** Read the filters from the URL; anything odd is ignored. */
export function readFilters(params: URLSearchParams): BoardFilters {
  const band = params.get("band") as ScoreBand | null;
  const exam = params.get("exam") as ExamFilter | null;
  let min = score(params.get("min"));
  let max = score(params.get("max"));
  if (min !== null && max !== null && min > max) [min, max] = [max, min];
  return {
    band: band && BANDS.includes(band) ? band : "all",
    min,
    max,
    stages: [...new Set(params.getAll("stage").filter(Boolean))],
    exam: exam && EXAMS.includes(exam) ? exam : "any",
    from: day(params.get("from")),
    to: day(params.get("to")),
    skills: [...new Set(params.getAll("skill").map((s) => s.trim().slice(0, SKILL_MAX)).filter(Boolean))].slice(0, SKILLS_MAX),
  };
}

/** A copy of `params` with these filters written in (defaults are left out). */
export function writeFilters(params: URLSearchParams, f: BoardFilters): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const k of KEYS) next.delete(k);
  const customRange = f.min !== null || f.max !== null;
  if (!customRange && f.band !== "all") next.set("band", f.band);
  if (f.min !== null) next.set("min", String(f.min));
  if (f.max !== null) next.set("max", String(f.max));
  for (const s of f.stages) next.append("stage", s);
  if (f.exam !== "any") next.set("exam", f.exam);
  if (f.from) next.set("from", f.from);
  if (f.to) next.set("to", f.to);
  for (const s of f.skills) next.append("skill", s);
  return next;
}

/** How many separate filters are on (a score range counts once). */
export function countActive(f: BoardFilters): number {
  return (
    (f.band !== "all" || f.min !== null || f.max !== null ? 1 : 0) +
    (f.stages.length ? 1 : 0) +
    (f.exam !== "any" ? 1 : 0) +
    (f.from || f.to ? 1 : 0) +
    (f.skills.length ? 1 : 0)
  );
}

/** yyyy-mm-dd of a timestamp in the viewer's own time zone. */
export function dayOf(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The exam outcomes an application has, over all the exam stages of its job. */
function examOutcomes(app: Application, job: Pick<Job, "pipeline">, latest: Map<string, ExamResult>) {
  const found = { any: false, passed: false, failed: false, absent: false };
  for (const stage of job.pipeline) {
    if (!isExamStage(stage)) continue;
    const r = latest.get(resultKey(app.id, stage.id));
    if (!r) continue;
    found.any = true;
    if (r.absent) found.absent = true;
    const pf = passFail(r, stage.exam);
    if (pf === "pass") found.passed = true;
    if (pf === "fail") found.failed = true;
  }
  return found;
}

/** The applications these filters let through (order is kept). */
export function applyFilters(
  apps: Application[],
  f: BoardFilters,
  job: Pick<Job, "pipeline">,
  examResults: ExamResult[]
): Application[] {
  if (countActive(f) === 0) return apps;
  const latest = latestResults(examResults);
  const skills = f.skills.map((s) => s.toLowerCase());
  return apps.filter((a) => {
    if (f.min !== null || f.max !== null) {
      if (a.matchScore == null) return false;
      if (f.min !== null && a.matchScore < f.min) return false;
      if (f.max !== null && a.matchScore > f.max) return false;
    } else if (f.band !== "all" && scoreBand(a.matchScore) !== f.band) return false;

    if (f.stages.length && !f.stages.includes(a.stageId)) return false;

    if (f.exam !== "any") {
      const e = examOutcomes(a, job, latest);
      const ok = f.exam === "none" ? !e.any : e[f.exam];
      if (!ok) return false;
    }

    if (f.from || f.to) {
      const d = dayOf(a.createdAt);
      if (f.from && d < f.from) return false;
      if (f.to && d > f.to) return false;
    }

    if (skills.length) {
      const have = (a.skills ?? []).map((s) => s.toLowerCase());
      if (!skills.every((want) => have.some((s) => s.includes(want)))) return false;
    }
    return true;
  });
}
