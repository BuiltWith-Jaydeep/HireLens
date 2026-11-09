// Multi-company onboarding, approvals and RBAC — adapter-level tests (the
// same rules the backend must enforce; docs/signup-and-approval-flow.md).

import { fakeAccountStatus, setFakeGatePassphrase } from "./auth";
import { afterEach, describe, expect, it, vi } from "vitest";
import { latestCode, notificationsOf, outbox, refusal } from "../fixtures";
import {
  registerCandidate,
  registerCompany,
  requestRecruiterAccess,
  sendVerificationCode,
  signInWithPassword,
  unlockSuperAdmin,
  verifyEmail,
  type CompanySignupInput,
  type RecruiterSignupInput,
} from "../../lib/api";
import * as api from "../../lib/api";
import { withActor } from "../withActor";
import { applyToJob, getApplications, getJob, getJobOverview, getJobs } from "../hiring";

// Switched to HTTP in B8: the actor is the session, so each call names who acts.
const approveCompanyRequest = withActor(api.approveCompanyRequest);
const approveRecruiterRequest = withActor(api.approveRecruiterRequest);
const createPipelineTemplate = withActor(api.createPipelineTemplate);
const deletePipelineTemplate = withActor(api.deletePipelineTemplate);
const getAuditLog = withActor(api.getAuditLog);
const getPipelineTemplates = withActor(api.getPipelineTemplates);
const updatePipelineTemplate = withActor(api.updatePipelineTemplate);
const getCompanyRequests = withActor(api.getCompanyRequests);
const getMyCompany = withActor(api.getMyCompany);
const getPlatformOverview = withActor(api.getPlatformOverview);
const getRecruiterRequests = withActor(api.getRecruiterRequests);
const rejectCompanyRequest = withActor(api.rejectCompanyRequest);
const rejectRecruiterRequest = withActor(api.rejectRecruiterRequest);
const requestCompanyChange = withActor(api.requestCompanyChange);
const setCompanyStatus = withActor(api.setCompanyStatus);
const updateCompanyProfile = withActor(api.updateCompanyProfile);

const SUPER = "u-super-1";
const NEHA = "u-admin-1"; // HireLens Labs (co-1)
const RITU = "u-admin-2"; // Threadline Apparel (co-2)
const HOUR = 3600000;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const company = (over: Partial<CompanySignupInput["company"]> = {}): CompanySignupInput => ({
  fullName: "Kiran Joshi",
  email: "kiran@loomcraft.in",
  mobile: "9812312312",
  password: "Loom#2026",
  designation: "Owner",
  company: {
    name: "Loomcraft Textiles",
    website: "https://loomcraft.in",
    linkedInUrl: "https://www.linkedin.com/company/loomcraft",
    industryId: "textiles-crafts",
    size: "11-50",
    hqCity: "Surat",
    about: "Loomcraft weaves and prints cotton fabric for boutique labels across India, from our mill in Surat.",
    ...over,
  },
});

const recruiter = (email: string, over: Partial<RecruiterSignupInput["company"]> = {}): RecruiterSignupInput => ({
  fullName: "Pooja Kulkarni",
  email,
  mobile: "9876512345",
  password: "Pooja#2026",
  designation: "HR",
  company: {
    name: "Threadline",
    website: "https://threadline.in/careers",
    linkedInUrl: "https://www.linkedin.com/in/pooja-k",
    industryId: "retail-fashion",
    size: "11-50",
    hqCity: "Pune",
    about: "",
    ...over,
  },
});

async function registerAndVerifyCompany(input = company()) {
  await registerCompany(input);
  return verifyEmail(input.email, await latestCode(input.email), input.password);
}

async function companyRequestFor(email: string) {
  const r = (await getCompanyRequests(SUPER)).find((x) => x.applicant.email === email);
  if (!r) throw new Error(`no request from ${email}`);
  return r;
}

// ------------------------------------------------------------ companies ---

