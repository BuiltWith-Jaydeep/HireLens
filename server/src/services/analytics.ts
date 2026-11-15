// Analytics (phases.md B12), ported from the mock's analytics.ts — every
// number is counted in the database, and the scope is part of the query: a
// recruiter's call is filtered to their own jobs, an admin's to their company.
// The actor is always the session's user — never an id from the request.
//
// Jobs have different pipelines, so numbers across jobs are counted by
// progress bucket; one job's view shows its real stages.
//
// Owner decisions of 2026-10-03: a day is a day in India; drafts aren't
// counted as jobs; a job in "closing" is still open; "Applicants per job" is
// the top 10; deleted recruiters' closed jobs come as one "Former recruiters"
// row so the rows add up to the totals.
import {
  ANALYTICS_TIME_ZONE,
  FORMER_RECRUITERS_ID,
  FORMER_RECRUITERS_NAME,
  OPEN_JOB_STATUSES,
  ORG_TREND_DAYS,
  RECRUITER_TREND_DAYS,
  avgDays,
  bucketCountsOf,
  bucketTimeOf,
  topJobs,
  trendOf,
  trendStart,
  type TimeTotal,
} from "@shared/analytics.js";
import { APPLIED_STAGE_ID, FINAL_STAGE_ID, OUTCOME_STAGE_IDS, capacity, stageInfo } from "@shared/pipeline.js";
import type { JobPipelineAnalytics, OrgAnalytics, ProgressBucket, RecruiterAnalytics, TrendPoint } from "@shared/types/index.js";
import { bucketOf } from "@shared/types/index.js";
import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/db.js";
import { enums } from "../lib/enums.js";
import { HttpError } from "../lib/errors.js";
import type { Actor } from "../middleware/requireAuth.js";
import { jobInclude, stageIdOf, toPipeline } from "./hiring.js";
import { companyIdOf } from "./views.js";

const jobNotFound = () => new HttpError(404, "We couldn't find that job.", "Pick another job.");
const forbidden = () => new HttpError(403, "You don't have access to this.", "Go back to your dashboard.");

/** Which jobs a read may count — always inside one company. */
interface Scope {
  companyId: string;
  recruiterId?: string;
}
const scopeSql = (s: Scope) =>
  s.recruiterId
    ? Prisma.sql`j."companyId" = ${s.companyId} AND j."postedByRecruiterId" = ${s.recruiterId}`
    : Prisma.sql`j."companyId" = ${s.companyId}`;

/** An application's progress bucket, from where it sits now. */
const BUCKET_SQL = Prisma.sql`CASE
  WHEN a."outcome" IS NOT NULL THEN a."outcome"::text
  WHEN a."stageId" = ${APPLIED_STAGE_ID} THEN 'applied'
  WHEN a."stageId" = ${FINAL_STAGE_ID} THEN 'final'
  ELSE 'in-progress' END`;

type Counts = Partial<Record<ProgressBucket, number>>;

/** Applications per bucket, grouped by the job or by the job's owner. */
async function bucketCountsBy(scope: Scope, by: "job" | "owner"): Promise<Map<string, Counts>> {
  const key = by === "job" ? Prisma.sql`j."id"` : Prisma.sql`j."postedByRecruiterId"`;
  const rows = await prisma.$queryRaw<{ key: string; bucket: ProgressBucket; n: number }[]>`
    SELECT ${key} AS "key", ${BUCKET_SQL} AS "bucket", COUNT(*)::int AS "n"
    FROM "Application" a
    JOIN "Job" j ON j."id" = a."jobId"
    WHERE ${scopeSql(scope)}
    GROUP BY 1, 2`;
  const out = new Map<string, Counts>();
  for (const r of rows) {
    const counts = out.get(r.key) ?? {};
    counts[r.bucket] = r.n;
    out.set(r.key, counts);
  }
  return out;
}

const sum = (c: Counts) => Object.values(c).reduce((n, v) => n + (v ?? 0), 0);
function merge(all: Iterable<Counts>): Counts {
  const out: Counts = {};
  for (const counts of all) {
    for (const [bucket, n] of Object.entries(counts)) out[bucket as ProgressBucket] = (out[bucket as ProgressBucket] ?? 0) + (n ?? 0);
  }
  return out;
}

