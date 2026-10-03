// Analytics through the adapters (HTTP → MSW → the fake server), with the
// rules of phases.md B12: the scope is the session's user, a day is a day in
// India, drafts aren't jobs, a closing job is open, top 10 jobs, and deleted
// recruiters' closed jobs come as one "Former recruiters" row.

import { describe, expect, it } from "vitest";
import * as api from ".";
import { db } from "./store";
import { FORMER_RECRUITERS_ID, TOP_JOBS, istDay } from "@shared/analytics";
import { jobInput, refusal, STAGES_A } from "../../test/fixtures";
import { createJob } from "../../test/hiring";
import { withActor } from "../../test/withActor";

const getRecruiterAnalytics = withActor(api.getRecruiterAnalytics);
const getJobPipelineAnalytics = withActor(api.getJobPipelineAnalytics);
const getOrgAnalytics = withActor(api.getOrgAnalytics);

const appsOf = (jobIds: string[]) => db.applications.filter((a) => jobIds.includes(a.jobId));

describe("recruiter analytics", () => {
  it("counts only the recruiter's own jobs; a closing job is open; drafts aren't charted", async () => {
    const sara = await getRecruiterAnalytics("u-rec-2");
    const own = db.jobs.filter((j) => j.postedByRecruiterId === "u-rec-2");
    expect(sara.totalApplications).toBe(appsOf(own.map((j) => j.id)).length);
    expect(sara.bucketCounts.reduce((n, b) => n + b.count, 0)).toBe(sara.totalApplications);
    // job-3 published + job-4 closing; job-7 is closed.
    expect(sara.openJobs).toBe(2);

    const amit = await getRecruiterAnalytics("u-rec-1");
    expect(amit.applicantsPerJob.map((j) => j.jobId)).not.toContain("job-6"); // a draft
    const applicants = amit.applicantsPerJob.map((j) => j.applicants);
    expect(applicants).toEqual([...applicants].sort((a, b) => b - a));
  });

  it("charts at most the ten jobs with the most applicants", async () => {
    for (let i = 0; i < TOP_JOBS + 1; i++) await createJob(jobInput(`Extra ${i}`, STAGES_A), "u-rec-1");
    const amit = await getRecruiterAnalytics("u-rec-1");
    expect(amit.applicantsPerJob).toHaveLength(TOP_JOBS);
    expect(amit.applicantsPerJob[0].applicants).toBeGreaterThan(0);
  });

  it("puts an application sent just after midnight in India on that India day", async () => {
    const before = (await getRecruiterAnalytics("u-rec-1")).trend.at(-1)!.applications;
    // 00:01 IST today is still yesterday in UTC.
    const midnightIst = +new Date(`${istDay(Date.now())}T00:00:00.000Z`) - 5.5 * 3_600_000;
    const app = db.applications.find((a) => a.jobId === "job-1")!;
    const wasToday = istDay(app.createdAt) === istDay(Date.now());
    app.createdAt = new Date(midnightIst + 60_000).toISOString();
    const after = (await getRecruiterAnalytics("u-rec-1")).trend.at(-1)!.applications;
    expect(after).toBe(before + (wasToday ? 0 : 1));
  });

  it("is refused for an admin and a candidate", async () => {
    expect((await refusal(getRecruiterAnalytics("u-admin-1"))).status).toBe(403);
    expect((await refusal(getRecruiterAnalytics("u-cand-1"))).status).toBe(403);
  });
});

describe("one job's analytics", () => {
  it("is read by the owner and the company's admin; a colleague and another company get the 404", async () => {
    const own = await getJobPipelineAnalytics("u-rec-1", "job-1");
    expect(own.stages.reduce((n, s) => n + s.count, 0)).toBe(appsOf(["job-1"]).length);
    expect((await getJobPipelineAnalytics("u-admin-1", "job-1")).jobId).toBe("job-1");
    expect((await refusal(getJobPipelineAnalytics("u-rec-2", "job-1"))).status).toBe(404);
    expect((await refusal(getJobPipelineAnalytics("u-admin-2", "job-1"))).status).toBe(404);
    expect((await refusal(getJobPipelineAnalytics("u-rec-5", "job-1"))).status).toBe(404);
  });
});

describe("company analytics", () => {
  it("counts the admin's own company without its drafts, and the rows add up", async () => {
    const org = await getOrgAnalytics("u-admin-1");
    const jobs = db.jobs.filter((j) => j.companyId === "co-1");
    expect(org.totalJobs).toBe(jobs.filter((j) => j.status !== "draft").length);
    expect(org.totalApplications).toBe(appsOf(jobs.map((j) => j.id)).length);
    expect(org.recruiterBreakdown.some((r) => r.former)).toBe(false);
    expect(org.recruiterBreakdown.reduce((n, r) => n + r.jobs, 0)).toBe(org.totalJobs);
    expect(org.recruiterBreakdown.reduce((n, r) => n + r.applications, 0)).toBe(org.totalApplications);
    expect(org.recruiterBreakdown.reduce((n, r) => n + r.hires, 0)).toBe(org.totalHires);

    // Another company's admin sees none of it.
    const other = await getOrgAnalytics("u-admin-2");
    expect(other.totalJobs).toBe(db.jobs.filter((j) => j.companyId === "co-2" && j.status !== "draft").length);
    expect(other.recruiterBreakdown.map((r) => r.recruiterId)).toEqual(["u-rec-5"]);
  });

  it("keeps a deleted recruiter's jobs in one last 'Former recruiters' row", async () => {
    const before = await getOrgAnalytics("u-admin-1");
    db.users.find((u) => u.id === "u-rec-2")!.deletedAt = new Date().toISOString();
    const org = await getOrgAnalytics("u-admin-1");

    expect(org.totalRecruiters).toBe(before.totalRecruiters - 1);
    expect(org.totalJobs).toBe(before.totalJobs);
    const former = org.recruiterBreakdown.at(-1)!;
    expect(former).toMatchObject({ former: true, recruiterId: FORMER_RECRUITERS_ID, recruiterName: "Former recruiters" });
    expect(former.jobs).toBe(before.recruiterBreakdown.find((r) => r.recruiterId === "u-rec-2")!.jobs);
    expect(org.recruiterBreakdown.reduce((n, r) => n + r.applications, 0)).toBe(org.totalApplications);
  });

  it("is refused for a recruiter", async () => {
    expect((await refusal(getOrgAnalytics("u-rec-1"))).status).toBe(403);
  });
});
