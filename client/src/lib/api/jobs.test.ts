import { describe, expect, it } from "vitest";
import * as api from "./index";
import { withActor } from "../../test/withActor";
import { cancelJobCloseRequest, createJob, finalizeJobClose, getAllJobs, getApplications, getJob, getJobs, requestJobClose, updateApplicationStage, updateJob } from "../../test/hiring";
import { applyMany, createJobs, jobInput, notificationsOf, stageId, STAGES_A } from "../../test/fixtures";
import { FINAL_STAGE_ID, buildPipeline, newStageId, normalizeOrder, sorted } from "@shared/pipeline";

describe("creating jobs with their own pipeline", () => {
  it("stores each job's pipeline independently", async () => {
    const { a, b } = await createJobs();
    expect(sorted(a.pipeline).map((s) => s.name)).toEqual(["Applied", "Exam", "Selected"]);
    expect(sorted(b.pipeline).map((s) => s.name)).toEqual([
      "Applied",
      "Technical Interview",
      "Coding Round",
      "HR Interview",
      "Selected",
    ]);
  });

  it("changing Job A's stages doesn't change Job B", async () => {
    const { a, b } = await createJobs();
    const next = normalizeOrder([
      ...sorted(a.pipeline).slice(0, 2),
      { id: newStageId(), name: "Interview", order: 0 },
      sorted(a.pipeline)[2],
    ]);
    await updateJob(a.id, { pipeline: next });
    expect((await getJob(a.id)).pipeline.map((s) => s.name)).toEqual(["Applied", "Exam", "Interview", "Selected"]);
    expect((await getJob(b.id)).pipeline).toEqual(b.pipeline);
  });

  it("refuses an invalid pipeline", async () => {
    await expect(createJob(jobInput("Bad", ["Applied"]), "u-rec-1")).rejects.toThrow(/pipeline isn't valid/);
  });

  it("drafts stay off the job board until published", async () => {
    const draft = await createJob(jobInput("Draft role", STAGES_A, { status: "draft" }), "u-rec-1");
    expect((await getJobs()).some((j) => j.id === draft.id)).toBe(false);
    await updateJob(draft.id, { status: "published" });
    expect((await getJobs()).some((j) => j.id === draft.id)).toBe(true);
  });
});

describe("editing a pipeline that already has applications", () => {
  it("rename and reorder keep every application in its stage", async () => {
    const { b } = await createJobs();
    const [app] = await applyMany(b, 1);
    await updateApplicationStage(app.id, stageId(b, "Technical Interview"));

    const [applied, tech, coding, hr, final] = sorted(b.pipeline);
    const next = normalizeOrder([applied, coding, { ...tech, name: "Tech Round" }, hr, final]);
    await updateJob(b.id, { pipeline: next });

    const after = (await getApplications(b.id))[0];
    expect(after.id).toBe(app.id);
    expect(after.stageId).toBe(tech.id);
    expect(after.stage).toMatchObject({ name: "Tech Round", position: 2 });
  });

  it("removing an occupied stage needs a destination, then moves and notifies", async () => {
    const { b } = await createJobs();
    const [app] = await applyMany(b, 1);
    const tech = stageId(b, "Technical Interview");
    await updateApplicationStage(app.id, tech);

    const next = normalizeOrder(sorted(b.pipeline).filter((s) => s.id !== tech));
    await expect(updateJob(b.id, { pipeline: next })).rejects.toThrow(/still has 1 candidate/);
    // The failed save changed nothing.
    expect((await getJob(b.id)).pipeline).toHaveLength(5);

    // The final stage is not a valid destination.
    await expect(updateJob(b.id, { pipeline: next }, { [tech]: FINAL_STAGE_ID })).rejects.toThrow();

    const coding = stageId(b, "Coding Round");
    await updateJob(b.id, { pipeline: next }, { [tech]: coding });
    const after = (await getApplications(b.id))[0];
    expect(after.stage.name).toBe("Coding Round");
    expect(after.timeline.at(-1)!.label).toContain("was removed");
    expect((await notificationsOf(app.candidateId))[0].message).toContain("moved to Coding Round");
  });

  it("removing an empty stage just works", async () => {
    const { b } = await createJobs();
    const next = normalizeOrder(sorted(b.pipeline).filter((s) => s.name !== "HR Interview"));
    const saved = await updateJob(b.id, { pipeline: next });
    expect(saved.pipeline).toHaveLength(4);
  });
});

describe("closing is manual and two-step", () => {
  it("the owner's close request hides the job; the owner can withdraw it", async () => {
    const { a } = await createJobs();
    const closing = await requestJobClose(a.id, "u-rec-1");
    expect(closing.status).toBe("closing");
    expect((await getJobs()).some((j) => j.id === a.id)).toBe(false);
    expect((await notificationsOf("u-admin-1"))[0].kind).toBe("close-requested");

    const reopened = await cancelJobCloseRequest(a.id, "u-rec-1");
    expect(reopened.status).toBe("published");
    expect((await notificationsOf("u-admin-1"))[0].kind).toBe("close-cancelled");
  });

  it("only the owner can request the close", async () => {
    const { a } = await createJobs("u-rec-1");
    await expect(requestJobClose(a.id, "u-rec-2")).rejects.toThrow(/owner/);
  });

  it("the board stays workable while closing", async () => {
    const { a } = await createJobs();
    const [app] = await applyMany(a, 1);
    await requestJobClose(a.id, "u-rec-1");
    const moved = await updateApplicationStage(app.id, stageId(a, "Exam"));
    expect(moved.stage.name).toBe("Exam");
  });

  it("the admin's final close rejects open applicants and notifies owner + candidates", async () => {
    const { a } = await createJobs(); // vacancies 2
    const [x, y, z] = await applyMany(a, 3);
    await updateApplicationStage(x.id, stageId(a, "Exam"));
    await updateApplicationStage(x.id, FINAL_STAGE_ID);
    await requestJobClose(a.id, "u-rec-1");

    const closed = await finalizeJobClose(a.id, "u-admin-1", null);
    expect(closed.status).toBe("closed");
    const board = await getApplications(a.id);
    expect(board.find((r) => r.id === x.id)!.stage.kind).toBe("final");
    for (const id of [y.id, z.id]) {
      const r = board.find((q) => q.id === id)!;
      expect(r.stage.kind).toBe("rejected");
      expect(r.rejectionReason).toBe("This position has been closed.");
    }
    expect((await notificationsOf(y.candidateId))[0].kind).toBe("job-closed");
    expect((await notificationsOf("u-rec-1"))[0].kind).toBe("job-closed");
    // Closed boards are read-only.
    await expect(updateApplicationStage(x.id, FINAL_STAGE_ID)).rejects.toThrow();
  });

  it("over capacity the admin must choose, then exactly the vacancies are kept", async () => {
    // Seed job-4: 3 confirmed for 2 vacancies, awaiting close.
    await expect(finalizeJobClose("job-4", "u-admin-1", null)).rejects.toThrow(/choose who to keep/);
    await expect(
      finalizeJobClose("job-4", "u-admin-1", { mode: "select", keepIds: ["app-17"] })
    ).rejects.toThrow(/exactly 2/);

    await finalizeJobClose("job-4", "u-admin-1", { mode: "select", keepIds: ["app-17", "app-29"] });
    const board = await getApplications("job-4");
    const byId = (id: string) => board.find((r) => r.id === id)!;
    expect(byId("app-17").stage.kind).toBe("final");
    expect(byId("app-29").stage.kind).toBe("final");
    expect(byId("app-30").stage.kind).toBe("rejected");
    expect(byId("app-30").rejectionReason).toBe("The position has been filled.");
    expect(byId("app-15").rejectionReason).toBe("This position has been closed.");
  });

  it("over capacity the admin can keep everyone", async () => {
    await finalizeJobClose("job-4", "u-admin-1", { mode: "keep-all" });
    const finals = (await getApplications("job-4")).filter((r) => r.stage.kind === "final");
    expect(finals).toHaveLength(3);
  });

  it("the admin job list puts pending closes first with capacity", async () => {
    const rows = await getAllJobs("u-admin-1");
    expect(rows[0].status).toBe("closing");
    expect(rows[0].capacity).toMatchObject({ confirmed: 3, vacancies: 2, exceeded: true });
    expect(rows[0].ownerName).toBe("Sara Iyer");
  });
});

describe("vacancies", () => {
  it("raising vacancies above the confirmed count resets the notice for the next crossing", async () => {
    // job-5 seed: 3 of 3, already notified.
    const raised = await updateJob("job-5", { vacancies: 4 });
    expect(raised.capacityNotifiedAt).toBeNull();
    expect(raised.status).toBe("published");
  });

  it("lowering vacancies below confirmed keeps the job open and notifies", async () => {
    const lowered = await updateJob("job-2", { vacancies: 3 }); // 4 confirmed
    expect(lowered.status).toBe("published");
    expect(lowered.capacityNotifiedAt).toBeTruthy();
    const notes = await notificationsOf("u-rec-1");
    expect(notes[0]).toMatchObject({ kind: "capacity-reached", jobId: "job-2" });
    expect(notes[0].message).toContain("4 of 3");
  });

  it("buildPipeline is reusable for the fixtures", () => {
    expect(buildPipeline(STAGES_A)).toHaveLength(3);
  });
});

describe("who may change a job (on the server since B10)", () => {
  it("only the owner recruiter edits — a colleague, the admin and another company are refused", async () => {
    const { a } = await createJobs("u-rec-1");
    const edit = withActor(api.updateJob);
    await expect(edit("u-rec-2", a.id, { title: "Hijacked" })).rejects.toThrow(/Only the job's owner can edit it/);
    await expect(edit("u-admin-1", a.id, { title: "Hijacked" })).rejects.toThrow(/Only the job's owner can edit it/);
    await expect(edit("u-admin-2", a.id, { title: "Hijacked" })).rejects.toThrow(/couldn't find/);
    expect((await getJob(a.id)).title).toBe("Job A");
  });

  it("a job waiting for its close is locked until the request is withdrawn", async () => {
    const { a } = await createJobs();
    await requestJobClose(a.id, "u-rec-1");
    await expect(updateJob(a.id, { vacancies: 9 })).rejects.toThrow(/waiting for its close/);
    await cancelJobCloseRequest(a.id, "u-rec-1");
    expect((await updateJob(a.id, { vacancies: 9 })).vacancies).toBe(9);
  });

  it("a draft with only a title can't be published until the form is complete", async () => {
    const draft = await createJob(jobInput("Thin draft", STAGES_A, { status: "draft", description: "" }), "u-rec-1");
    await expect(updateJob(draft.id, { status: "published" })).rejects.toThrow(/at least 40 characters/);
    expect((await getJob(draft.id, { id: "u-rec-1" })).status).toBe("draft");
  });

  it("the board answers one page with its total", async () => {
    const page = await api.getJobs({ page: 1 });
    expect(page.items.length).toBe(page.total);
    expect(page.pageSize).toBe(api.JOBS_PAGE_SIZE);
    expect((await api.getJobs({ page: 5 })).items).toEqual([]);
    expect((await api.getJobs({ q: "enginer" })).suggestion).toBe("engineer");
  });
});
