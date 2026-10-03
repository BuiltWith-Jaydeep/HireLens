// The fake server's analytics — the mock bodies the analytics adapters ran on
// before phases.md B12, with the rules the server follows
// (server/src/services/analytics.ts): the scope is the actor's own jobs or own
// company; a day is a day in India; drafts aren't counted as jobs; a job in
// "closing" is still open; "Applicants per job" is the top 10; deleted
// recruiters' closed jobs come as one "Former recruiters" row.

import {
  FORMER_RECRUITERS_ID,
  FORMER_RECRUITERS_NAME,
  OPEN_JOB_STATUSES,
  ORG_TREND_DAYS,
  RECRUITER_TREND_DAYS,
  avgDays,
  bucketCountsOf,
  bucketTimeOf,
  istDay,
  topJobs,
  trendOf,
  type TimeTotal,
} from "@shared/analytics";
import { OUTCOME_STAGE_IDS, capacity, sorted, stageInfo } from "@shared/pipeline";
import type {
  ApplicationRecord,
  JobPipelineAnalytics,
  OrgAnalytics,
  ProgressBucket,
  RecruiterAnalytics,
  StageKind,
} from "@shared/types";
import { bucketOf } from "@shared/types";
import { ApiError, clone } from "../../lib/api/client";
import { requireAdmin, requireCompanyMember } from "../../lib/api/internal";
import { db } from "../../lib/api/store";

function kindOf(app: ApplicationRecord): StageKind {
  const job = db.jobs.find((j) => j.id === app.jobId);
  return job ? stageInfo(job.pipeline, app.stageId).kind : "applied";
}

function countsOf(apps: ApplicationRecord[]): Partial<Record<ProgressBucket, number>> {
  const out: Partial<Record<ProgressBucket, number>> = {};
  for (const a of apps) {
    const bucket = bucketOf(kindOf(a));
    out[bucket] = (out[bucket] ?? 0) + 1;
  }
  return out;
}

/** Days between consecutive timeline events (the last one runs to now). */
function durations(app: ApplicationRecord) {
  return app.timeline.map((from, i) => {
    const to = app.timeline[i + 1];
    const end = to ? +new Date(to.at) : Date.now();
    return { event: from, days: Math.max(0, (end - +new Date(from.at)) / 86400000) };
  });
}

function timeTotals<K extends string>(apps: ApplicationRecord[], keyOf: (e: ApplicationRecord["timeline"][number]) => K) {
  const totals: Partial<Record<K, TimeTotal>> = {};
  for (const app of apps) {
    for (const { event, days } of durations(app)) {
      const t = (totals[keyOf(event)] ??= { days: 0, n: 0 });
      t.days += days;
      t.n += 1;
    }
  }
  return totals;
}

function trend(apps: ApplicationRecord[], days: number) {
  const perDay = new Map<string, number>();
  for (const a of apps) perDay.set(istDay(a.createdAt), (perDay.get(istDay(a.createdAt)) ?? 0) + 1);
  return trendOf(perDay, days);
}

/** GET /api/analytics/recruiter — only the acting recruiter's own jobs. */
export function fakeGetRecruiterAnalytics(actorId: string): RecruiterAnalytics {
  const { user } = requireCompanyMember(actorId);
  if (user.role !== "recruiter") throw new ApiError("You don't have access to this.", 403, "Go back to your dashboard.");

  const jobs = db.jobs.filter((j) => j.postedByRecruiterId === actorId);
  const jobIds = new Set(jobs.map((j) => j.id));
  const apps = db.applications.filter((a) => jobIds.has(a.jobId));
  const counts = countsOf(apps);

  return clone({
    openJobs: jobs.filter((j) => OPEN_JOB_STATUSES.includes(j.status)).length,
    totalApplications: apps.length,
    inProgress: counts["in-progress"] ?? 0,
    confirmed: counts.final ?? 0,
    bucketCounts: bucketCountsOf(counts),
    bucketTime: bucketTimeOf(timeTotals(apps, (e) => bucketOf(e.kind))),
    applicantsPerJob: topJobs(
      jobs
        .filter((j) => j.status !== "draft")
        .map((j) => ({
          jobId: j.id,
          jobTitle: j.title,
          applicants: apps.filter((a) => a.jobId === j.id).length,
          createdAt: j.createdAt,
        }))
    ).map(({ jobId, jobTitle, applicants }) => ({ jobId, jobTitle, applicants })),
    trend: trend(apps, RECRUITER_TREND_DAYS),
  });
}

/** GET /api/analytics/jobs/:id — one job's real stages, for its owner
 *  recruiter and its company's admin; anyone else gets the 404. */
export function fakeGetJobPipelineAnalytics(actorId: string, jobId: string): JobPipelineAnalytics {
  const { user } = requireCompanyMember(actorId);
  const job = db.jobs.find((j) => j.id === jobId);
  const allowed =
    job && user.companyId === job.companyId && ((user.role === "recruiter" && job.postedByRecruiterId === user.id) || user.role === "admin");
  if (!job || !allowed) throw new ApiError("We couldn't find that job.", 404, "Pick another job.");

  const apps = db.applications.filter((a) => a.jobId === job.id);
  const totals = timeTotals(apps, (e) => e.stageId);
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
        avgDays: info.kind === "applied" || info.kind === "active" ? avgDays(totals[id]) : 0,
      };
    }),
  });
}

/** GET /api/analytics/org — the acting admin's own company. */
export function fakeGetOrgAnalytics(actorId: string): OrgAnalytics {
  const { company } = requireAdmin(actorId);

  const recruiters = db.users
    .filter(
      (u) => u.role === "recruiter" && u.companyId === company.id && !u.deletedAt && u.status !== "pending" && u.status !== "rejected"
    )
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const companyJobs = db.jobs.filter((j) => j.companyId === company.id);
  const counted = companyJobs.filter((j) => j.status !== "draft");
  const companyJobIds = new Set(companyJobs.map((j) => j.id));
  const companyApps = db.applications.filter((a) => companyJobIds.has(a.jobId));
  const counts = countsOf(companyApps);

  const row = (owns: (ownerId: string) => boolean) => {
    const jobIds = new Set(companyJobs.filter((j) => owns(j.postedByRecruiterId)).map((j) => j.id));
    const apps = companyApps.filter((a) => jobIds.has(a.jobId));
    return {
      jobs: counted.filter((j) => owns(j.postedByRecruiterId)).length,
      applications: apps.length,
      hires: countsOf(apps).final ?? 0,
    };
  };

  const breakdown: OrgAnalytics["recruiterBreakdown"] = recruiters.map((r) => ({
    recruiterId: r.id,
    recruiterName: r.name,
    ...row((id) => id === r.id),
  }));
  const onTeam = new Set(recruiters.map((r) => r.id));
  const former = row((id) => !onTeam.has(id));
  if (former.jobs > 0 || former.applications > 0) {
    breakdown.push({ former: true, recruiterId: FORMER_RECRUITERS_ID, recruiterName: FORMER_RECRUITERS_NAME, ...former });
  }

  return clone({
    totalJobs: counted.length,
    totalApplications: companyApps.length,
    totalHires: counts.final ?? 0,
    totalRecruiters: recruiters.length,
    bucketCounts: bucketCountsOf(counts),
    trend: trend(companyApps, ORG_TREND_DAYS),
    recruiterBreakdown: breakdown,
  });
}
