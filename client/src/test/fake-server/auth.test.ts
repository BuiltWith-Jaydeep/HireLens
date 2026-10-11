import { fakeAccountStatus } from "./auth";
import { setFakeSession } from "./session";
import { describe, expect, it } from "vitest";
import { latestCode, refusal } from "../fixtures";
import { uploadResume } from "../../lib/api/upload";
import * as api from "../../lib/api";
import { completeAccountSetup, getProfile, registerCandidate, signInWithPassword, verifyEmail } from "../../lib/api";
import { withActor } from "../withActor";
import { getJob } from "../hiring";

// Team management takes no actor since B9: the first argument becomes the fake session.
const createRecruiter = withActor(api.createRecruiter);
const deleteRecruiter = withActor(api.deleteRecruiter);
const resetRecruiterPassword = withActor(api.resetRecruiterPassword);
const setUserStatus = withActor(api.setUserStatus);
const updateRecruiter = withActor(api.updateRecruiter);

const signup = {
  firstName: "Neel",
  surname: "Shah",
  email: "Neel.Shah@example.com",
  mobile: "9876543210",
  password: "Secret#123",
  location: "Surat",
  jobTitle: "Frontend Developer",
  skills: ["React", "TypeScript"],
};


describe("login reads the live accounts", () => {
  it("seeded demo accounts and their older aliases accept any 6+ character password", async () => {
    expect((await signInWithPassword("amit@hirelens.com", "Password1!")).id).toBe("u-rec-1");
    expect((await signInWithPassword(" ADMIN@hirelens.com ", "anything")).id).toBe("u-admin-1");
    await expect(signInWithPassword("amit@hirelens.com", "12345")).rejects.toThrow(/Invalid credentials/);
    await expect(signInWithPassword("nobody@hirelens.com", "Password1!")).rejects.toThrow(/Invalid credentials/);
  });

  it("returns the display company name with the user", async () => {
    expect((await signInWithPassword("amit@hirelens.com", "Password1!")).company).toBe("HireLens Labs");
  });

  it("the super-admin can never log in through the form — same answer as a wrong password", async () => {
    await expect(signInWithPassword("rhea@hirelens.app", "Password1!")).rejects.toThrow(/Invalid credentials/);
  });

  it("an admin's email change applies at once, and the new email must be verified first", async () => {
    await updateRecruiter("u-admin-1", "u-rec-2", { name: "Sara Iyer", email: "sara.new@hirelens.com" });
    await expect(signInWithPassword("sara@hirelens.com", "Password1!")).rejects.toThrow(/Invalid credentials/);
    const err = await refusal(signInWithPassword("sara.new@hirelens.com", "Password1!"));
    expect(err.code).toBe("verify-email");
    const result = await verifyEmail("sara.new@hirelens.com", await latestCode("sara.new@hirelens.com"), "Password1!");
    expect(result).toMatchObject({ outcome: "signed-in", user: { id: "u-rec-2" } });
    expect((await signInWithPassword("sara.new@hirelens.com", "Password1!")).id).toBe("u-rec-2");
  });

  it("an invited recruiter's first login: temporary password → email code + own password → active", async () => {
    const { user, temporaryPassword } = await createRecruiter("u-admin-1", { name: "Raj Patel", email: "raj@hirelens.com" });
    expect(user).toMatchObject({ companyId: "co-1", company: "HireLens Labs", status: "invited" });
    await expect(signInWithPassword("raj@hirelens.com", "Password1!")).rejects.toThrow(/Invalid credentials/);

    const err = await refusal(signInWithPassword("raj@hirelens.com", temporaryPassword));
    expect(err.code).toBe("setup-account");
    const ticket = err.data!.ticket;
    await expect(completeAccountSetup({ ticket, code: "000000", password: "Mine#2026" })).rejects.toThrow(/isn't right/);
    await expect(completeAccountSetup({ ticket, code: await latestCode("raj@hirelens.com"), password: "weak" })).rejects.toThrow(/too weak/);
    const active = await completeAccountSetup({ ticket, code: await latestCode("raj@hirelens.com"), password: "Mine#2026" });
    expect(active).toMatchObject({ id: user.id, status: "active" });
    expect(active.emailVerifiedAt).toBeTruthy();
    expect((await signInWithPassword("raj@hirelens.com", "Mine#2026")).id).toBe(user.id);
    await expect(signInWithPassword("raj@hirelens.com", temporaryPassword)).rejects.toThrow(/Invalid credentials/);

    // A reset sends them back to setup with a new temporary password.
    const { temporaryPassword: next } = await resetRecruiterPassword("u-admin-1", user.id);
    expect(await fakeAccountStatus(user.id)).toBe("invited");
    expect((await refusal(signInWithPassword("raj@hirelens.com", next))).code).toBe("setup-account");
  });

  it("disabled and deleted accounts are refused (only after the password matched)", async () => {
    await setUserStatus("u-admin-1", "u-rec-3", "disabled");
    await expect(signInWithPassword("rajesh@hirelens.com", "Password1!")).rejects.toThrow(/disabled/);
    await deleteRecruiter("u-admin-1", "u-rec-2", "u-rec-1");
    await expect(signInWithPassword("sara@hirelens.com", "Password1!")).rejects.toThrow(/Invalid credentials/);
  });

  it("pending signups can't log in yet, and are told who is reviewing them", async () => {
    const co = await refusal(signInWithPassword("mohan@greenleaf.co.in", "Password1!"));
    expect(co.code).toBe("pending-approval");
    expect(co.message).toMatch(/waiting for HireLens review/);
    const rec = await refusal(signInWithPassword("nikhil@hirelens.com", "Password1!"));
    expect(rec.message).toMatch(/HireLens Labs is waiting for its admin/);
  });
});

describe("candidate signup: account → email code → signed in", () => {
  it("creates the candidate, profile and scored resume; login is refused until the code is entered", async () => {
    // The resume is uploaded (and checked) on the signup page; the signup claims it by key.
    const uploaded = await uploadResume(new File([new Uint8Array(250000)], "neel-resume.pdf", { type: "application/pdf" }), () => {});
    if (uploaded.status !== "ok") throw new Error("expected the upload to be accepted");
    const result = await registerCandidate({ ...signup, resumeKey: uploaded.file.key });
    expect(result.email).toBe("neel.shah@example.com");
    expect((await refusal(signInWithPassword("neel.shah@example.com", "Secret#123"))).code).toBe("verify-email");

    const outcome = await verifyEmail("neel.shah@example.com", await latestCode("neel.shah@example.com"), "Secret#123");
    if (outcome.outcome !== "signed-in") throw new Error("expected sign-in");
    expect(outcome.user).toMatchObject({ role: "candidate", status: "active", name: "Neel Shah" });

    setFakeSession(outcome.user); // the profile is read on the (fake) server for the signed-in user
    const profile = await getProfile();
    expect(profile).toMatchObject({ headline: "Frontend Developer", location: "Surat", skills: ["React", "TypeScript"] });
    expect(profile.resume?.generalScore).toBeTypeOf("number");

    expect((await signInWithPassword("neel.shah@example.com", "Secret#123")).id).toBe(outcome.user.id);
    await expect(signInWithPassword("neel.shah@example.com", "Password1!")).rejects.toThrow(/Invalid credentials/);
  });

  it("refuses an email that already has an account, whatever its role", async () => {
    await expect(registerCandidate({ ...signup, email: "AMIT@hirelens.com" })).rejects.toThrow(/already exists/);
    await registerCandidate(signup);
    await verifyEmail(signup.email, await latestCode(signup.email), signup.password);
    await expect(registerCandidate(signup)).rejects.toThrow(/already has a candidate account/);
  });

  it("an unverified signup can simply be started again (its owner never proved the email)", async () => {
    await registerCandidate(signup);
    await expect(registerCandidate({ ...signup, firstName: "Neelam" })).resolves.toMatchObject({ email: "neel.shah@example.com" });
  });

  it("a weak password is refused by the API too", async () => {
    await expect(registerCandidate({ ...signup, password: "password" })).rejects.toThrow(/too weak/);
  });

  it("a wrong code, a wrong password and a used code all get the same answer; the code is single-use", async () => {
    await registerCandidate(signup);
    const code = await latestCode(signup.email);
    const wrongCode = await refusal(verifyEmail(signup.email, "000000", signup.password));
    expect(wrongCode.message).toMatch(/isn't right/);
    // The code alone is not enough: someone with the inbox but not the password gets nowhere.
    const wrongPassword = await refusal(verifyEmail(signup.email, code, "Not#TheirPass1"));
    expect([wrongPassword.status, wrongPassword.message, wrongPassword.action]).toEqual([wrongCode.status, wrongCode.message, wrongCode.action]);
    await verifyEmail(signup.email, code, signup.password);
    const used = await refusal(verifyEmail(signup.email, code, signup.password));
    expect([used.status, used.message]).toEqual([wrongCode.status, wrongCode.message]);
  });

  it("an account that no longer exists (reset after a reload) is reported as missing", async () => {
    expect(await fakeAccountStatus("u-cand-does-not-exist")).toBe("missing");
  });
});

describe("draft jobs are private", () => {
  // job-6 is a seeded draft owned by Amit (u-rec-1) of HireLens Labs.
  it("only the owner or their company's admin can read a draft", async () => {
    await expect(getJob("job-6")).rejects.toThrow(/couldn't find/);
    await expect(getJob("job-6", { id: "u-cand-1", role: "candidate" })).rejects.toThrow(/couldn't find/);
    await expect(getJob("job-6", { id: "u-rec-2", role: "recruiter" })).rejects.toThrow(/couldn't find/);
    await expect(getJob("job-6", { id: "u-admin-2", role: "admin" })).rejects.toThrow(/couldn't find/);
    expect((await getJob("job-6", { id: "u-rec-1", role: "recruiter" })).status).toBe("draft");
    expect((await getJob("job-6", { id: "u-admin-1", role: "admin" })).status).toBe("draft");
  });
});