/**
 * Days spent after each timeline event until the next one (the last one runs
 * to now), added up per event kind or per stage id. Each visit to a stage
 * counts once.
 */
async function timeTotals(where: Prisma.Sql, by: "kind" | "stage"): Promise<Map<string, TimeTotal>> {
  const key = by === "kind" ? Prisma.sql`e."kind"::text` : Prisma.sql`e."stageId"`;
  const now = new Date();
  const rows = await prisma.$queryRaw<{ key: string; days: number; n: number }[]>`
    SELECT t."key", SUM(t."days")::float8 AS "days", COUNT(*)::int AS "n"
    FROM (
      SELECT ${key} AS "key",
        GREATEST(0, EXTRACT(EPOCH FROM (
          COALESCE(LEAD(e."at") OVER (PARTITION BY e."applicationId" ORDER BY e."at", e."id"), ${now}::timestamptz) - e."at"
        )) / 86400) AS "days"
      FROM "StageEvent" e
      JOIN "Application" a ON a."id" = e."applicationId"
      JOIN "Job" j ON j."id" = a."jobId"
      WHERE ${where}
    ) t
    GROUP BY 1`;
  return new Map(rows.map((r) => [r.key, { days: r.days, n: r.n }]));
}

/** Applications received per India day over the last `days` days. */
async function trend(scope: Scope, days: number): Promise<TrendPoint[]> {
  const rows = await prisma.$queryRaw<{ day: string; n: number }[]>`
    SELECT to_char(a."createdAt" AT TIME ZONE ${ANALYTICS_TIME_ZONE}, 'YYYY-MM-DD') AS "day", COUNT(*)::int AS "n"
    FROM "Application" a
    JOIN "Job" j ON j."id" = a."jobId"
    WHERE ${scopeSql(scope)} AND a."createdAt" >= ${trendStart(days)}
    GROUP BY 1`;
  return trendOf(new Map(rows.map((r) => [r.day, r.n])), days);
}

// -------------------------------------------------------------- recruiter ---

/** GET /api/analytics/recruiter — only the signed-in recruiter's own jobs. */
export async function getRecruiterAnalytics(actor: Actor): Promise<RecruiterAnalytics> {
  if (actor.role !== "recruiter") throw forbidden();
  const scope: Scope = { companyId: companyIdOf(actor), recruiterId: actor.id };

  const [jobs, perJob, time, trendPoints] = await Promise.all([
    prisma.job.findMany({
      where: { postedByRecruiterId: actor.id, companyId: scope.companyId },
      select: { id: true, title: true, status: true, createdAt: true },
    }),
    bucketCountsBy(scope, "job"),
    timeTotals(scopeSql(scope), "kind"),
    trend(scope, RECRUITER_TREND_DAYS),
  ]);

  const counts = merge(perJob.values());
  const times: Partial<Record<ProgressBucket, TimeTotal>> = {};
  for (const [kind, total] of time) times[bucketOf(enums.stageKind.fromDb(kind as never))] = total;

  return {
    openJobs: jobs.filter((j) => OPEN_JOB_STATUSES.includes(j.status)).length,
    totalApplications: sum(counts),
    inProgress: counts["in-progress"] ?? 0,
    confirmed: counts.final ?? 0,
    bucketCounts: bucketCountsOf(counts),
    bucketTime: bucketTimeOf(times),
    applicantsPerJob: topJobs(
      jobs
        .filter((j) => j.status !== "draft")
        .map((j) => ({ jobId: j.id, jobTitle: j.title, applicants: sum(perJob.get(j.id) ?? {}), createdAt: j.createdAt.toISOString() }))
    ).map(({ jobId, jobTitle, applicants }) => ({ jobId, jobTitle, applicants })),
    trend: trendPoints,
  };
}

// ---------------------------------------------------------------- one job ---

/**
 * GET /api/analytics/jobs/:id — one job's REAL stages: how many applications
 * sit in each and how long they wait there. For the job's owner recruiter and
 * its company's admin; anyone else gets the same 404 as a missing job.
 */
