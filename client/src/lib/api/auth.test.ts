import { describe, expect, it } from "vitest";
import {
  createRecruiter,
  deleteRecruiter,
  getAccountStatus,
  getJob,
  getProfile,
  registerCandidate,
  resetRecruiterPassword,
  setUserStatus,
  signInWithPassword,
  updateRecruiter,
} from "./index";

const signup = {
  firstName: "Neel",
  surname: "Shah",
  email: "Neel.Shah@example.com",
  mobile: "9876543210",
  password: "Secret#123",
  location: "Surat",
  jobTitle: "Frontend Developer",
  skills: ["React", "TypeScript"],
  resume: { fileName: "neel-resume.pdf", sizeBytes: 250000 },
};

describe("login reads the live accounts", () => {
  it("seeded demo accounts and their older aliases accept any 6+ character password", async () => {
    expect((await signInWithPassword("amit@hirelens.com", "Password1!")).id).toBe("u-rec-1");
    expect((await signInWithPassword(" ADMIN@hirelens.com ", "anything")).id).toBe("u-admin-1");
    await expect(signInWithPassword("amit@hirelens.com", "12345")).rejects.toThrow(/Invalid credentials/);
    await expect(signInWithPassword("nobody@hirelens.com", "Password1!")).rejects.toThrow(/Invalid credentials/);
  });

  it("an admin's email change applies at once: the new email works, the old one doesn't", async () => {
    await updateRecruiter("u-rec-2", { name: "Sara Iyer", email: "sara.new@hirelens.com", company: "HireLens" });
    expect((await signInWithPassword("sara.new@hirelens.com", "Password1!")).id).toBe("u-rec-2");
    await expect(signInWithPassword("sara@hirelens.com", "Password1!")).rejects.toThrow(/Invalid credentials/);
  });

  it("a recruiter created by an admin logs in with the temporary password, which activates the account", async () => {
    const { user, temporaryPassword } = await createRecruiter({ name: "Raj Patel", email: "raj@hirelens.com", company: "HireLens" });
    await expect(signInWithPassword("raj@hirelens.com", "Password1!")).rejects.toThrow(/Invalid credentials/);
    const signedIn = await signInWithPassword("raj@hirelens.com", temporaryPassword);
    expect(signedIn).toMatchObject({ id: user.id, status: "active" });

    const { temporaryPassword: next } = await resetRecruiterPassword(user.id);
    await expect(signInWithPassword("raj@hirelens.com", temporaryPassword)).rejects.toThrow(/Invalid credentials/);
    expect((await signInWithPassword("raj@hirelens.com", next)).id).toBe(user.id);
  });

  it("disabled and deleted accounts are refused (only after the password matched)", async () => {
    await setUserStatus("u-rec-3", "disabled");
    await expect(signInWithPassword("rajesh@hirelens.com", "Password1!")).rejects.toThrow(/disabled/);
    await deleteRecruiter("u-rec-2", "u-rec-1");
    await expect(signInWithPassword("sara@hirelens.com", "Password1!")).rejects.toThrow(/Invalid credentials/);
  });
});

describe("candidate signup creates a real account", () => {
  it("creates the candidate, profile and scored resume, and checks their password", async () => {
    const user = await registerCandidate(signup);
    expect(user).toMatchObject({ role: "candidate", status: "active", name: "Neel Shah", email: "neel.shah@example.com" });

    const profile = await getProfile(user.id);
    expect(profile).toMatchObject({ headline: "Frontend Developer", location: "Surat", skills: ["React", "TypeScript"] });
    expect(profile.resume?.generalScore).toBeTypeOf("number");

    expect((await signInWithPassword("neel.shah@example.com", "Secret#123")).id).toBe(user.id);
    await expect(signInWithPassword("neel.shah@example.com", "Password1!")).rejects.toThrow(/Invalid credentials/);
  });

  it("refuses an email that's already registered, whatever its role", async () => {
    await expect(registerCandidate({ ...signup, email: "AMIT@hirelens.com" })).rejects.toThrow(/already exists/);
    await registerCandidate(signup);
    await expect(registerCandidate(signup)).rejects.toThrow(/already exists/);
  });

  it("an account that no longer exists (reset after a reload) is reported as missing", async () => {
    expect(await getAccountStatus("u-cand-does-not-exist")).toBe("missing");
  });
});

describe("draft jobs are private", () => {
  // job-6 is a seeded draft owned by Amit (u-rec-1).
  it("only the owner or an admin can read a draft", async () => {
    await expect(getJob("job-6")).rejects.toThrow(/couldn't find/);
    await expect(getJob("job-6", { id: "u-cand-1", role: "candidate" })).rejects.toThrow(/couldn't find/);
    await expect(getJob("job-6", { id: "u-rec-2", role: "recruiter" })).rejects.toThrow(/couldn't find/);
    expect((await getJob("job-6", { id: "u-rec-1", role: "recruiter" })).status).toBe("draft");
    expect((await getJob("job-6", { id: "u-admin-1", role: "admin" })).status).toBe("draft");
  });
});
