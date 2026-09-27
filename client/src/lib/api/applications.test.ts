import { describe, expect, it } from "vitest";
import {
  getApplications,
  getMyApplications,
  getNotifications,
  getJob,
  requestJobClose,
  updateApplicationStage,
  withdrawApplication,
  applyToJob,
  getApplication,
} from "./index";
import { applyMany, createJobs, stageId } from "../../test/fixtures";
import { FINAL_STAGE_ID } from "../pipeline";
import { REJECTED_STAGE_ID, WITHDRAWN_STAGE_ID } from "../../types";

/** Walk an application forward to the job's final stage one step at a time. */
async function advanceToFinal(appId: string, stageNames: string[], job: { pipeline: { id: string; name: string }[] }) {
  for (const name of stageNames.slice(1)) {
    const id = job.pipeline.find((s) => s.name === name)!.id;
    await updateApplicationStage(appId, id);
  }
}

describe("per-job pipelines on the board", () => {
  it("each job's applications only use that job's stages", async () => {
    const { a, b } = await createJobs();
    await applyMany(a, 2);
    await applyMany(b, 3);

    const boardA = await getApplications(a.id);
    const boardB = await getApplications(b.id);
    expect(boardA).toHaveLength(2);
    expect(boardB).toHaveLength(3);
    // Job A applicants never appear on Job B, and vice versa.
    expect(boardA.every((x) => x.jobId === a.id)).toBe(true);
    expect(boardB.every((x) => x.jobId === b.id)).toBe(true);
    expect(boardA[0].stage).toMatchObject({ name: "Applied", kind: "applied", total: 3 });
    expect(boardB[0].stage).toMatchObject({ name: "Applied", kind: "applied", total: 5 });
  });

  it("drag/move changes only the moved application's stage", async () => {
    const { b } = await createJobs();
    const [first, second] = await applyMany(b, 2);
    const moved = await updateApplicationStage(first.id, stageId(b, "Technical Interview"));
    expect(moved.stage.name).toBe("Technical Interview");

    const board = await getApplications(b.id);
    expect(board.find((x) => x.id === first.id)!.stage.name).toBe("Technical Interview");
    expect(board.find((x) => x.id === second.id)!.stage.name).toBe("Applied");
    // Re-reading (a re-render/refetch) never resets the stage.
    expect((await getApplications(b.id)).find((x) => x.id === first.id)!.stageId).toBe(
      stageId(b, "Technical Interview")
    );
  });

  it("refuses invalid moves like the backend will", async () => {
    const { a, b } = await createJobs();
    const [app] = await applyMany(b, 1);
    await expect(updateApplicationStage(app.id, stageId(b, "Coding Round"))).rejects.toThrow(/one stage at a time/);
    await expect(updateApplicationStage(app.id, stageId(a, "Exam"))).rejects.toThrow(/isn't part of this job/);
    await expect(updateApplicationStage(app.id, WITHDRAWN_STAGE_ID)).rejects.toThrow(/Only the candidate/);
  });

  it("rejecting is final and tells the candidate", async () => {
    const { a } = await createJobs();
    const [app] = await applyMany(a, 1);
    const rejected = await updateApplicationStage(app.id, REJECTED_STAGE_ID);
    expect(rejected.stage.kind).toBe("rejected");
    expect(rejected.rejectionReason).toBeTruthy();
    await expect(updateApplicationStage(app.id, stageId(a, "Exam"))).rejects.toThrow(/final/);
    const notes = await getNotifications(app.candidateId);
    expect(notes[0].message).toContain("not taken forward");
  });

  it("notifies all admins when a candidate reaches the final stage", async () => {
    const { a } = await createJobs();
    const [app] = await applyMany(a, 1);
    await advanceToFinal(app.id, ["Applied", "Exam", "Selected"], a);
    const adminNotes = await getNotifications("u-admin-1");
    expect(adminNotes.some((n) => n.kind === "candidate-hired" && n.jobId === a.id)).toBe(true);
  });
});

describe("capacity: never auto-closes, notifies owner + admins once", () => {
  it("5 required: 4 → no notice, 5 → notice + still open, 6 → still open, no duplicate", async () => {
    const { b } = await createJobs(); // vacancies 5, owner u-rec-1
    const apps = await applyMany(b, 7);
    const stages = ["Applied", "Technical Interview", "Coding Round", "HR Interview", "Selected"];
    const capacityNotes = async (userId: string) =>
      (await getNotifications(userId)).filter((n) => n.kind === "capacity-reached" && n.jobId === b.id);

    for (const app of apps.slice(0, 4)) await advanceToFinal(app.id, stages, b);
    expect(await capacityNotes("u-rec-1")).toHaveLength(0);
    expect((await getJob(b.id)).status).toBe("published");

    await advanceToFinal(apps[4].id, stages, b);
    const ownerNotes = await capacityNotes("u-rec-1");
    expect(ownerNotes).toHaveLength(1);
    expect(ownerNotes[0].message).toContain("5 of 5 confirmed");
    expect(ownerNotes[0].href).toBe(`/recruiter/jobs/${b.id}/board`);
    expect(await capacityNotes("u-admin-1")).toHaveLength(1);
    expect((await getJob(b.id)).status).toBe("published");

    await advanceToFinal(apps[5].id, stages, b);
    expect((await getJob(b.id)).status).toBe("published");
    // Still above capacity → no new identical notice.
    expect(await capacityNotes("u-rec-1")).toHaveLength(1);
    // Nobody else (e.g. another recruiter) gets it.
    expect(await capacityNotes("u-rec-2")).toHaveLength(0);
  });
});

describe("apply", () => {
  it("stores a one-time AI match score, hidden from the candidate", async () => {
    const { a } = await createJobs();
    const [app] = await applyMany(a, 1);
    const recruiterView = (await getApplications(a.id))[0];
    expect(recruiterView.matchScore).toBeTypeOf("number");
    expect(recruiterView.matchFeedback?.length).toBeGreaterThan(0);
    // Candidate-facing reads strip every score.
    expect(app.matchScore).toBeUndefined();
    const mine = (await getMyApplications(app.candidateId)).find((x) => x.id === app.id)!;
    expect(mine.matchScore).toBeUndefined();
    expect(mine.latestScore).toBeUndefined();
    expect((await getApplication(app.id)).matchScore).toBeUndefined();
  });

  it("refuses duplicates and non-published (closing) jobs", async () => {
    const { a } = await createJobs();
    await applyMany(a, 1);
    await expect(applyMany(a, 1)).rejects.toThrow(/already applied/);
    await requestJobClose(a.id, "u-rec-1");
    await expect(
      applyToJob({
        jobId: a.id,
        candidateId: "u-cand-9",
        candidateName: "Ishaan Gupta",
        candidateEmail: "ishaan@example.com",
        resumeFileName: "ishaan.pdf",
        resumeSizeBytes: 200000,
      })
    ).rejects.toThrow(/no longer accepting/);
  });
});

describe("withdraw", () => {
  it("keeps the record as Withdrawn and notifies the job's recruiter", async () => {
    const { a } = await createJobs();
    const [app] = await applyMany(a, 1);
    const w = await withdrawApplication(app.id);
    expect(w.stage.kind).toBe("withdrawn");
    expect((await getApplications(a.id)).find((x) => x.id === app.id)).toBeDefined();
    const recNotes = await getNotifications("u-rec-1");
    expect(recNotes[0].kind).toBe("application-withdrawn");
  });

  it("can't withdraw from the final stage", async () => {
    const { a } = await createJobs();
    const [app] = await applyMany(a, 1);
    await advanceToFinal(app.id, ["Applied", "Exam", "Selected"], a);
    expect((await getApplications(a.id))[0].stageId).toBe(FINAL_STAGE_ID);
    await expect(withdrawApplication(app.id)).rejects.toThrow(/can no longer be withdrawn/);
  });
});
