// WHOLE-SYSTEM scenario across every role, driven through the same adapter
// functions the pages call (the future REST endpoints). It proves the modules
// work together: company onboarding (CEO signup → email code → super-admin
// approval) → recruiter self-signup matched to the company → admin approval →
// per-job pipelines → Kanban → capacity notification (no auto-close) → manual
// two-step close → candidate outcome → company-scoped analytics.

import { describe, expect, it } from "vitest";
import {
  registerCompany,
  requestRecruiterAccess,
  signInWithPassword,
  verifyEmail,
} from "../lib/api";
import * as api from "../lib/api";
import { FINAL_STAGE_ID, normalizeOrder, sorted } from "@shared/pipeline";
import { applyMany, jobInput, latestCode, notificationsOf, stageId, STAGES_A, STAGES_B } from "./fixtures";
import { withActor } from "./withActor";
import { createJob, finalizeJobClose, getAllJobs, getApplications, getJob, getJobs, getMyApplications, requestJobClose, updateApplicationStage, updateJob } from "./hiring";

// Switched to HTTP in B8: the actor is the session, so each call names who acts.
const approveCompanyRequest = withActor(api.approveCompanyRequest);
const approveRecruiterRequest = withActor(api.approveRecruiterRequest);
const getCompanyRequests = withActor(api.getCompanyRequests);
const getRecruiterRequests = withActor(api.getRecruiterRequests);
// Switched to HTTP in B12.
const getJobPipelineAnalytics = withActor(api.getJobPipelineAnalytics);
const getOrgAnalytics = withActor(api.getOrgAnalytics);

