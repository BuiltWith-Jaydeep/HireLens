import { describe, expect, it } from "vitest";
import * as api from "./index";
import { withActor } from "../../test/withActor";
import { applyToJob, declineOffer, finalizeJobClose, getApplication, getApplications, getJob, getMyApplications, requestJobClose, updateApplicationStage, withdrawApplication } from "../../test/hiring";
import { applyMany, createJobs, notificationsOf, stageId } from "../../test/fixtures";
import { FINAL_STAGE_ID } from "@shared/pipeline";
import { DECLINED_STAGE_ID, REJECTED_STAGE_ID, WITHDRAWN_STAGE_ID } from "@shared/types";
import { db } from "./store";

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
    const notes = await notificationsOf(app.candidateId);
    expect(notes[0].message).toContain("not taken forward");
  });

  it("notifies all admins when a candidate reaches the final stage", async () => {
    const { a } = await createJobs();
    const [app] = await applyMany(a, 1);
    await advanceToFinal(app.id, ["Applied", "Exam", "Selected"], a);
    const adminNotes = await notificationsOf("u-admin-1");
    expect(adminNotes.some((n) => n.kind === "candidate-hired" && n.jobId === a.id)).toBe(true);
  });
});

describe("capacity: never auto-closes, notifies owner + admins once", () => {
  it("5 required: 4 → no notice, 5 → notice + still open, 6 → still open, no duplicate", async () => {
    const { b } = await createJobs(); // vacancies 5, owner u-rec-1
    const apps = await applyMany(b, 7);
    const stages = ["Applied", "Technical Interview", "Coding Round", "HR Interview", "Selected"];
    const capacityNotes = async (userId: string) =>
      (await notificationsOf(userId)).filter((n) => n.kind === "capacity-reached" && n.jobId === b.id);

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
    // …and the AI's summary, strengths and gaps (B13) stay with the recruiter.
    expect(recruiterView.aiSummary).toBeTruthy();
    expect([app.aiSummary, app.aiStrengths, app.aiGaps]).toEqual([undefined, undefined, undefined]);
    const mine = (await getMyApplications(app.candidateId)).find((x) => x.id === app.id)!;
    expect(mine.matchScore).toBeUndefined();
    expect(mine.aiSummary).toBeUndefined();
    expect(mine.latestScore).toBeUndefined();
    expect((await getApplication(app.id, app.candidateId)).matchScore).toBeUndefined();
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
    const w = await withdrawApplication(app.id, app.candidateId);
    expect(w.stage.kind).toBe("withdrawn");
    expect((await getApplications(a.id)).find((x) => x.id === app.id)).toBeDefined();
    const recNotes = await notificationsOf("u-rec-1");
    expect(recNotes[0].kind).toBe("application-withdrawn");
  });

  it("can't withdraw from the final stage", async () => {
    const { a } = await createJobs();
    const [app] = await applyMany(a, 1);
    await advanceToFinal(app.id, ["Applied", "Exam", "Selected"], a);
    expect((await getApplications(a.id))[0].stageId).toBe(FINAL_STAGE_ID);
    await expect(withdrawApplication(app.id, app.candidateId)).rejects.toThrow(/can no longer be withdrawn/);
  });
});

