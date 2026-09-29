import { describe, expect, it } from "vitest";
import {
  createRecruiter,
  deleteRecruiter,
  getAccountStatus,
  getAllJobs,
  getNotifications,
  getProfile,
  getRecruiter,
  getRecruiters,
  getUsers,
  rescoreResume,
  resetRecruiterPassword,
  setUserStatus,
  updateRecruiter,
  updateResume,
} from "./index";

const input = { name: "Raj Patel", email: "raj@hirelens.com", company: "HireLens", designation: "Recruiter", phone: "9876543210" };

describe("admin → recruiter management (UML 3.2.6)", () => {
  it("creates an invited recruiter with a one-time temporary password", async () => {
    const { user, temporaryPassword } = await createRecruiter(input);
    expect(user).toMatchObject({ role: "recruiter", status: "invited", company: "HireLens" });
    expect(temporaryPassword.length).toBeGreaterThanOrEqual(10);
    expect((await getRecruiters()).some((r) => r.id === user.id)).toBe(true);
  });

  it("refuses a duplicate email on create and edit", async () => {
    await expect(createRecruiter({ ...input, email: "AMIT@hirelens.com" })).rejects.toThrow(/already registered/);
    await expect(updateRecruiter("u-rec-2", { ...input, email: "amit@hirelens.com" })).rejects.toThrow(
      /already registered/
    );
  });

  it("edits details", async () => {
    const u = await updateRecruiter("u-rec-2", { ...input, email: "sara.iyer@hirelens.com", name: "Sara I." });
    expect(u).toMatchObject({ name: "Sara I.", email: "sara.iyer@hirelens.com" });
  });

  it("resets the password to a new temporary one", async () => {
    const a = await resetRecruiterPassword("u-rec-1");
    const b = await resetRecruiterPassword("u-rec-1");
    expect(a.temporaryPassword).not.toBe(b.temporaryPassword);
  });

  it("disabling a recruiter with active jobs requires reassigning them; drafts stay", async () => {
    // Amit owns published jobs and one draft.
    await expect(setUserStatus("u-rec-1", "disabled")).rejects.toThrow(/Reassign them/);
    expect(await getAccountStatus("u-rec-1")).toBe("active");
    await expect(setUserStatus("u-rec-1", "disabled", "u-rec-4")).rejects.toThrow(/active or invited/);

    await setUserStatus("u-rec-1", "disabled", "u-rec-2");
    expect(await getAccountStatus("u-rec-1")).toBe("disabled");
    expect(await getAllJobs({ ownerId: "u-rec-1", status: "published" })).toHaveLength(0);
    expect((await getAllJobs({ ownerId: "u-rec-1", status: "draft" })).length).toBe(1);
    expect((await getNotifications("u-rec-2"))[0].kind).toBe("job-reassigned");

    await setUserStatus("u-rec-1", "active");
    expect(await getAccountStatus("u-rec-1")).toBe("active");
  });

  it("disables a recruiter with no active jobs directly", async () => {
    await setUserStatus("u-rec-3", "disabled");
    expect(await getAccountStatus("u-rec-3")).toBe("disabled");
  });

  it("can't disable an admin", async () => {
    await expect(setUserStatus("u-admin-1", "disabled")).rejects.toThrow(/Admin/);
  });

  it("delete is blocked by active jobs until they're reassigned to an active or invited recruiter", async () => {
    // Sara owns published job-3 and closing job-4.
    await expect(deleteRecruiter("u-rec-2")).rejects.toThrow(/2 jobs/);
    await expect(deleteRecruiter("u-rec-2", "u-rec-4")).rejects.toThrow(/active or invited/); // Farhan is disabled

    await deleteRecruiter("u-rec-2", "u-rec-1");
    expect((await getUsers()).some((u) => u.id === "u-rec-2")).toBe(false);
    expect(await getAccountStatus("u-rec-2")).toBe("deleted");
    const moved = await getAllJobs({ ownerId: "u-rec-1" });
    expect(moved.map((j) => j.id)).toEqual(expect.arrayContaining(["job-3", "job-4"]));
    // History stays with the deleted recruiter.
    expect((await getAllJobs({ ownerId: "u-rec-2" })).map((j) => j.id)).toEqual(["job-7"]);
    expect((await getNotifications("u-rec-1"))[0].kind).toBe("job-reassigned");
  });

  it("delete also moves drafts, and an invited recruiter can receive them", async () => {
    // Amit owns a draft as well as published jobs.
    await deleteRecruiter("u-rec-1", "u-rec-3");
    const moved = await getAllJobs({ ownerId: "u-rec-3" });
    expect(moved.some((j) => j.status === "draft")).toBe(true);
    expect(moved.some((j) => j.status === "published")).toBe(true);
  });

  it("deletes a recruiter with no active jobs directly", async () => {
    await deleteRecruiter("u-rec-3");
    await expect(getRecruiter("u-rec-3")).rejects.toThrow(/couldn't find/);
  });

  it("summarises each recruiter's job load and capacity alerts", async () => {
    const amit = await getRecruiter("u-rec-1");
    // job-1, job-2, job-5 and the exam demo job-8.
    expect(amit.jobCounts).toMatchObject({ published: 4, draft: 1 });
    expect(amit.atCapacity).toBe(1); // job-5 at 3/3
  });
});

describe("general resume score", () => {
  it("scores and stores on upload, and re-scores on replace", async () => {
    const first = await updateResume("u-cand-2", { fileName: "rohan-v1.pdf", sizeBytes: 250000 });
    expect(first.generalScore).toBeTypeOf("number");
    expect(first.generalFeedback!.length).toBeGreaterThanOrEqual(2);
    const stored = await getProfile("u-cand-2");
    expect(stored.resume?.generalScore).toBe(first.generalScore);

    const second = await updateResume("u-cand-2", { fileName: "rohan-v2-final.pdf", sizeBytes: 310000 });
    expect((await getProfile("u-cand-2")).resume?.fileName).toBe("rohan-v2-final.pdf");
    expect(second.scoredAt).toBeTruthy();
  });

  it("an unreadable PDF is saved unscored with a clear error, and can be retried", async () => {
    await expect(updateResume("u-cand-3", { fileName: "scan.pdf", sizeBytes: 1200 })).rejects.toThrow(
      /couldn't read any text/
    );
    const p = await getProfile("u-cand-3");
    expect(p.resume?.fileName).toBe("scan.pdf");
    expect(p.resume?.generalScore).toBeNull();
    await expect(rescoreResume("u-cand-3")).rejects.toThrow(/couldn't read/);
  });
});