describe("HireLens end to end (frontend phase)", () => {
  it("runs the full hiring lifecycle with per-job pipelines and manual closing", async () => {
    // 1. A textile company's owner registers it; HireLens reviews and approves.
    await registerCompany({
      fullName: "Kiran Joshi",
      email: "kiran@loomcraft.in",
      mobile: "9812312312",
      password: "Loom#2026",
      designation: "Owner",
      company: {
        name: "Loomcraft Textiles Pvt Ltd",
        website: "https://www.loomcraft.in",
        linkedInUrl: "https://www.linkedin.com/company/loomcraft",
        industryId: "textiles-crafts",
        size: "11-50",
        hqCity: "Surat",
        about: "Loomcraft weaves and prints cotton fabric for boutique labels across India, from our Surat mill.",
      },
    });
    const verified = await verifyEmail("kiran@loomcraft.in", await latestCode("kiran@loomcraft.in"), "Loom#2026");
    expect(verified).toMatchObject({ outcome: "awaiting-approval", reviewer: "hirelens" });
    const [coReq] = (await getCompanyRequests("u-super-1")).filter((r) => r.applicant.email === "kiran@loomcraft.in");
    await approveCompanyRequest("u-super-1", coReq.id);
    const kiran = await signInWithPassword("kiran@loomcraft.in", "Loom#2026");
    expect(kiran).toMatchObject({ role: "admin", company: "Loomcraft Textiles Pvt Ltd" });

    // 2. Raj signs up as a recruiter; the website matches Loomcraft, he
    //    verifies his email and Kiran (not any other admin) approves him.
    await requestRecruiterAccess({
      fullName: "Raj Patel",
      email: "raj@loomcraft.in",
      mobile: "9876501234",
      password: "Raj#2026x",
      designation: "HR",
      company: {
        name: "Loomcraft",
        website: "careers.loomcraft.in",
        linkedInUrl: "https://www.linkedin.com/in/raj-patel",
        industryId: "textiles-crafts",
        size: "11-50",
        hqCity: "Surat",
        about: "",
      },
    });
    expect(await verifyEmail("raj@loomcraft.in", await latestCode("raj@loomcraft.in"), "Raj#2026x")).toMatchObject({
      outcome: "awaiting-approval",
      reviewer: "company-admin",
      companyName: "Loomcraft Textiles Pvt Ltd",
    });
    expect(await getRecruiterRequests("u-admin-1")).not.toContainEqual(expect.objectContaining({ applicant: expect.objectContaining({ email: "raj@loomcraft.in" }) }));
    const [recReq] = await getRecruiterRequests(kiran.id);
    expect(recReq.matchedBy).toBe("website");
    await approveRecruiterRequest(kiran.id, recReq.id);
    const raj = await signInWithPassword("raj@loomcraft.in", "Raj#2026x");
    expect(raj).toMatchObject({ role: "recruiter", company: "Loomcraft Textiles Pvt Ltd" });

    // 3. Raj posts two jobs, each with its own pipeline, under his company.
    const jobA = await createJob(jobInput("Job A", STAGES_A, { vacancies: 2 }), raj.id);
    const jobB = await createJob(jobInput("Job B", STAGES_B, { vacancies: 5 }), raj.id);
    expect((await getJobs()).filter((j) => [jobA.id, jobB.id].includes(j.id))).toHaveLength(2);
    expect(jobA).toMatchObject({ companyId: kiran.companyId, company: "Loomcraft Textiles Pvt Ltd" });
    expect(await getAllJobs("u-admin-1")).not.toContainEqual(expect.objectContaining({ id: jobA.id }));

    // 3. Candidates apply; each gets a one-time AI match score; Raj is told.
    const appsA = await applyMany(jobA, 4);
    await applyMany(jobB, 2);
    expect((await getApplications(jobA.id)).every((a) => typeof a.matchScore === "number")).toBe(true);
    expect((await notificationsOf(raj.id)).filter((n) => n.kind === "new-applicant")).toHaveLength(6);

    // 4. Kanban: move three candidates on Job A through Exam to Selected.
    const exam = stageId(jobA, "Exam");
    for (const app of appsA.slice(0, 3)) {
      await updateApplicationStage(app.id, exam);
      await updateApplicationStage(app.id, FINAL_STAGE_ID);
    }
    // Job B's board is untouched by Job A's moves.
    expect((await getApplications(jobB.id)).every((a) => a.stage.kind === "applied")).toBe(true);

    // 5. Capacity: reached at 2, exceeded at 3 — the job stays open; one notice each.
    expect((await getJob(jobA.id)).status).toBe("published");
    const capNotes = (uid: string) =>
      notificationsOf(uid).then((ns) => ns.filter((n) => n.kind === "capacity-reached" && n.jobId === jobA.id));
    expect(await capNotes(raj.id)).toHaveLength(1);
    expect(await capNotes(kiran.id)).toHaveLength(1);
    // Another company's admin never hears about Loomcraft's jobs.
    expect(await capNotes("u-admin-1")).toHaveLength(0);

    // 6. Raj edits Job B's pipeline (rename + remove an empty stage); Job A is unaffected.
    const [applied, tech, , hr, final] = sorted(jobB.pipeline);
    await updateJob(jobB.id, { pipeline: normalizeOrder([applied, { ...tech, name: "Tech Round" }, hr, final]) });
    expect((await getJob(jobB.id)).pipeline.map((s) => s.name)).toEqual(["Applied", "Tech Round", "HR Interview", "Selected"]);
    expect((await getJob(jobA.id)).pipeline.map((s) => s.name)).toEqual(STAGES_A);

    // 7. Raj requests the close (manual). The job leaves the board; admins are asked.
    await requestJobClose(jobA.id, raj.id);
    expect((await getJobs()).some((j) => j.id === jobA.id)).toBe(false);
    expect((await notificationsOf(kiran.id))[0].kind).toBe("close-requested");

    // 8. Admin finalizes: over capacity (3/2) → must keep exactly 2.
    const [keep1, keep2, extra, open] = appsA;
    await expect(finalizeJobClose(jobA.id, "u-admin-1", { mode: "keep-all" })).rejects.toThrow(/couldn't find/);
    await finalizeJobClose(jobA.id, kiran.id, { mode: "select", keepIds: [keep1.id, keep2.id] });
    const finalBoard = await getApplications(jobA.id);
    expect((await getJob(jobA.id)).status).toBe("closed");
    expect(finalBoard.filter((a) => a.stage.kind === "final").map((a) => a.id).sort()).toEqual([keep1.id, keep2.id].sort());
    expect(finalBoard.find((a) => a.id === extra.id)!.rejectionReason).toBe("The position has been filled.");
    expect(finalBoard.find((a) => a.id === open.id)!.rejectionReason).toBe("This position has been closed.");
    expect((await notificationsOf(raj.id))[0].kind).toBe("job-closed");

    // 9. The candidate sees their outcome — and no scores.
    const mine = (await getMyApplications(extra.candidateId)).find((a) => a.jobId === jobA.id)!;
    expect(mine.stage.kind).toBe("rejected");
    expect(mine.matchScore).toBeUndefined();
    expect((await notificationsOf(extra.candidateId))[0].kind).toBe("job-closed");

    // 10. Analytics agree with the board.
    const jobStats = await getJobPipelineAnalytics(raj.id, jobA.id);
    expect(jobStats.confirmed).toBe(2);
    expect(jobStats.stages.map((s) => s.name)).toEqual(["Applied", "Exam", "Selected", "Rejected", "Withdrawn", "Offer declined"]);
    const org = await getOrgAnalytics(kiran.id);
    expect(org.bucketCounts.reduce((n, b) => n + b.count, 0)).toBe(org.totalApplications);
    expect(org.totalJobs).toBe(2);
    expect(org.totalRecruiters).toBe(1);
  });
});
