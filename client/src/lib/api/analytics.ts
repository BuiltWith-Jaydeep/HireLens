// Analytics endpoints — ROLE-SCOPED IN THE QUERY, never in the UI.
//
// A recruiter's call is filtered to their own recruiterId here, so the frontend
// never receives org-wide data and hides rows (pages-and-dataflow.md Scenario
// F). In the backend phase this becomes `WHERE recruiter_id = ...` in SQL.
//
// Jobs have different pipelines, so cross-job numbers are counted by progress
// bucket; getJobPipelineAnalytics shows one job's real stages.

import type {
  ApplicationRecord,
  BucketCount,
  BucketTime,
  Job,
  JobPipelineAnalytics,
  OrgAnalytics,
  ProgressBucket,
  RecruiterAnalytics,
  TrendPoint,
} from "@shared/types";
import { BUCKET_LABEL, BUCKET_ORDER, bucketOf } from "@shared/types";
import { OUTCOME_STAGE_IDS, capacity, sorted, stageInfo } from "@shared/pipeline";
import { ApiError, clone, latency, maybeFail } from "./client";
import { requireAdmin } from "./internal";
import { db } from "./store";

function kindOf(app: ApplicationRecord) {
  const job = db.jobs.find((j) => j.id === app.jobId);
  return job ? stageInfo(job.pipeline, app.stageId).kind : "applied";
}

function countByBucket(apps: ApplicationRecord[]): BucketCount[] {
  return BUCKET_ORDER.map((bucket) => ({
    bucket,
    label: BUCKET_LABEL[bucket],
    count: apps.filter((a) => bucketOf(kindOf(a)) === bucket).length,
  }));
}

/** Days between consecutive timeline events (the last one runs to now). */
function durations(app: ApplicationRecord) {
  return app.timeline.map((from, i) => {
    const to = app.timeline[i + 1];
    const end = to ? +new Date(to.at) : Date.now();
    return { event: from, days: Math.max(0, (end - +new Date(from.at)) / 86400000) };
  });
}

const avg = (b?: { days: number; n: number }) =>
  b && b.n ? Math.round((b.days / b.n) * 10) / 10 : 0;

/** Average days in the buckets that have a meaningful duration. */
function timeInBucket(apps: ApplicationRecord[]): BucketTime[] {
  const totals: Partial<Record<ProgressBucket, { days: number; n: number }>> = {};
  for (const app of apps) {
    for (const { event, days } of durations(app)) {
      const b = (totals[bucketOf(event.kind)] ??= { days: 0, n: 0 });
      b.days += days;
      b.n += 1;
    }
  }
  return (["applied", "in-progress"] as ProgressBucket[]).map((bucket) => ({
    bucket,
    label: BUCKET_LABEL[bucket],
    avgDays: avg(totals[bucket]),
  }));
}

/** Applications received per day over the last `days` days. */
function trend(apps: ApplicationRecord[], days = 14): TrendPoint[] {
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
    inProgress: apps.filter((a) => kindOf(a) === "active").length,
    confirmed: apps.filter((a) => kindOf(a) === "final").length,
    bucketCounts: countByBucket(apps),
    bucketTime: timeInBucket(apps),
    applicantsPerJob: jobs.map((j) => ({
      jobId: j.id,
      jobTitle: j.title,
      applicants: apps.filter((a) => a.jobId === j.id).length,
    })),
    trend: trend(apps),
  });
}

/**
 * GET /api/analytics/jobs/:id — one job's REAL stages: how many applications
 * sit in each and how long they wait there. Scoped: a recruiter may only ask
 * about their own job.
 */
export async function getJobPipelineAnalytics(
  jobId: string,
  recruiterId?: string
): Promise<JobPipelineAnalytics> {
  await latency(360, 640);
  maybeFail("load this job's pipeline stats", "Retry in a moment.");

  const job: Job | undefined = db.jobs.find(
    (j) => j.id === jobId && (!recruiterId || j.postedByRecruiterId === recruiterId)
  );
  if (!job) {
    throw new ApiError("We couldn't find that job.", 404, "Pick another job.");
  }
  const apps = db.applications.filter((a) => a.jobId === job.id);

  const totals: Record<string, { days: number; n: number }> = {};
  for (const app of apps) {
    for (const { event, days } of durations(app)) {
      const b = (totals[event.stageId] ??= { days: 0, n: 0 });
      b.days += days;
      b.n += 1;
    }
  }

  const ids = [...sorted(job.pipeline).map((s) => s.id), ...OUTCOME_STAGE_IDS];
  return clone({
    jobId: job.id,
    jobTitle: job.title,
    vacancies: job.vacancies,
    confirmed: capacity(job, apps.map((a) => a.stageId)).confirmed,
    stages: ids.map((id) => {
      const info = stageInfo(job.pipeline, id);
      return {
        stageId: id,
        name: info.name,
        kind: info.kind,
        position: info.position,
        count: apps.filter((a) => a.stageId === id).length,
        avgDays: info.kind === "applied" || info.kind === "active" ? avg(totals[id]) : 0,
      };
    }),
  });
}

/** GET /api/analytics/org — a company admin's view of THEIR company: every
 *  recruiter and job of that company, nothing from any other company. */
export async function getOrgAnalytics(adminId: string): Promise<OrgAnalytics> {
  await latency(420, 780);
  maybeFail("load organisation analytics", "Retry in a moment.");
  const { company } = requireAdmin(adminId);

  const recruiters = db.users.filter(
    (u) =>
      u.role === "recruiter" &&
      u.companyId === company.id &&
      !u.deletedAt &&
      u.status !== "pending" &&
      u.status !== "rejected"
  );
  const companyJobs = db.jobs.filter((j) => j.companyId === company.id);
  const companyJobIds = new Set(companyJobs.map((j) => j.id));
  const companyApps = db.applications.filter((a) => companyJobIds.has(a.jobId));

  return clone({
    totalJobs: companyJobs.length,
    totalApplications: companyApps.length,
    totalHires: companyApps.filter((a) => kindOf(a) === "final").length,
    totalRecruiters: recruiters.length,
    bucketCounts: countByBucket(companyApps),
    trend: trend(companyApps, 21),
    recruiterBreakdown: recruiters.map((r) => {
      const jobs = db.jobs.filter((j) => j.postedByRecruiterId === r.id);
      const jobIds = new Set(jobs.map((j) => j.id));
      const apps = db.applications.filter((a) => jobIds.has(a.jobId));
      return {
        recruiterId: r.id,
        recruiterName: r.name,
        jobs: jobs.length,
        applications: apps.length,
        hires: apps.filter((a) => kindOf(a) === "final").length,
      };
    }),
  });
}
