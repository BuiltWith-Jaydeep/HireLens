// B12 — analytics: /api/analytics/{recruiter,jobs/:id,org}.
// The numbers the SQL returns are compared with the same numbers worked out in
// plain code from the demo seed's rows (shared/demo — what the mock counted),
// plus what only the server can prove: who may read what, the company scope,
// the India day, drafts left out, the top 10 and the "Former recruiters" row.
import { beforeAll, describe, expect, test } from "bun:test";
import request from "supertest";
import {
  FORMER_RECRUITERS_ID,
  ORG_TREND_DAYS,
  RECRUITER_TREND_DAYS,
  TOP_JOBS,
  avgDays,
  istDay,
  trendOf,
  type TimeTotal,
} from "@shared/analytics.js";
import { mockApplications, mockJobs, mockUsers } from "@shared/demo/mockData.js";
import { stageInfo } from "@shared/pipeline.js";
import type { ApplicationRecord, JobPipelineAnalytics, OrgAnalytics, ProgressBucket, RecruiterAnalytics } from "@shared/types/index.js";
import { bucketOf } from "@shared/types/index.js";
import { createApp } from "../src/app.js";
import { loginAs, mkLoginUser, sessionCookieOf } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { mkApplication, mkJob } from "./helpers/factory.js";

const app = createApp();
const T = DB_TIMEOUT;
let neha: string; // admin of co-1
let ritu: string; // admin of co-2
let amit: string; // recruiter of co-1 (u-rec-1)
let sara: string; // recruiter of co-1 (u-rec-2)

beforeAll(async () => {
  await resetAndSeed();
  neha = await loginAs(app, "neha@hirelens.com");
  ritu = await loginAs(app, "ritu@threadline.in");
  amit = await loginAs(app, "amit@hirelens.com");
  sara = await loginAs(app, "sara@hirelens.com");
}, T);

const get = (path: string, cookie = "") => request(app).get(path).set("Cookie", cookie);
const recruiterStats = async (cookie: string) => (await get("/api/analytics/recruiter", cookie)).body as RecruiterAnalytics;
const orgStats = async (cookie: string) => (await get("/api/analytics/org", cookie)).body as OrgAnalytics;

// ------------------------------------------- the same numbers, in plain code ---

const jobOf = (a: ApplicationRecord) => mockJobs.find((j) => j.id === a.jobId)!;
const bucketNow = (a: ApplicationRecord): ProgressBucket => bucketOf(stageInfo(jobOf(a).pipeline, a.stageId).kind);
const appsOfJobs = (jobIds: string[]) => mockApplications.filter((a) => jobIds.includes(a.jobId));
const countIn = (apps: ApplicationRecord[], bucket: ProgressBucket) => apps.filter((a) => bucketNow(a) === bucket).length;

function timeBy(apps: ApplicationRecord[], keyOf: (e: ApplicationRecord["timeline"][number]) => string) {
  const totals = new Map<string, TimeTotal>();
  for (const a of apps) {
    a.timeline.forEach((e, i) => {
      const end = a.timeline[i + 1] ? +new Date(a.timeline[i + 1]!.at) : Date.now();
      const t = totals.get(keyOf(e)) ?? { days: 0, n: 0 };
      t.days += Math.max(0, (end - +new Date(e.at)) / 86_400_000);
      t.n += 1;
      totals.set(keyOf(e), t);
    });
  }
  return totals;
}
function trendFor(apps: ApplicationRecord[], days: number) {
  const perDay = new Map<string, number>();
  for (const a of apps) perDay.set(istDay(a.createdAt), (perDay.get(istDay(a.createdAt)) ?? 0) + 1);
  return trendOf(perDay, days);
}
/** "Now" moves while a test runs — an average may differ in its last decimal. */
const near = (actual: number, expected: number) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(0.11);

