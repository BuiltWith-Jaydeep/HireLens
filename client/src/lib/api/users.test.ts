import { fakeAccountStatus } from "../../test/fake-server/auth";
import { setFakeSession } from "../../test/fake-server/session";
import { db } from "./store";
import { describe, expect, it } from "vitest";
import * as api from "./index";
import { getProfile, rescoreResume, updateResume, uploadResume, acceptUpload } from "./index";
import { notificationsOf } from "../../test/fixtures";
import { withActor } from "../../test/withActor";
import { getAllJobs } from "../../test/hiring";

// Team management is on the server since B9: the adapters take no actor. The
// first argument here becomes the fake server's session (test/withActor.ts).
const createRecruiter = withActor(api.createRecruiter);
const deleteRecruiter = withActor(api.deleteRecruiter);
const resetRecruiterPassword = withActor(api.resetRecruiterPassword);
const setUserStatus = withActor(api.setUserStatus);
const updateRecruiter = withActor(api.updateRecruiter);
const getRecruiter = withActor(api.getRecruiter);
const getRecruiters = withActor(api.getRecruiters);
const getUsers = withActor(api.getUsers);

const input = { name: "Raj Patel", email: "raj@hirelens.com", designation: "Recruiter", phone: "9876543210" };
const NEHA = "u-admin-1"; // HireLens Labs (co-1)
const RITU = "u-admin-2"; // Threadline Apparel (co-2)