describe("company signup → email code → HireLens super-admin", () => {
  it("creates a pending company whose admin can't log in until approved", async () => {
    await registerCompany(company());
    expect((await refusal(signInWithPassword("kiran@loomcraft.in", "Loom#2026"))).code).toBe("verify-email");
    // Not reviewable before the email is verified.
    expect((await getCompanyRequests(SUPER)).some((r) => r.applicant.email === "kiran@loomcraft.in")).toBe(false);

    const outcome = await verifyEmail("kiran@loomcraft.in", await latestCode("kiran@loomcraft.in"), "Loom#2026");
    // BUG-007: a one-time ticket for POST /auth/request-status (only its hash is stored on the real server).
    expect(outcome).toEqual({ outcome: "awaiting-approval", reviewer: "hirelens", companyName: "Loomcraft Textiles", ticket: expect.any(String) });
    expect((await notificationsOf(SUPER))[0]).toMatchObject({ kind: "access-requested" });
    expect((outbox()).some((m) => m.to === "rhea@hirelens.app" && /New company to review/.test(m.subject))).toBe(true);
    expect((await refusal(signInWithPassword("kiran@loomcraft.in", "Loom#2026"))).code).toBe("pending-approval");

    const req = await companyRequestFor("kiran@loomcraft.in");
    expect(req.company?.industryName).toBe("Textiles & Handicrafts");
    await approveCompanyRequest(SUPER, req.id);
    const kiran = await signInWithPassword("kiran@loomcraft.in", "Loom#2026");
    expect(kiran).toMatchObject({ role: "admin", status: "active", company: "Loomcraft Textiles" });
    expect((outbox())[0]).toMatchObject({ to: "kiran@loomcraft.in", kind: "request-approved" });
  });

  it("allows only ONE admin per website", async () => {
    await expect(registerCompany({ ...company({ website: "https://www.hirelens.com/about" }), email: "x@hirelens.com" })).rejects.toThrow(
      /already on HireLens — each company has exactly one admin/
    );
    // A pending company holds its website too.
    await expect(registerCompany({ ...company({ website: "careers.greenleaf.co.in" }), email: "y@greenleaf.co.in" })).rejects.toThrow(
      /waiting for review/
    );
  });

  it("a rejected company is told why, and may try again only after the cooldown", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await registerAndVerifyCompany();
    await rejectCompanyRequest(SUPER, (await companyRequestFor("kiran@loomcraft.in")).id, "We couldn't confirm the company exists.");
    const err = await refusal(signInWithPassword("kiran@loomcraft.in", "Loom#2026"));
    expect(err.code).toBe("request-rejected");
    expect(err.message).toMatch(/couldn't confirm the company exists/);
    expect(err.action).toMatch(/apply again after/);
    await expect(registerCompany(company())).rejects.toThrow(/not approved recently/);

    vi.setSystemTime(Date.now() + 25 * HOUR);
    await expect(registerCompany(company())).resolves.toMatchObject({ email: "kiran@loomcraft.in" });
  });

  it("a reject reason is required", async () => {
    await registerAndVerifyCompany();
    await expect(rejectCompanyRequest(SUPER, (await companyRequestFor("kiran@loomcraft.in")).id, "no")).rejects.toThrow(/reason/);
  });

  it("only a super-admin can review companies", async () => {
    await expect(getCompanyRequests(NEHA)).rejects.toThrow(/access/);
    await expect(approveCompanyRequest("u-rec-1", "req-1")).rejects.toThrow(/access/);
  });

  it("the seeded Google-Sites + Gmail registration carries warnings for the reviewer", async () => {
    const r = (await getCompanyRequests(SUPER)).find((x) => x.companyName === "Sunrise Tutors")!;
    expect(r.flags.map((f) => f.code)).toEqual(expect.arrayContaining(["shared-host", "free-email", "personal-linkedin"]));
  });
});

// ------------------------------------------------------------ recruiters ---