// =============================================================== recruiter ===
describe("GET /api/analytics/recruiter", () => {
  test("normal: the demo seed's numbers for the recruiter's own jobs", async () => {
    const jobs = mockJobs.filter((j) => j.postedByRecruiterId === "u-rec-1");
    const apps = appsOfJobs(jobs.map((j) => j.id));
    const a = await recruiterStats(amit);

    expect(a.openJobs).toBe(jobs.filter((j) => j.status === "published" || j.status === "closing").length);
    expect(a.totalApplications).toBe(apps.length);
    expect(a.inProgress).toBe(countIn(apps, "in-progress"));
    expect(a.confirmed).toBe(countIn(apps, "final"));
    for (const b of a.bucketCounts) expect(b.count).toBe(countIn(apps, b.bucket));
    expect(a.bucketCounts.map((b) => b.label)).toEqual(["Applied", "In progress", "Selected", "Rejected", "Withdrawn", "Offer declined"]);

    const time = timeBy(apps, (e) => bucketOf(e.kind));
    expect(a.bucketTime.map((b) => b.bucket)).toEqual(["applied", "in-progress"]);
    for (const b of a.bucketTime) near(b.avgDays, avgDays(time.get(b.bucket)));

    expect(a.trend).toEqual(trendFor(apps, RECRUITER_TREND_DAYS));

    // Drafts aren't charted; the busiest job comes first.
    const charted = jobs.filter((j) => j.status !== "draft");
    expect(a.applicantsPerJob).toHaveLength(Math.min(TOP_JOBS, charted.length));
    for (const row of a.applicantsPerJob) {
      expect(charted.some((j) => j.id === row.jobId)).toBe(true);
      expect(row.applicants).toBe(appsOfJobs([row.jobId]).length);
    }
    const applicants = a.applicantsPerJob.map((j) => j.applicants);
    expect(applicants).toEqual([...applicants].sort((x, y) => y - x));
  }, T);

  test("normal: a job waiting to be closed still counts as open", async () => {
    // Sara: job-3 published, job-4 closing, job-7 closed.
    expect((await recruiterStats(sara)).openJobs).toBe(2);
  }, T);

  test("edge: only a recruiter — an admin, a candidate and a guest are refused", async () => {
    expect((await get("/api/analytics/recruiter", neha)).status).toBe(403);
    const candidate = await mkLoginUser();
    expect((await get("/api/analytics/recruiter", await sessionCookieOf(candidate.id))).status).toBe(403);
    expect((await get("/api/analytics/recruiter")).status).toBe(401);
  }, T);
});

// ================================================================= one job ===
describe("GET /api/analytics/jobs/:id", () => {
  test("normal: every seeded job's real stages, counts and average days", async () => {
    for (const job of mockJobs.filter((j) => j.postedByRecruiterId === "u-rec-1")) {
      const res = await get(`/api/analytics/jobs/${job.id}`, amit);
      expect(res.status).toBe(200);
      const stats = res.body as JobPipelineAnalytics;
      const apps = appsOfJobs([job.id]);
      const time = timeBy(apps, (e) => e.stageId);

      expect(stats).toMatchObject({ jobId: job.id, jobTitle: job.title, vacancies: job.vacancies });
      expect(stats.confirmed).toBe(apps.filter((a) => a.stageId === "final").length);
      expect(stats.stages.map((s) => s.stageId)).toEqual([
        ...[...job.pipeline].sort((x, y) => x.order - y.order).map((s) => s.id),
        "rejected",
        "withdrawn",
        "declined",
      ]);
      for (const s of stats.stages) {
        expect(s.count).toBe(apps.filter((a) => a.stageId === s.stageId).length);
        near(s.avgDays, s.kind === "applied" || s.kind === "active" ? avgDays(time.get(s.stageId)) : 0);
      }
      expect(stats.stages.reduce((n, s) => n + s.count, 0)).toBe(apps.length);
    }
  }, T);

  test("edge: the owner and the company's admin read it; a colleague, another company and a missing id get the same 404", async () => {
    expect((await get("/api/analytics/jobs/job-1", neha)).status).toBe(200);
    for (const cookie of [sara, ritu]) {
      const res = await get("/api/analytics/jobs/job-1", cookie);
      expect(res.status).toBe(404);
      expect((res.body as { error: { message: string } }).error.message).toBe("We couldn't find that job.");
    }
    expect((await get("/api/analytics/jobs/job-nope", amit)).status).toBe(404);
    expect((await get("/api/analytics/jobs/job-1")).status).toBe(401);
    const candidate = await mkLoginUser();
    expect((await get("/api/analytics/jobs/job-1", await sessionCookieOf(candidate.id))).status).toBe(403);
  }, T);
});