export async function getJobPipelineAnalytics(actor: Actor, jobId: string): Promise<JobPipelineAnalytics> {
  const job = await prisma.job.findUnique({ where: { id: jobId }, include: jobInclude });
  const allowed =
    job &&
    actor.companyId === job.companyId &&
    ((actor.role === "recruiter" && job.postedByRecruiterId === actor.id) || actor.role === "admin");
  if (!job || !allowed) throw jobNotFound();

  const [placed, time] = await Promise.all([
    prisma.application.groupBy({ by: ["stageId", "outcome"], where: { jobId }, _count: { _all: true } }),
    timeTotals(Prisma.sql`a."jobId" = ${jobId}`, "stage"),
  ]);
  const counts = new Map(placed.map((p) => [stageIdOf(p), p._count._all]));

  const pipeline = toPipeline(job.stages);
  const ids = [...pipeline.map((s) => s.id), ...OUTCOME_STAGE_IDS];
  return {
    jobId: job.id,
    jobTitle: job.title,
    vacancies: job.vacancies,
    confirmed: capacity(job, Array.from({ length: counts.get(FINAL_STAGE_ID) ?? 0 }, () => FINAL_STAGE_ID)).confirmed,
    stages: ids.map((id) => {
      const info = stageInfo(pipeline, id);
      return {
        stageId: id,
        name: info.name,
        kind: info.kind,
        position: info.position,
        count: counts.get(id) ?? 0,
        avgDays: info.kind === "applied" || info.kind === "active" ? avgDays(time.get(id)) : 0,
      };
    }),
  };
}

// ------------------------------------------------------------ the company ---

/** The statuses of a recruiter who is (or was) part of the team — not a
 *  signup still waiting or turned away. */
const TEAM_STATUSES = ["active", "invited", "disabled"] as const;

/** GET /api/analytics/org — the admin's own company: every recruiter and job
 *  of that company, nothing from any other. Drafts aren't counted as jobs. */
export async function getOrgAnalytics(actor: Actor): Promise<OrgAnalytics> {
  const companyId = companyIdOf(actor);
  const scope: Scope = { companyId };

  const [recruiters, jobsByOwner, perOwner, trendPoints] = await Promise.all([
    prisma.user.findMany({
      where: { role: "recruiter", companyId, deletedAt: null, status: { in: [...TEAM_STATUSES] } },
      select: { id: true, name: true, status: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    prisma.job.groupBy({
      by: ["postedByRecruiterId"],
      where: { companyId, status: { not: "draft" } },
      _count: { _all: true },
    }),
    bucketCountsBy(scope, "owner"),
    trend(scope, ORG_TREND_DAYS),
  ]);

  const jobsOf = new Map(jobsByOwner.map((j) => [j.postedByRecruiterId, j._count._all]));
  const counts = merge(perOwner.values());
  const row = (ownerIds: string[]) => {
    const own = merge(ownerIds.map((id) => perOwner.get(id) ?? {}));
    return {
      jobs: ownerIds.reduce((n, id) => n + (jobsOf.get(id) ?? 0), 0),
      applications: sum(own),
      hires: own.final ?? 0,
    };
  };

  const breakdown: OrgAnalytics["recruiterBreakdown"] = recruiters.map((r) => ({
    recruiterId: r.id,
    recruiterName: r.name,
    ...row([r.id]),
  }));
  // Jobs whose owner left the team (a deleted recruiter keeps their closed jobs).
  const onTeam = new Set(recruiters.map((r) => r.id));
  const formerIds = [...new Set([...jobsOf.keys(), ...perOwner.keys()])].filter((id) => !onTeam.has(id));
  const former = row(formerIds);
  if (former.jobs > 0 || former.applications > 0) {
    breakdown.push({ former: true, recruiterId: FORMER_RECRUITERS_ID, recruiterName: FORMER_RECRUITERS_NAME, ...former });
  }

  return {
    totalJobs: [...jobsOf.values()].reduce((n, v) => n + v, 0),
    totalApplications: sum(counts),
    totalHires: counts.final ?? 0,
    totalRecruiters: recruiters.filter((r) => r.status === "active").length,
    bucketCounts: bucketCountsOf(counts),
    trend: trendPoints,
    recruiterBreakdown: breakdown,
  };
}