describe("ownership", () => {
  it("a candidate can't read or withdraw someone else's application", async () => {
    const { a } = await createJobs();
    const [app] = await applyMany(a, 1); // u-cand-1
    await expect(getApplication(app.id, "u-cand-2")).rejects.toThrow(/couldn't find/);
    await expect(withdrawApplication(app.id, "u-cand-2")).rejects.toThrow(/couldn't find/);
    expect((await getApplication(app.id, "u-cand-1")).id).toBe(app.id);
  });
});

describe("offer declined", () => {
  it("the candidate declines from the final stage — seat freed, recruiter + admins told", async () => {
    const { a } = await createJobs();
    const [app] = await applyMany(a, 1);
    await advanceToFinal(app.id, ["Applied", "Exam", "Selected"], a);

    const d = await declineOffer(app.id, app.candidateId, "  Took another offer  ");
    expect(d.stage.kind).toBe("declined");
    expect(d.declineReason).toBe("Took another offer");
    expect(d.timeline.at(-1)?.label).toBe("You declined the offer");
    expect((await notificationsOf("u-rec-1"))[0].kind).toBe("offer-declined");
    expect((await notificationsOf("u-admin-1"))[0].kind).toBe("offer-declined");
    // The seat is free again: nobody is confirmed.
    expect((await getApplications(a.id)).filter((x) => x.stageId === FINAL_STAGE_ID)).toHaveLength(0);
  });

  it("only from the final stage, only by the owner", async () => {
    const { a } = await createJobs();
    const [app] = await applyMany(a, 1);
    await expect(declineOffer(app.id, app.candidateId)).rejects.toThrow(/can no longer be declined/);
    await advanceToFinal(app.id, ["Applied", "Exam", "Selected"], a);
    await expect(declineOffer(app.id, "u-cand-2")).rejects.toThrow(/couldn't find/);
  });

  it("the recruiter can mark it, and the candidate is notified", async () => {
    const { a } = await createJobs();
    const [app] = await applyMany(a, 1);
    await advanceToFinal(app.id, ["Applied", "Exam", "Selected"], a);
    const d = await updateApplicationStage(app.id, DECLINED_STAGE_ID, { reason: "Relocation" });
    expect(d.stage.kind).toBe("declined");
    expect(d.declineReason).toBe("Relocation");
    expect((await notificationsOf(app.candidateId))[0].message).toMatch(/offer declined/);
    // Declined is final.
    await expect(updateApplicationStage(app.id, FINAL_STAGE_ID)).rejects.toThrow(/final/);
  });

  it("can't be declined once the job is closed", async () => {
    const { a } = await createJobs();
    const [app] = await applyMany(a, 1);
    await advanceToFinal(app.id, ["Applied", "Exam", "Selected"], a);
    await finalizeJobClose(a.id, "u-admin-1", null);
    await expect(declineOffer(app.id, app.candidateId)).rejects.toThrow(/can no longer be declined/);
    await expect(updateApplicationStage(app.id, DECLINED_STAGE_ID)).rejects.toThrow(/closed/);
  });

  it("dropping below the vacancies resets the capacity notice so a later crossing fires again", async () => {
    const { a } = await createJobs(); // vacancies 2
    const [x, y, z] = await applyMany(a, 3);
    await advanceToFinal(x.id, ["Applied", "Exam", "Selected"], a);
    await advanceToFinal(y.id, ["Applied", "Exam", "Selected"], a);
    expect(db.jobs.find((j) => j.id === a.id)!.capacityNotifiedAt).toBeTruthy();
    await declineOffer(y.id, y.candidateId);
    expect(db.jobs.find((j) => j.id === a.id)!.capacityNotifiedAt).toBeNull();
    await advanceToFinal(z.id, ["Applied", "Exam", "Selected"], a);
    expect(db.jobs.find((j) => j.id === a.id)!.capacityNotifiedAt).toBeTruthy();
  });
});

describe("moves and evaluations on the server (B11)", () => {
  it("a card that was moved meanwhile is refused instead of moving twice", async () => {
    const { b } = await createJobs();
    const [app] = await applyMany(b, 1);
    const tech = stageId(b, "Technical Interview");
    await updateApplicationStage(app.id, tech, { fromStageId: "applied" });
    await expect(updateApplicationStage(app.id, tech, { fromStageId: "applied" })).rejects.toThrow(/moved by someone else/);
    expect((await getApplications(b.id))[0].stageId).toBe(tech);
  });

  it("only the job's owner moves a card or writes an evaluation; the admin reads", async () => {
    const { a } = await createJobs("u-rec-1");
    const [app] = await applyMany(a, 1);
    const move = withActor(api.updateApplicationStage);
    await expect(move("u-rec-2", app.id, stageId(a, "Exam"))).rejects.toThrow(/Only the job's owner can move candidates/);
    await expect(move("u-admin-1", app.id, stageId(a, "Exam"))).rejects.toThrow(/Only the job's owner can move candidates/);
    const evaluate = withActor(api.addEvaluation);
    const saved = await evaluate("u-rec-1", { applicationId: app.id, score: 8, note: "Good." });
    // The writer and the stage are the server's own.
    expect([saved.recruiterName, saved.stageName]).toEqual(["Amit Verma", "Applied"]);
    await expect(evaluate("u-rec-2", { applicationId: app.id, score: 8, note: "Mine now." })).rejects.toThrow(/owner/);
    expect(await withActor(api.getEvaluations)("u-admin-1", app.id)).toHaveLength(1);
    await expect(withActor(api.getEvaluations)("u-admin-2", app.id)).rejects.toThrow(/couldn't find/);
  });

  it("a closed job takes no new evaluation", async () => {
    const { a } = await createJobs();
    const [app] = await applyMany(a, 1);
    await finalizeJobClose(a.id, "u-admin-1", null);
    await expect(withActor(api.addEvaluation)("u-rec-1", { applicationId: app.id, score: 7, note: "Late." })).rejects.toThrow(/closed/);
  });

  it("a candidate applies with the resume on their profile, and never twice", async () => {
    const { a } = await createJobs();
    const apply = withActor(api.applyToJob);
    const sent = await apply("u-cand-1", { jobId: a.id });
    expect(sent.resume?.fileName).toBe("priya-resume.pdf");
    expect(sent.matchScore).toBeUndefined();
    await expect(apply("u-cand-1", { jobId: a.id })).rejects.toThrow(/already applied/);
  });
});