describe("company admin → recruiter management (UML 3.2.6, company-scoped)", () => {
  it("creates an invited recruiter of the admin's own company with a one-time temporary password", async () => {
    const { user, temporaryPassword } = await createRecruiter(NEHA, input);
    expect(user).toMatchObject({ role: "recruiter", status: "invited", companyId: "co-1", company: "HireLens Labs" });
    expect(temporaryPassword.length).toBeGreaterThanOrEqual(10);
    expect((await getRecruiters(NEHA)).some((r) => r.id === user.id)).toBe(true);
    expect((await getRecruiters(RITU)).some((r) => r.id === user.id)).toBe(false);
  });

  it("refuses a duplicate email on create and edit, whatever the other account's role", async () => {
    await expect(createRecruiter(NEHA, { ...input, email: "AMIT@hirelens.com" })).rejects.toThrow(/already registered/);
    await expect(createRecruiter(NEHA, { ...input, email: "priya@example.com" })).rejects.toThrow(/candidate account/);
    await expect(updateRecruiter(NEHA, "u-rec-2", { ...input, email: "amit@hirelens.com" })).rejects.toThrow(/already registered/);
  });

  it("edits details", async () => {
    const u = await updateRecruiter(NEHA, "u-rec-2", { ...input, email: "sara.iyer@hirelens.com", name: "Sara I." });
    expect(u).toMatchObject({ name: "Sara I.", email: "sara.iyer@hirelens.com" });
  });

  it("resets the password to a new temporary one", async () => {
    const a = await resetRecruiterPassword(NEHA, "u-rec-1");
    const b = await resetRecruiterPassword(NEHA, "u-rec-1");
    expect(a.temporaryPassword).not.toBe(b.temporaryPassword);
  });

  it("disabling requires reassigning EVERY non-closed job (drafts too) to an ACTIVE recruiter of the company", async () => {
    // Amit owns published jobs and one draft.
    await expect(setUserStatus(NEHA, "u-rec-1", "disabled")).rejects.toThrow(/Reassign them/);
    expect(await fakeAccountStatus("u-rec-1")).toBe("active");
    await expect(setUserStatus(NEHA, "u-rec-1", "disabled", "u-rec-4")).rejects.toThrow(/active recruiter of your company/); // Farhan: disabled
    await expect(setUserStatus(NEHA, "u-rec-1", "disabled", "u-rec-3")).rejects.toThrow(/active recruiter of your company/); // Rajesh: invited
    await expect(setUserStatus(NEHA, "u-rec-1", "disabled", "u-rec-5")).rejects.toThrow(/active recruiter of your company/); // Sanjay: other company

    await setUserStatus(NEHA, "u-rec-1", "disabled", "u-rec-2");
    expect(await fakeAccountStatus("u-rec-1")).toBe("disabled");
    expect(await getAllJobs(NEHA, { ownerId: "u-rec-1", status: "published" })).toHaveLength(0);
    expect(await getAllJobs(NEHA, { ownerId: "u-rec-1", status: "draft" })).toHaveLength(0);
    expect((await getAllJobs(NEHA, { ownerId: "u-rec-2", status: "draft" })).length).toBe(1);
    expect((await notificationsOf("u-rec-2"))[0].kind).toBe("job-reassigned");

    await setUserStatus(NEHA, "u-rec-1", "active");
    expect(await fakeAccountStatus("u-rec-1")).toBe("active");
  });

  it("disables a recruiter with no open jobs directly", async () => {
    await setUserStatus(NEHA, "u-rec-3", "disabled");
    expect(await fakeAccountStatus("u-rec-3")).toBe("disabled");
  });

  it("can't disable an admin or a candidate", async () => {
    await expect(setUserStatus(NEHA, "u-admin-1", "disabled")).rejects.toThrow(/Admin/);
    await expect(setUserStatus(NEHA, "u-cand-1", "disabled")).rejects.toThrow(/belong to the candidate/);
  });

  it("delete is blocked by open jobs until they're reassigned to an active recruiter", async () => {
    // Sara owns published job-3 and closing job-4.
    await expect(deleteRecruiter(NEHA, "u-rec-2")).rejects.toThrow(/2 jobs/);
    await expect(deleteRecruiter(NEHA, "u-rec-2", "u-rec-4")).rejects.toThrow(/active recruiter/); // Farhan is disabled

    await deleteRecruiter(NEHA, "u-rec-2", "u-rec-1");
    expect((await getUsers(NEHA)).some((u) => u.id === "u-rec-2")).toBe(false);
    expect(await fakeAccountStatus("u-rec-2")).toBe("deleted");
    const moved = await getAllJobs(NEHA, { ownerId: "u-rec-1" });
    expect(moved.map((j) => j.id)).toEqual(expect.arrayContaining(["job-3", "job-4"]));
    // History stays with the deleted recruiter.
    expect((await getAllJobs(NEHA, { ownerId: "u-rec-2" })).map((j) => j.id)).toEqual(["job-7"]);
    expect((await notificationsOf("u-rec-1"))[0].kind).toBe("job-reassigned");
  });

  it("delete moves drafts too; an invited recruiter can't receive them", async () => {
    await expect(deleteRecruiter(NEHA, "u-rec-1", "u-rec-3")).rejects.toThrow(/active recruiter/);
    await deleteRecruiter(NEHA, "u-rec-1", "u-rec-2");
    const moved = await getAllJobs(NEHA, { ownerId: "u-rec-2" });
    expect(moved.some((j) => j.status === "draft")).toBe(true);
    expect(moved.some((j) => j.status === "published")).toBe(true);
  });

  it("deletes a recruiter with no open jobs directly", async () => {
    await deleteRecruiter(NEHA, "u-rec-3");
    await expect(getRecruiter(NEHA, "u-rec-3")).rejects.toThrow(/couldn't find/);
  });

  it("summarises each recruiter's job load and capacity alerts", async () => {
    const amit = await getRecruiter(NEHA, "u-rec-1");
    // job-1, job-2, job-5 and the exam demo job-8.
    expect(amit.jobCounts).toMatchObject({ published: 4, draft: 1 });
    expect(amit.atCapacity).toBe(1); // job-5 at 3/3
  });
});

describe("B9 rules the fake server shares with the real one", () => {
  it("a rejected or never-verified signup holding the email is closed; a request waiting here is approved instead", async () => {
    // Nikhil (u-rec-7) is waiting to join HireLens Labs.
    await expect(createRecruiter(NEHA, { ...input, email: "nikhil@hirelens.com" })).rejects.toThrow(/request to join your company/);
    db.users.find((u) => u.id === "u-rec-7")!.status = "rejected";
    const { user } = await createRecruiter(NEHA, { ...input, email: "nikhil@hirelens.com" });
    expect(user.status).toBe("invited");
    expect(await fakeAccountStatus("u-rec-7")).toBe("deleted");
  });

  it("a password reset while disabled leads to setup when the account is enabled again", async () => {
    await resetRecruiterPassword(NEHA, "u-rec-4"); // Farhan is disabled
    expect(await fakeAccountStatus("u-rec-4")).toBe("disabled");
    expect((await setUserStatus(NEHA, "u-rec-4", "active")).status).toBe("invited");
  });

  it("someone still in Access requests is not reachable through the recruiter routes", async () => {
    await expect(getRecruiter(NEHA, "u-rec-7")).rejects.toThrow(/couldn't find/);
    await expect(resetRecruiterPassword(NEHA, "u-rec-7")).rejects.toThrow(/couldn't find/);
    await expect(deleteRecruiter(NEHA, "u-rec-7")).rejects.toThrow(/couldn't find/);
    await expect(setUserStatus(NEHA, "u-rec-7", "disabled")).rejects.toThrow(/access request is still open/);
  });

  it("another company's admin and a candidate who never applied here are just 'not found'", async () => {
    await expect(setUserStatus(NEHA, "u-admin-2", "disabled")).rejects.toThrow(/couldn't find/);
    await expect(setUserStatus(RITU, "u-cand-1", "disabled")).rejects.toThrow(/couldn't find/);
  });

  it("User management shows a candidate's name, email and status only", async () => {
    const priya = (await getUsers(NEHA)).find((u) => u.id === "u-cand-1")!;
    expect(Object.keys(priya).sort()).toEqual(["createdAt", "email", "id", "name", "role", "status"]);
  });
});

describe("an admin sees and touches only their own company", () => {
  it("another company's recruiter is invisible and untouchable", async () => {
    await expect(getRecruiter(RITU, "u-rec-1")).rejects.toThrow(/couldn't find/);
    await expect(setUserStatus(RITU, "u-rec-1", "disabled", "u-rec-5")).rejects.toThrow(/couldn't find/);
    await expect(deleteRecruiter(RITU, "u-rec-1", "u-rec-5")).rejects.toThrow(/couldn't find/);
    await expect(resetRecruiterPassword(RITU, "u-rec-1")).rejects.toThrow(/couldn't find/);
  });

  it("User management lists the company's team plus only the candidates who applied to its jobs", async () => {
    const ids = (await getUsers(RITU)).map((u) => u.id).sort();
    // Ritu + Sanjay, and applicants to job-9/job-10 (u-cand-9, 13, 4).
    expect(ids).toEqual(["u-admin-2", "u-cand-13", "u-cand-4", "u-cand-9", "u-rec-5"].sort());
  });

  it("admin jobs are the company's jobs only", async () => {
    expect((await getAllJobs(RITU)).map((j) => j.id).sort()).toEqual(["job-10", "job-9"]);
    expect((await getAllJobs(NEHA)).every((j) => j.companyId === "co-1")).toBe(true);
  });

  it("a recruiter or candidate can't call admin endpoints", async () => {
    await expect(getUsers("u-rec-1")).rejects.toThrow(/access/);
    await expect(getRecruiters("u-cand-1")).rejects.toThrow(/access/);
  });
});

describe("general resume score (B6: through the upload flow and the fake server)", () => {
  const pdf = (name: string, size: number) => new File([new Uint8Array(size)], name, { type: "application/pdf" });
  async function uploaded(name: string, size: number) {
    const outcome = await uploadResume(pdf(name, size), () => {});
    const file = outcome.status === "ok" ? outcome.file : await acceptUpload(outcome.key);
    return file;
  }

  it("scores and stores on upload, and re-scores on replace", async () => {
    setFakeSession(db.users.find((u) => u.id === "u-cand-2")!);
    const first = await updateResume("u-cand-2", await uploaded("rohan-v1.pdf", 250000));
    expect(first.generalScore).toBeTypeOf("number");
    expect(first.generalFeedback!.length).toBeGreaterThanOrEqual(2);
    const stored = await getProfile();
    expect(stored.resume?.generalScore).toBe(first.generalScore);

    const second = await updateResume("u-cand-2", await uploaded("rohan-v2-final.pdf", 310000));
    expect((await getProfile()).resume?.fileName).toBe("rohan-v2-final.pdf");
    expect(second.scoredAt).toBeTruthy();
  });

  it("a scanned PDF is kept only after 'upload anyway' — stored unscored with its warning; re-scoring says why", async () => {
    setFakeSession(db.users.find((u) => u.id === "u-cand-3")!);
    const outcome = await uploadResume(pdf("scan.pdf", 1200), () => {});
    expect(outcome).toMatchObject({ status: "warning", warning: "scanned" });
    const saved = await updateResume("u-cand-3", await uploaded("scan.pdf", 1200));
    expect(saved).toMatchObject({ fileName: "scan.pdf", generalScore: null, warning: "scanned" });
    const p = await getProfile();
    expect(p.resume?.warning).toBe("scanned");
    await expect(rescoreResume()).rejects.toThrow(/couldn't read/);
  });
});