// ============================================================= the company ===
describe("GET /api/analytics/org", () => {
  test("normal: the demo seed's numbers for the admin's company, drafts left out, rows adding up", async () => {
    const jobs = mockJobs.filter((j) => j.companyId === "co-1");
    const counted = jobs.filter((j) => j.status !== "draft");
    const apps = appsOfJobs(jobs.map((j) => j.id));
    const team = mockUsers.filter(
      (u) => u.role === "recruiter" && u.companyId === "co-1" && !u.deletedAt && u.status !== "pending" && u.status !== "rejected"
    );
    const org = await orgStats(neha);

    expect(org.totalJobs).toBe(counted.length);
    expect(org.totalApplications).toBe(apps.length);
    expect(org.totalHires).toBe(countIn(apps, "final"));
    // Q-007: the tile counts only active recruiters; the rows below still list everyone on the team.
    expect(org.totalRecruiters).toBe(team.filter((u) => u.status === "active").length);
    for (const b of org.bucketCounts) expect(b.count).toBe(countIn(apps, b.bucket));
    expect(org.trend).toEqual(trendFor(apps, ORG_TREND_DAYS));

    expect(org.recruiterBreakdown.map((r) => r.recruiterId).sort()).toEqual(team.map((u) => u.id).sort());
    for (const row of org.recruiterBreakdown) {
      const own = appsOfJobs(jobs.filter((j) => j.postedByRecruiterId === row.recruiterId).map((j) => j.id));
      expect(row.jobs).toBe(counted.filter((j) => j.postedByRecruiterId === row.recruiterId).length);
      expect(row.applications).toBe(own.length);
      expect(row.hires).toBe(countIn(own, "final"));
    }
    expect(org.recruiterBreakdown.reduce((n, r) => n + r.jobs, 0)).toBe(org.totalJobs);
    expect(org.recruiterBreakdown.reduce((n, r) => n + r.applications, 0)).toBe(org.totalApplications);
  }, T);

  test("edge: another company's data is never counted", async () => {
    const jobs = mockJobs.filter((j) => j.companyId === "co-2");
    const org = await orgStats(ritu);
    expect(org.totalJobs).toBe(jobs.filter((j) => j.status !== "draft").length);
    expect(org.totalApplications).toBe(appsOfJobs(jobs.map((j) => j.id)).length);
    expect(org.recruiterBreakdown.map((r) => r.recruiterId)).toEqual(["u-rec-5"]);
  }, T);

  test("edge: only the company's admin — a recruiter and a guest are refused", async () => {
    expect((await get("/api/analytics/org", amit)).status).toBe(403);
    expect((await get("/api/analytics/org")).status).toBe(401);
  }, T);

  test("edge: the answers carry counts only — no candidate's name, email or score", async () => {
    const text = JSON.stringify([await orgStats(neha), await recruiterStats(amit), (await get("/api/analytics/jobs/job-1", amit)).body]);
    for (const key of ["candidateName", "candidateEmail", "matchScore", "email"]) expect(text.includes(`"${key}"`)).toBe(false);
    expect(text.includes("@")).toBe(false);
  }, T);
});

