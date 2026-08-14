// Analytics endpoints — ROLE-SCOPED IN THE QUERY, never in the UI.
//
// A recruiter's call is filtered to their own recruiterId here, so the frontend
// never receives org-wide data and hides rows (pages-and-dataflow.md Scenario
// F). In the backend phase this becomes `WHERE recruiter_id = ...` in SQL.

import type {
  Application,
  OrgAnalytics,
  RecruiterAnalytics,
  Stage,
  StageCount,
  TimeInStage,
  TrendPoint,
} from "../../types";
import { STAGE_LABEL, STAGE_ORDER } from "../../types";
import { clone, latency, maybeFail } from "./client";
import { db } from "./store";

function countByStage(apps: Application[]): StageCount[] {
  return STAGE_ORDER.map((stage) => ({
    stage,
    label: STAGE_LABEL[stage],
    count: apps.filter((a) => a.stage === stage).length,
  }));
}

/** Average days between consecutive timeline events, bucketed by stage. */
function timeInStage(apps: Application[]): TimeInStage[] {
  const totals: Partial<Record<Stage, { days: number; n: number }>> = {};

  for (const app of apps) {
    for (let i = 0; i < app.timeline.length; i++) {
      const from = app.timeline[i];
      const to = app.timeline[i + 1];
      const end = to ? +new Date(to.at) : Date.now();
      const days = Math.max(0, (end - +new Date(from.at)) / 86400000);
      const bucket = (totals[from.stage] ??= { days: 0, n: 0 });
      bucket.days += days;
      bucket.n += 1;
    }
  }

  // Only the active pipeline stages have a meaningful duration.
  return STAGE_ORDER.filter((s) => s !== "hired" && s !== "rejected").map(
    (stage) => {
      const b = totals[stage];
      return {
        stage,
        label: STAGE_LABEL[stage],
        avgDays: b && b.n ? Math.round((b.days / b.n) * 10) / 10 : 0,
      };
    }
  );
}

/** Applications received per day over the last `days` days. */
function trend(apps: Application[], days = 14): TrendPoint[] {
  const out: TrendPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(Date.now() - i * 86400000);
    const key = day.toISOString().slice(0, 10);
    out.push({
      date: day.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
      applications: apps.filter((a) => a.createdAt.slice(0, 10) === key).length,
    });
  }
  return out;
}

/** GET /api/analytics/recruiter/:id — only this recruiter's data. */
export async function getRecruiterAnalytics(
  recruiterId: string
): Promise<RecruiterAnalytics> {
  await latency(420, 780);
  maybeFail("load your analytics", "Retry in a moment.");

  const jobs = db.jobs.filter((j) => j.postedByRecruiterId === recruiterId);
  const jobIds = new Set(jobs.map((j) => j.id));
  const apps = db.applications.filter((a) => jobIds.has(a.jobId));

  return clone({
    openJobs: jobs.filter((j) => j.status === "published").length,
    totalApplications: apps.length,
    inInterview: apps.filter((a) => a.stage === "interview").length,
    hired: apps.filter((a) => a.stage === "hired").length,
    stageCounts: countByStage(apps),
    timeInStage: timeInStage(apps),
    applicantsPerJob: jobs.map((j) => ({
      jobId: j.id,
      jobTitle: j.title,
      applicants: apps.filter((a) => a.jobId === j.id).length,
    })),
    trend: trend(apps),
  });
}

/** GET /api/analytics/org — admin only, across every recruiter and job. */
export async function getOrgAnalytics(): Promise<OrgAnalytics> {
  await latency(420, 780);
  maybeFail("load organisation analytics", "Retry in a moment.");

  const recruiters = db.users.filter((u) => u.role === "recruiter");

  return clone({
    totalJobs: db.jobs.length,
    totalApplications: db.applications.length,
    totalHires: db.applications.filter((a) => a.stage === "hired").length,
    totalRecruiters: recruiters.length,
    stageCounts: countByStage(db.applications),
    trend: trend(db.applications, 21),
    recruiterBreakdown: recruiters.map((r) => {
      const jobs = db.jobs.filter((j) => j.postedByRecruiterId === r.id);
      const jobIds = new Set(jobs.map((j) => j.id));
      const apps = db.applications.filter((a) => jobIds.has(a.jobId));
      return {
        recruiterId: r.id,
        recruiterName: r.name,
        jobs: jobs.length,
        applications: apps.length,
        hires: apps.filter((a) => a.stage === "hired").length,
      };
    }),
  });
}