describe("recruiter signup → matched company → email code → THAT company's admin", () => {
  it("refuses when no ACTIVE company matches — and creates nothing", async () => {
    const err = await refusal(requestRecruiterAccess(recruiter("pooja@nowhere.in", { name: "Nowhere Ltd", website: "nowhere.in" })));
    expect(err.code).toBe("company-not-found");
    expect(err.action).toMatch(/register the company first/);
    // The email stayed free.
    await expect(registerCandidate({ firstName: "P", surname: "K", email: "pooja@nowhere.in", mobile: "9876512345", password: "Pooja#2026", location: "Pune", skills: ["x"] })).resolves.toBeTruthy();
  });

  it("answers which company it matched, how, and whether HireLens still has to approve it (the stamp)", async () => {
    const active = await requestRecruiterAccess(recruiter("pooja@threadline.in"));
    expect(active.matched).toEqual({ name: "Threadline Apparel", by: "website", pending: false });
    const byName = await requestRecruiterAccess(recruiter("asha@threadline.in", { name: "Threadline Apparel", website: "https://other-site.example" }));
    expect(byName.matched).toEqual({ name: "Threadline Apparel", by: "name", pending: false });
    const pending = await requestRecruiterAccess(recruiter("neel@greenleaf.co.in", { name: "GreenLeaf Organics", website: "greenleaf.co.in" }));
    expect(pending.matched).toEqual({ name: "GreenLeaf Organics", by: "website", pending: true });
    // Nothing else about the company comes with it.
    expect(Object.keys(pending.matched).sort()).toEqual(["by", "name", "pending"]);
  });

  it("can join a company that is still PENDING review (B10): the request waits for HireLens, then the admin", async () => {
    await requestRecruiterAccess(recruiter("asha@greenleaf.co.in", { name: "GreenLeaf Organics", website: "greenleaf.co.in" }));
    const outcome = await verifyEmail("asha@greenleaf.co.in", await latestCode("asha@greenleaf.co.in"), "Pooja#2026");
    expect(outcome).toMatchObject({ reviewer: "company-admin", companyName: "GreenLeaf Organics", companyPending: true });
    expect((await refusal(signInWithPassword("asha@greenleaf.co.in", "Pooja#2026"))).code).toBe("pending-approval");

    await approveCompanyRequest(SUPER, (await companyRequestFor("mohan@greenleaf.co.in")).id);
    expect((await notificationsOf("u-admin-4"))[0].message).toMatch(/1 recruiter is waiting/);
    const [req] = await getRecruiterRequests("u-admin-4");
    await approveRecruiterRequest("u-admin-4", req.id);
    expect((await signInWithPassword("asha@greenleaf.co.in", "Pooja#2026")).company).toBe("GreenLeaf Organics");
  });

  it("if the pending company is rejected, the colleagues waiting to join it are told and closed", async () => {
    await requestRecruiterAccess(recruiter("asha@greenleaf.co.in", { name: "GreenLeaf Organics", website: "greenleaf.co.in" }));
    await verifyEmail("asha@greenleaf.co.in", await latestCode("asha@greenleaf.co.in"), "Pooja#2026");
    await rejectCompanyRequest(SUPER, (await companyRequestFor("mohan@greenleaf.co.in")).id, "We couldn't reach the company.");
    expect((outbox()).some((m) => m.to === "asha@greenleaf.co.in" && m.kind === "request-expired")).toBe(true);
    await expect(signInWithPassword("asha@greenleaf.co.in", "Pooja#2026")).rejects.toThrow(/Invalid credentials/);
  });

  it("is reviewed by the matched company's admin only, who approves it", async () => {
    await requestRecruiterAccess(recruiter("pooja@threadline.in"));
    const outcome = await verifyEmail("pooja@threadline.in", await latestCode("pooja@threadline.in"), "Pooja#2026");
    expect(outcome).toMatchObject({ reviewer: "company-admin", companyName: "Threadline Apparel" });

    expect((await notificationsOf(RITU))[0]).toMatchObject({ kind: "access-requested" });
    expect((await notificationsOf(NEHA)).some((n) => /Pooja/.test(n.message))).toBe(false);
    expect((await getRecruiterRequests(NEHA)).some((r) => r.applicant.email === "pooja@threadline.in")).toBe(false);

    const [req] = await getRecruiterRequests(RITU);
    expect(req).toMatchObject({ matchedBy: "website", companyName: "Threadline Apparel" });
    await expect(approveRecruiterRequest(NEHA, req.id)).rejects.toThrow(/couldn't find/);
    await approveRecruiterRequest(RITU, req.id);
    expect(await signInWithPassword("pooja@threadline.in", "Pooja#2026")).toMatchObject({ role: "recruiter", company: "Threadline Apparel" });
    await expect(approveRecruiterRequest(RITU, req.id)).rejects.toThrow(/already decided/);
  });

  it("a rejection is emailed with the reason, and login explains it", async () => {
    await requestRecruiterAccess(recruiter("pooja@threadline.in"));
    await verifyEmail("pooja@threadline.in", await latestCode("pooja@threadline.in"), "Pooja#2026");
    const [req] = await getRecruiterRequests(RITU);
    await rejectRecruiterRequest(RITU, req.id, "You don't work in our HR team.");
    expect((outbox())[0]).toMatchObject({ to: "pooja@threadline.in", kind: "request-rejected" });
    expect((await refusal(signInWithPassword("pooja@threadline.in", "Pooja#2026"))).message).toMatch(/HR team/);
  });

  it("one email = one account: a candidate's email can't become a recruiter", async () => {
    await expect(requestRecruiterAccess(recruiter("priya@example.com"))).rejects.toThrow(/candidate account/);
  });

  it("the seeded fake 'Amit Verma' is flagged as a possible impersonation", async () => {
    const fake = (await getRecruiterRequests(NEHA)).find((r) => r.applicant.email === "amit.verma.hiring@gmail.com")!;
    expect(fake.matchedBy).toBe("name");
    expect(fake.flags.map((f) => f.code)).toEqual(
      expect.arrayContaining(["matched-by-name", "website-differs", "duplicate-name", "duplicate-phone", "free-email"])
    );
    const real = (await getRecruiterRequests(NEHA)).find((r) => r.applicant.email === "nikhil@hirelens.com")!;
    expect(real.flags.filter((f) => f.severity === "warning")).toEqual([]);
  });
});

// ---------------------------------------------------------------- expiry ---

describe("expiry (unverified 24 h, unreviewed 5 days)", () => {
  it("an unverified signup is removed after 24 hours and its email is free again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await requestRecruiterAccess(recruiter("pooja@threadline.in"));
    vi.setSystemTime(Date.now() + 25 * HOUR);
    await expect(signInWithPassword("pooja@threadline.in", "Pooja#2026")).rejects.toThrow(/Invalid credentials/);
    await expect(requestRecruiterAccess(recruiter("pooja@threadline.in"))).resolves.toBeTruthy();
  });

  it("a request nobody reviews expires after 5 days and the applicant is told", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 6 * 24 * HOUR);
    expect(await getRecruiterRequests(NEHA)).toEqual([]);
    expect((outbox()).some((m) => m.to === "nikhil@hirelens.com" && m.kind === "request-expired")).toBe(true);
    expect(await fakeAccountStatus("u-rec-7")).toBe("deleted");
  });

  it("codes expire and resends are rate-limited", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await registerCandidate({ firstName: "Neel", surname: "Shah", email: "neel@example.com", mobile: "9876543210", password: "Secret#123", location: "Surat", skills: ["React"] });
    // Inside the resend wait nothing new is sent — and the answer doesn't say so
    // (it is the same for an email that doesn't exist).
    await expect(sendVerificationCode("neel@example.com")).resolves.toEqual({ resendIn: 60 });
    await expect(sendVerificationCode("nobody@example.com")).resolves.toEqual({ resendIn: 60 });
    expect(outbox().filter((m) => m.to === "neel@example.com").length).toBe(1);
    const old = await latestCode("neel@example.com");
    vi.setSystemTime(Date.now() + 11 * 60000);
    await expect(verifyEmail("neel@example.com", old, "Secret#123")).rejects.toThrow(/expired/);
    await sendVerificationCode("neel@example.com");
    await expect(verifyEmail("neel@example.com", await latestCode("neel@example.com"), "Secret#123")).resolves.toMatchObject({ outcome: "signed-in" });
  });
});