// ===================================================== rules of 2026-10-03 ===
// These change rows, so they run after the comparisons with the seed.
describe("day, top 10 and former recruiters", () => {
  test("edge: an application sent just after midnight in India counts for that India day", async () => {
    const before = (await recruiterStats(amit)).trend.at(-1)!.applications;
    // 00:01 IST today is still yesterday in UTC.
    const midnightIst = +new Date(`${istDay(Date.now())}T00:00:00.000Z`) - 5.5 * 3_600_000;
    await mkApplication("job-1", { createdAt: new Date(midnightIst + 60_000) });
    const after = await recruiterStats(amit);
    expect(after.trend.at(-1)!.applications).toBe(before + 1);
    expect((await orgStats(neha)).trend.at(-1)!.applications).toBeGreaterThanOrEqual(before + 1);
  }, T);

  test("edge: a new applicant and a move show at once in every number", async () => {
    const job = await mkJob({ title: "Sync Role" });
    const before = await orgStats(neha);
    const { application } = await mkApplication(job.id);
    const applied = await orgStats(neha);
    expect(applied.totalApplications).toBe(before.totalApplications + 1);
    expect(applied.totalJobs).toBe(before.totalJobs);

    await prisma.application.update({ where: { id: application.id }, data: { stageId: "final" } });
    const hired = await orgStats(neha);
    expect(hired.totalHires).toBe(before.totalHires + 1);
    expect(hired.recruiterBreakdown.find((r) => r.recruiterId === "u-rec-1")!.hires).toBe(
      before.recruiterBreakdown.find((r) => r.recruiterId === "u-rec-1")!.hires + 1
    );
    const stats = (await get(`/api/analytics/jobs/${job.id}`, amit)).body as JobPipelineAnalytics;
    expect(stats.confirmed).toBe(1);
    expect((await recruiterStats(amit)).confirmed).toBeGreaterThanOrEqual(1);
  }, T);

  test("edge: 'Applicants per job' is the ten busiest jobs, and a draft is never one of them", async () => {
    const recruiter = await mkLoginUser({ role: "recruiter", companyId: "co-1" });
    const cookie = await sessionCookieOf(recruiter.id);
    for (let i = 0; i < TOP_JOBS + 1; i++) {
      const job = await mkJob({ title: `Busy ${i}`, postedByRecruiterId: recruiter.id });
      if (i < 2) await mkApplication(job.id);
    }
    const draft = await mkJob({ title: "Draft", status: "draft", postedByRecruiterId: recruiter.id });

    const a = await recruiterStats(cookie);
    expect(a.openJobs).toBe(TOP_JOBS + 1);
    expect(a.applicantsPerJob).toHaveLength(TOP_JOBS);
    expect(a.applicantsPerJob.slice(0, 2).map((j) => j.applicants)).toEqual([1, 1]);
    expect(a.applicantsPerJob.some((j) => j.jobId === draft.id)).toBe(false);
    expect(a.totalApplications).toBe(2);
  }, T);

  test("edge: a deleted recruiter's closed job stays in the totals, in one last 'Former recruiters' row", async () => {
    const gone = await mkLoginUser({ role: "recruiter", companyId: "co-1", name: "Gone Recruiter" });
    const job = await mkJob({ title: "Old Role", status: "closed", closedAt: new Date(), postedByRecruiterId: gone.id });
    await mkApplication(job.id, { stageId: "final" });
    const before = await orgStats(neha);
    expect(before.recruiterBreakdown.some((r) => r.former)).toBe(false);

    await prisma.user.update({ where: { id: gone.id }, data: { deletedAt: new Date(), status: "disabled" } });
    const org = await orgStats(neha);
    expect(org.totalJobs).toBe(before.totalJobs);
    expect(org.totalHires).toBe(before.totalHires);
    expect(org.totalRecruiters).toBe(before.totalRecruiters - 1);
    expect(org.recruiterBreakdown.at(-1)).toEqual({
      former: true,
      recruiterId: FORMER_RECRUITERS_ID,
      recruiterName: "Former recruiters",
      jobs: 1,
      applications: 1,
      hires: 1,
    });
    expect(org.recruiterBreakdown.reduce((n, r) => n + r.jobs, 0)).toBe(org.totalJobs);
    expect(org.recruiterBreakdown.reduce((n, r) => n + r.hires, 0)).toBe(org.totalHires);
  }, T);
});
