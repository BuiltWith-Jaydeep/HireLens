// WHOLE-SYSTEM scenario across all three roles, driven through the same
// adapter functions the pages call (the future REST endpoints). It proves the
// modules work together: recruiter management → per-job pipelines → Kanban →
// capacity notification (no auto-close) → manual two-step close → candidate
// outcome → analytics.

import { describe, expect, it } from "vitest";
import {
  createJob,
  createRecruiter,
  finalizeJobClose,
  getApplications,
  getJob,
  getJobPipelineAnalytics,
  getJobs,
  getMyApplications,
  getNotifications,
  getOrgAnalytics,
  requestJobClose,
  setUserStatus,
  updateApplicationStage,
  updateJob,
} from "../lib/api";
import { FINAL_STAGE_ID, normalizeOrder, sorted } from "../lib/pipeline";
import { applyMany, jobInput, stageId, STAGES_A, STAGES_B } from "./fixtures";

describe("HireLens end to end (frontend phase)", () => {
  it("runs the full hiring lifecycle with per-job pipelines and manual closing", async () => {
    // 1. Admin creates a recruiter (the only way recruiters are created).
    const { user: raj } = await createRecruiter({
      name: "Raj Patel",
      email: "raj@hirelens.com",
      company: "HireLens",
    });
    await setUserStatus(raj.id, "active"); // first login would do this

    // 2. Raj posts two jobs, each with its own pipeline.
    const jobA = await createJob(jobInput("Job A", STAGES_A, { vacancies: 2 }), raj.id);
    const jobB = await createJob(jobInput("Job B", STAGES_B, { vacancies: 5 }), raj.id);
    expect((await getJobs()).filter((j) => j.postedByRecruiterId === raj.id)).toHaveLength(2);

    // 3. Candidates apply; each gets a one-time AI match score; Raj is told.
    const appsA = await applyMany(jobA, 4);
    await applyMany(jobB, 2);
    expect((await getApplications(jobA.id)).every((a) => typeof a.matchScore === "number")).toBe(true);
    expect((await getNotifications(raj.id)).filter((n) => n.kind === "new-applicant")).toHaveLength(6);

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
      getNotifications(uid).then((ns) => ns.filter((n) => n.kind === "capacity-reached" && n.jobId === jobA.id));
    expect(await capNotes(raj.id)).toHaveLength(1);
    expect(await capNotes("u-admin-1")).toHaveLength(1);

    // 6. Raj edits Job B's pipeline (rename + remove an empty stage); Job A is unaffected.
    const [applied, tech, , hr, final] = sorted(jobB.pipeline);
    await updateJob(jobB.id, { pipeline: normalizeOrder([applied, { ...tech, name: "Tech Round" }, hr, final]) });
    expect((await getJob(jobB.id)).pipeline.map((s) => s.name)).toEqual(["Applied", "Tech Round", "HR Interview", "Selected"]);
    expect((await getJob(jobA.id)).pipeline.map((s) => s.name)).toEqual(STAGES_A);

    // 7. Raj requests the close (manual). The job leaves the board; admins are asked.
    await requestJobClose(jobA.id, raj.id);
    expect((await getJobs()).some((j) => j.id === jobA.id)).toBe(false);
    expect((await getNotifications("u-admin-1"))[0].kind).toBe("close-requested");

    // 8. Admin finalizes: over capacity (3/2) → must keep exactly 2.
    const [keep1, keep2, extra, open] = appsA;
    await finalizeJobClose(jobA.id, "u-admin-1", { mode: "select", keepIds: [keep1.id, keep2.id] });
    const finalBoard = await getApplications(jobA.id);
    expect((await getJob(jobA.id)).status).toBe("closed");
    expect(finalBoard.filter((a) => a.stage.kind === "final").map((a) => a.id).sort()).toEqual([keep1.id, keep2.id].sort());
    expect(finalBoard.find((a) => a.id === extra.id)!.rejectionReason).toBe("The position has been filled.");
    expect(finalBoard.find((a) => a.id === open.id)!.rejectionReason).toBe("This position has been closed.");
    expect((await getNotifications(raj.id))[0].kind).toBe("job-closed");

    // 9. The candidate sees their outcome — and no scores.
    const mine = (await getMyApplications(extra.candidateId)).find((a) => a.jobId === jobA.id)!;
    expect(mine.stage.kind).toBe("rejected");
    expect(mine.matchScore).toBeUndefined();
    expect((await getNotifications(extra.candidateId))[0].kind).toBe("job-closed");

    // 10. Analytics agree with the board.
    const jobStats = await getJobPipelineAnalytics(jobA.id, raj.id);
    expect(jobStats.confirmed).toBe(2);
    expect(jobStats.stages.map((s) => s.name)).toEqual(["Applied", "Exam", "Selected", "Rejected", "Withdrawn", "Offer declined"]);
    const org = await getOrgAnalytics();
    expect(org.bucketCounts.reduce((n, b) => n + b.count, 0)).toBe(org.totalApplications);
  });
});