// ------------------------------------------------------- company profile ---

describe("company profile: admin edits; name/website/LinkedIn need HireLens", () => {
  it("saves profile fields at once (audited)", async () => {
    const c = await updateCompanyProfile(RITU, {
      size: "51-200",
      industryId: "retail-fashion",
      industryOther: null,
      hqCity: "Pune",
      foundedYear: 2022,
      about: "Threadline is a Pune clothing label making everyday wear with local karigars, now in 3 stores.",
    });
    expect(c.size).toBe("51-200");
    expect((await getAuditLog(RITU))[0].action).toBe("company.profile-updated");
    await expect(getMyCompany("u-rec-5")).rejects.toThrow(/access/);
  });

  it("a name change waits for the super-admin, then updates the jobs too", async () => {
    const c = await requestCompanyChange(RITU, { name: "Threadline Clothing" });
    expect(c.name).toBe("Threadline Apparel");
    expect(c.pendingChange).toEqual({ name: { from: "Threadline Apparel", to: "Threadline Clothing" } });
    await expect(requestCompanyChange(RITU, { name: "Other" })).rejects.toThrow(/already waiting/);

    const req = (await getCompanyRequests(SUPER)).find((r) => r.kind === "company-change")!;
    await approveCompanyRequest(SUPER, req.id);
    expect((await getMyCompany(RITU)).name).toBe("Threadline Clothing");
    expect((await getJob("job-9")).company).toBe("Threadline Clothing");
  });

  it("can't take another company's website", async () => {
    await expect(requestCompanyChange(RITU, { website: "https://www.hirelens.com" })).rejects.toThrow(/belongs to another company/);
  });
});

// ------------------------------------------------------- disabling a company ---

describe("super-admin disables a company", () => {
  it("hides its jobs, blocks applying, and logs its team out", async () => {
    await expect(setCompanyStatus(SUPER, "co-2", "disabled")).rejects.toThrow(/reason/);
    await setCompanyStatus(SUPER, "co-2", "disabled", "Candidates reported fee requests.");

    expect((await getJobs()).some((j) => j.companyId === "co-2")).toBe(false);
    await expect(getJob("job-9")).rejects.toThrow(/couldn't find/);
    await expect(
      applyToJob({ jobId: "job-9", candidateId: "u-cand-1", candidateName: "Priya", candidateEmail: "priya@example.com", resumeFileName: "p.pdf", resumeSizeBytes: 300000 })
    ).rejects.toThrow(/no longer accepting/);
    expect((await refusal(signInWithPassword("sanjay@threadline.in", "Password1!"))).code).toBe("company-disabled");
    expect(await fakeAccountStatus("u-rec-5")).toBe("company-disabled");
    await expect(requestRecruiterAccess(recruiter("pooja@threadline.in"))).rejects.toThrow(/couldn't find/);

    await setCompanyStatus(SUPER, "co-2", "active");
    expect((await getJobs()).some((j) => j.id === "job-9")).toBe(true);
    expect((await signInWithPassword("sanjay@threadline.in", "Password1!")).id).toBe("u-rec-5");
  });

  it("counts only — no candidate data in the platform overview", async () => {
    const o = await getPlatformOverview(SUPER);
    expect(o.companies).toMatchObject({ active: 3, pending: 2 });
    expect(JSON.stringify(o)).not.toMatch(/Priya|resume|matchScore/);
  });
});

// ------------------------------------------------------ hidden super gate ---

describe("hidden super-admin gate", () => {
  it("opens only with the passphrase the server knows", async () => {
    setFakeGatePassphrase("Correct Horse 42!");
    await expect(unlockSuperAdmin("wrong")).rejects.toThrow("Not available.");
    expect(await unlockSuperAdmin("Correct Horse 42!")).toMatchObject({ id: SUPER, role: "superadmin" });
    expect((await getAuditLog(SUPER))[0].action).toBe("superadmin.login");
  });

  it("goes quiet after 3 wrong tries — even for the right passphrase — then reopens", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    setFakeGatePassphrase("Correct Horse 42!");
    for (let i = 0; i < 3; i++) await expect(unlockSuperAdmin("nope")).rejects.toThrow("Not available.");
    await expect(unlockSuperAdmin("Correct Horse 42!")).rejects.toThrow("Not available.");
    vi.setSystemTime(Date.now() + 6 * 60000);
    await expect(unlockSuperAdmin("Correct Horse 42!")).resolves.toMatchObject({ id: SUPER });
  });

  it("never opens when no passphrase is configured", async () => {
    setFakeGatePassphrase(null);
    await expect(unlockSuperAdmin("")).rejects.toThrow("Not available.");
  });
});

// ---------------------------------------------------------------- tenancy ---

describe("tenancy: companies never see each other", () => {
  it("admin views and boards are limited to the admin's company", async () => {
    await expect(getJobOverview("job-9", NEHA)).rejects.toThrow(/couldn't find/);
    await expect(getApplications("job-9", { id: NEHA })).rejects.toThrow(/couldn't find/);
    await expect(getApplications("job-9", { id: "u-rec-1" })).rejects.toThrow(/couldn't find/);
    expect((await getApplications("job-9", { id: RITU })).length).toBe(2);
  });

  it("each admin's audit log shows only their company; the super-admin sees all", async () => {
    expect((await getAuditLog(RITU)).every((e) => e.companyId === "co-2")).toBe(true);
    expect((await getAuditLog(NEHA)).some((e) => e.companyId === "co-2")).toBe(false);
    const all = await getAuditLog(SUPER);
    expect(new Set(all.map((e) => e.companyId)).size).toBeGreaterThan(2);
    await expect(getAuditLog("u-rec-1")).rejects.toThrow(/access/);
  });

  it("company templates stay inside their company; only the super-admin edits global ones", async () => {
    const t = await createPipelineTemplate("u-rec-5", { name: "Store hiring", description: "", stages: ["Applied", "Chat", "Trial day", "Selected"] });
    expect(t).toMatchObject({ scope: "company", companyId: "co-2" });
    expect((await getPipelineTemplates("u-admin-2")).some((x) => x.id === t.id)).toBe(true);
    expect((await getPipelineTemplates("u-rec-1")).some((x) => x.id === t.id)).toBe(false);
    expect((await getPipelineTemplates("u-rec-6")).some((x) => x.id === "tpl-co3-crew")).toBe(true);

    await expect(updatePipelineTemplate("u-rec-1", t.id, { name: "Hijack", description: "", stages: ["Applied", "Hired"] })).rejects.toThrow(/couldn't find/);
    await expect(updatePipelineTemplate("u-rec-1", "standard", { name: "Mine", description: "", stages: ["Applied", "Hired"] })).rejects.toThrow(/can't change/);
    await expect(deletePipelineTemplate(SUPER, "standard")).rejects.toThrow(/default/);
    await expect(createPipelineTemplate("u-rec-5", { name: "Standard", description: "", stages: ["Applied", "Hired"] })).rejects.toThrow(/already exists/);
    expect((await createPipelineTemplate(SUPER, { name: "Clinic staff", description: "", stages: ["Applied", "Interview", "Hired"] })).scope).toBe("global");
    await expect(getPipelineTemplates("u-cand-1")).rejects.toThrow(/access/);
  });

  it("notifications are the signed-in user's own: read state is saved, and nobody else's can be touched", async () => {
    const markRead = withActor(api.markNotificationRead);
    const markUnread = withActor(api.markNotificationsUnread);
    const list = withActor(api.getNotifications);
    const mine = (await list(NEHA)).find((n) => !n.read)!;
    expect((await list(NEHA)).every((n) => n.userId === NEHA)).toBe(true);

    await expect(markRead(RITU, mine.id)).rejects.toMatchObject({ status: 404 });
    await expect(markRead(SUPER, mine.id)).rejects.toMatchObject({ status: 404 });
    expect((await list(NEHA)).find((n) => n.id === mine.id)!.read).toBe(false);

    await markRead(NEHA, mine.id);
    expect((await list(NEHA)).find((n) => n.id === mine.id)!.read).toBe(true); // still read when loaded again
    await markUnread(RITU, [mine.id]); // somebody else's Undo changes nothing
    expect((await list(NEHA)).find((n) => n.id === mine.id)!.read).toBe(true);
  });
});
