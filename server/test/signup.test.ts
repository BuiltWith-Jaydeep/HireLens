// B7 — the three signups, email verification, the email limits and the sweep:
//   POST /api/auth/{signup,company-signup,recruiter-requests,verify-email/send,verify-email}
//   GET  /api/lookups/signup · GET|POST /api/internal/sweep
// Ported from the scenarios of client/src/lib/api/{platform,auth}.test.ts.
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { DAILY_CODE_BUDGET, DAILY_NOTICE_BUDGET, emailsSettled, setEmailTransport } from "../src/lib/email.js";
import { escapeHtml, renderEmailHtml } from "../src/lib/email/layout.js";
import { newId } from "../src/lib/ids.js";
import { turnstilePasses } from "../src/lib/turnstile.js";
import { clearRateLimits, cookieOf, expectNoSecrets, latestCode, postLogin, sessionSetCookie } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { TEST_CRON_SECRET } from "./helpers/env.js";
import { past } from "./helpers/factory.js";
import { mustFixture, useFakeStorage, type FakeStorage } from "./helpers/fakeStorage.js";

const app = createApp();
const T = DB_TIMEOUT;
const PASSWORD = "Mine#2026";
let fake: FakeStorage;
let n = 0;
/** A fresh name for each test, so no two tests share an email or a website. */
const uid = () => `t${Date.now().toString(36)}${n++}`;

beforeAll(resetAndSeed, T);
beforeEach(async () => {
  fake = useFakeStorage();
  setEmailTransport(null);
  await clearRateLimits();
});

const post = (path: string, body: object) => request(app).post(`/api/auth/${path}`).send(body);

const candidateBody = (email: string, over: object = {}) => ({
  firstName: "Neel",
  surname: "D'Souza",
  email,
  mobile: "9876543210",
  password: PASSWORD,
  location: "Surat",
  jobTitle: "Frontend developer",
  skills: ["React", "TypeScript"],
  linkedIn: "",
  portfolio: "",
  ...over,
});

const ABOUT = "We weave and sell handloom textiles from Surat to shops across India, online and offline.";

const companyBody = (email: string, site: string, over: object = {}, company: object = {}) => ({
  fullName: "Kiran Shah",
  email,
  mobile: "9876500001",
  password: PASSWORD,
  designation: "Founder",
  company: {
    name: `Loomcraft ${site}`,
    website: `https://${site}.example`,
    linkedInUrl: `https://www.linkedin.com/company/${site}`,
    industryId: "it-software",
    industryOther: null,
    size: "11-50",
    hqCity: "Surat",
    about: ABOUT,
    foundedYear: 2019,
    ...company,
  },
  ...over,
});

const recruiterBody = (email: string, company: object, over: object = {}) => ({
  fullName: "Raj Mehta",
  email,
  mobile: "9876500002",
  password: PASSWORD,
  designation: "Recruiter",
  company: {
    name: "HireLens Labs",
    website: "https://careers.hirelens.com",
    linkedInUrl: "https://www.linkedin.com/company/hirelens-labs",
    industryId: "it-software",
    size: "11-50",
    hqCity: "Pune",
    about: "",
    ...company,
  },
  ...over,
});

const verify = (email: string, code: string, password = PASSWORD) => post("verify-email", { email, code, password });
const userOf = (email: string) => prisma.user.findFirst({ where: { email }, orderBy: { createdAt: "desc" } });
const mailsTo = (to: string) => prisma.emailLog.findMany({ where: { to }, orderBy: { createdAt: "asc" } });

/** A guest's upload from a signup page: presign → the browser's PUT → confirm. */
async function guestUpload(kind: "resume" | "logo", bytes: Uint8Array, fileName: string, contentType: string): Promise<string> {
  const presigned = await request(app).post("/api/uploads/presign").send({ kind, fileName, contentType, size: bytes.length });
  if (presigned.status !== 200) throw new Error(`presign failed: ${presigned.status} ${JSON.stringify(presigned.body)}`);
  fake.browserPut(presigned.body.key, bytes, contentType);
  const confirmed = await request(app).post("/api/uploads/confirm").send({ key: presigned.body.key, acceptWarning: true });
  if (confirmed.status !== 200) throw new Error(`confirm failed: ${confirmed.status} ${JSON.stringify(confirmed.body)}`);
  return presigned.body.key as string;
}

describe("candidate signup", () => {
  test("creates an unverified account + profile, emails a code, and the code signs them in", async () => {
    const email = `${uid()}@example.com`;
    const res = await post("signup", candidateBody(email.toUpperCase()));
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ email, resendIn: 60 });
    expect(sessionSetCookie(res)).toBeUndefined();

    const user = await userOf(email);
    expect(user).toMatchObject({ role: "candidate", status: "active", emailVerifiedAt: null, companyId: null, name: "Neel D'Souza", phone: "9876543210" });
    expect(user!.passwordHash).toMatch(/^\$2/);
    const profile = await prisma.candidateProfile.findUnique({ where: { userId: user!.id } });
    expect(profile).toMatchObject({ location: "Surat", headline: "Frontend developer", skills: ["React", "TypeScript"], resumeId: null });

    // Logging in before the code → sent to /verify-email, not signed in.
    const early = await postLogin(app, email, PASSWORD);
    expect(early.status).toBe(403);
    expect(early.body.error.code).toBe("verify-email");

    const done = await verify(email, await latestCode(email));
    expect(done.status).toBe(200);
    expect(done.body.outcome).toBe("signed-in");
    expect(done.body.user).toMatchObject({ id: user!.id, role: "candidate", status: "active" });
    expect(done.body.user.emailVerifiedAt).toBeTruthy();
    expectNoSecrets(done.body);
    const me = await request(app).get("/api/auth/me").set("Cookie", cookieOf(done));
    expect(me.status).toBe(200);
    // A candidate leaves no audit row: the audit log never holds candidate data (B8).
    expect(await prisma.auditLog.count({ where: { targetId: user!.id } })).toBe(0);

    // Nothing left to verify: the same answer as for any other failure (GA-018).
    expect((await verify(email, "123456")).status).toBe(400);
  }, T);

  test("claims the resume uploaded on the signup page: tmp → resumes/<user>/…, not scored yet (B13), tmp gone", async () => {
    const email = `${uid()}@example.com`;
    const key = await guestUpload("resume", mustFixture("resume", "A01_standard_one_page.pdf"), "my cv.pdf", "application/pdf");
    const res = await post("signup", candidateBody(email, { resumeKey: key }));
    expect(res.status).toBe(201);

    const user = await userOf(email);
    const profile = await prisma.candidateProfile.findUnique({ where: { userId: user!.id }, include: { resume: true } });
    expect(profile!.resume!.key).toMatch(new RegExp(`^resumes/${user!.id}/[a-z0-9]{24}\\.pdf$`));
    expect(profile!.resume!.generalScore).toBeNull();
    expect(fake.keys("tmp/")).toEqual([]);
    expect(fake.keys("resumes/")).toEqual([profile!.resume!.key]);
    expect((await prisma.upload.findUnique({ where: { key } }))!.claimedAt).not.toBeNull();

    // The same upload can't be claimed by a second signup.
    const again = await post("signup", candidateBody(`${uid()}@example.com`, { resumeKey: key }));
    expect(again.status).toBe(404);
  }, T);

  test("refuses bad input with the form's own messages, and creates nothing", async () => {
    const email = `${uid()}@example.com`;
    const cases: [object, RegExp][] = [
      [{ password: "weakpass" }, /too weak/],
      [{ mobile: "12345" }, /10-digit number/],
      [{ firstName: "N33l" }, /letters, spaces/],
      [{ skills: [] }, /at least one skill/],
      [{ email: "not-an-email" }, /valid email/],
      [{ location: "Su\u0000rat" }, /can't accept/],
      [{ resumeKey: "resumes/u-cand-1/someone-elses.pdf" }, /isn't valid/],
    ];
    for (const [over, message] of cases) {
      const res = await post("signup", candidateBody(email, over));
      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(message);
    }
    expect(await userOf(email)).toBeNull();
    // A role or status in the body is ignored: the route decides both.
    const sneaky = await post("signup", candidateBody(email, { role: "admin", status: "active", companyId: "co-1", emailVerifiedAt: new Date() }));
    expect(sneaky.status).toBe(201);
    expect(await userOf(email)).toMatchObject({ role: "candidate", companyId: null, emailVerifiedAt: null });
  }, T);
});

describe("one email, one account", () => {
  test("an existing account is refused with a role-aware message", async () => {
    const taken = await post("signup", candidateBody("priya@example.com"));
    expect(taken.status).toBe(409);
    expect(taken.body.error.message).toBe("This email already has a candidate account on HireLens.");

    const staff = await post("signup", candidateBody("amit@hirelens.com"));
    expect(staff.status).toBe(409);
    expect(staff.body.error.message).toBe("An account with this email already exists.");

    // Mohan's company registration is verified and waiting for review.
    const waiting = await post("signup", candidateBody("mohan@greenleaf.co.in"));
    expect(waiting.status).toBe(409);
    expect(waiting.body.error.message).toBe("This email already has a request waiting for approval.");
  }, T);

  test("an UNVERIFIED signup can be started again: the old account is closed, the old code is dead", async () => {
    const email = `${uid()}@example.com`;
    await post("signup", candidateBody(email));
    const oldCode = await latestCode(email);
    const first = await userOf(email);

    const again = await post("signup", candidateBody(email, { firstName: "Real" }));
    expect(again.status).toBe(201);
    expect((await prisma.user.findUnique({ where: { id: first!.id } }))!.deletedAt).not.toBeNull();
    const second = await userOf(email);
    expect(second!.id).not.toBe(first!.id);

    const newCode = await latestCode(email);
    if (newCode !== oldCode) expect((await verify(email, oldCode)).status).toBe(400);
    const done = await verify(email, newCode);
    expect(done.body).toMatchObject({ outcome: "signed-in", user: { id: second!.id, name: "Real D'Souza" } });
  }, T);

  test("two signups with one email at the same moment → exactly one account", async () => {
    const email = `${uid()}@example.com`;
    const [a, b] = await Promise.all([post("signup", candidateBody(email)), post("signup", candidateBody(email))]);
    // Truly together: the database lets one through (409 for the other). A few
    // milliseconds apart: the second restarts the first, unverified, signup (201).
    // Either way one live account holds the email.
    const statuses = [a.status, b.status].sort();
    expect(statuses[0]).toBe(201);
    expect([201, 409]).toContain(statuses[1]!);
    expect(await prisma.user.count({ where: { email, deletedAt: null } })).toBe(1);
  }, T);
});

describe("company signup", () => {
  test("pending admin + pending company + unverified request; the code moves it to review and tells the super-admin", async () => {
    const site = uid();
    const email = `ceo@${site}.example`;
    const logo = await guestUpload("logo", mustFixture("logo", "L01_png_transparent_512.png"), "logo.png", "image/png");
    const res = await post("company-signup", companyBody(email, site, {}, { logoKey: logo, website: `www.${site}.example/about` }));
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ email, resendIn: 60 });

    const user = await userOf(email);
    expect(user).toMatchObject({ role: "admin", status: "pending", designation: "Founder", emailVerifiedAt: null });
    const company = await prisma.company.findUniqueOrThrow({ where: { id: user!.companyId! } });
    expect(company).toMatchObject({ status: "pending", domainKey: `${site}.example`, adminUserId: user!.id, size: "size_11_50", industryId: "it-software", foundedYear: 2019 });
    expect(company.logoKey).toMatch(new RegExp(`^logos/${company.id}/[a-z0-9]{24}\\.webp$`));
    expect(fake.keys("tmp/")).toEqual([]);
    const req = await prisma.accessRequest.findFirstOrThrow({ where: { userId: user!.id } });
    expect(req).toMatchObject({ kind: "company_registration", status: "unverified", verifiedAt: null });
    expect(req.expiresAt.getTime() - Date.now()).toBeGreaterThan(23 * 3_600_000);
    expect(await prisma.auditLog.count({ where: { targetId: company.id, action: "company.registered" } })).toBe(1);

    const done = await verify(email, await latestCode(email));
    expect(done.status).toBe(200);
    // BUG-007: a one-time ticket for POST /auth/request-status (only its hash is stored — see requestStatus.test.ts).
    expect(done.body).toEqual({ outcome: "awaiting-approval", reviewer: "hirelens", companyName: company.name, ticket: expect.any(String) });
    expect(sessionSetCookie(done)).toBeUndefined();

    const pending = await prisma.accessRequest.findUniqueOrThrow({ where: { id: req.id } });
    expect(pending.status).toBe("pending");
    expect(pending.verifiedAt).not.toBeNull();
    expect(pending.expiresAt.getTime() - Date.now()).toBeGreaterThan(4.9 * 24 * 3_600_000);
    expect(await prisma.notification.count({ where: { userId: "u-super-1", kind: "access_requested", message: { contains: company.name } } })).toBe(1);
    expect((await mailsTo("rhea@hirelens.app")).some((m) => m.subject === `A new company is waiting: ${company.name}`)).toBe(true);
    expect((await mailsTo(email)).map((m) => m.kind)).toEqual(["verification-code", "request-received"]);

    // Logging in now says whose approval it waits for.
    const login = await postLogin(app, email, PASSWORD);
    expect(login.body.error.code).toBe("pending-approval");
  }, T);

  test("one admin per website; flags for the reviewer; every refusal of the details", async () => {
    const dupe = await post("company-signup", companyBody(`${uid()}@x.example`, "a", {}, { website: "https://careers.hirelens.com/jobs" }));
    expect(dupe.status).toBe(409);
    expect(dupe.body.error.message).toBe("HireLens Labs (https://hirelens.com) is already on HireLens — each company has exactly one admin.");

    const waiting = await post("company-signup", companyBody(`${uid()}@x.example`, "a", {}, { website: "greenleaf.co.in" }));
    expect(waiting.status).toBe(409);
    expect(waiting.body.error.message).toMatch(/already registered and waiting for review/);

    const site = uid();
    const email = `${uid()}@gmail.com`;
    const flagged = await post(
      "company-signup",
      companyBody(email, site, {}, { name: "Threadline Apparel Pvt Ltd", linkedInUrl: "https://www.linkedin.com/in/someone" })
    );
    expect(flagged.status).toBe(201);
    const req = await prisma.accessRequest.findFirstOrThrow({ where: { user: { email } } });
    const codes = (req.flags as { code: string }[]).map((f) => f.code).sort();
    expect(codes).toEqual(["free-email", "personal-linkedin", "similar-company-name"]);

    const refusals: [object, object, RegExp][] = [
      [{}, { website: "not a website" }, /doesn't look like a web address/],
      [{}, { linkedInUrl: "https://example.com/me" }, /isn't a LinkedIn company page/],
      [{}, { industryId: "no-such-industry" }, /Pick the company's industry/],
      [{}, { industryId: "other", industryOther: " " }, /Type the company's industry/],
      [{}, { about: "Too short." }, /50 to 1,000 characters/],
      [{}, { foundedYear: 1500 }, /founding year/],
      [{}, { size: "12-13" }, /company size/],
      [{ designation: "Intern" }, {}, /Pick your designation/],
      [{ password: "short1!" }, {}, /too weak/],
    ];
    await clearRateLimits(); // more than 10 signups from this one address below
    for (const [over, company, message] of refusals) {
      const s = uid();
      const res = await post("company-signup", companyBody(`${s}@x.example`, s, over, company));
      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(message);
      expect(await prisma.company.count({ where: { domainKey: `${s}.example` } })).toBe(0);
    }

    // "Other" industry is stored as text, with no industry row.
    await clearRateLimits();
    const s = uid();
    const other = await post("company-signup", companyBody(`${s}@x.example`, s, {}, { industryId: "other", industryOther: "Pottery" }));
    expect(other.status).toBe(201);
    expect(await prisma.company.findFirst({ where: { domainKey: `${s}.example` } })).toMatchObject({ industryId: null, industryOther: "Pottery" });
  }, T);

  test("restarting your own UNVERIFIED registration with the same website works at once (audit GA-003)", async () => {
    const site = uid();
    const email = `ceo@${site}.example`;
    expect((await post("company-signup", companyBody(email, site))).status).toBe(201);
    const first = await userOf(email);

    const again = await post("company-signup", companyBody(email, site, { fullName: "Kiran S. Shah" }));
    expect(again.status).toBe(201);
    const live = await prisma.company.findMany({ where: { domainKey: `${site}.example`, status: { not: "rejected" } } });
    expect(live).toHaveLength(1);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: first!.id } })).deletedAt).not.toBeNull();
    const second = await userOf(email);
    expect(second!.id).not.toBe(first!.id);
    expect(live[0]!.adminUserId).toBe(second!.id);
    expect((await prisma.accessRequest.findFirstOrThrow({ where: { userId: first!.id } })).status).toBe("expired");

    // Someone ELSE's unverified signup still holds the website: not this person's to close.
    const other = await post("company-signup", companyBody(`boss@${site}.example`, site));
    expect(other.status).toBe(409);
    // …and a VERIFIED one is never closed by a restart.
    await verify(email, await latestCode(email));
    expect((await post("company-signup", companyBody(email, site))).status).toBe(409);
  }, T);

  test("two registrations of one website at once → one company; nothing half-made is left", async () => {
    const site = uid();
    const [a, b] = await Promise.all([
      post("company-signup", companyBody(`a@${site}.example`, site)),
      post("company-signup", companyBody(`b@${site}.example`, site)),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await prisma.company.count({ where: { domainKey: `${site}.example` } })).toBe(1);
    expect(await prisma.user.count({ where: { email: { endsWith: `@${site}.example` } } })).toBe(1);
  }, T);

  test("a rejected website waits for the cooldown; an expired one is free at once", async () => {
    const site = uid();
    const email = `ceo@${site}.example`;
    await post("company-signup", companyBody(email, site));
    await verify(email, await latestCode(email));
    const user = await userOf(email);
    const req = await prisma.accessRequest.findFirstOrThrow({ where: { userId: user!.id } });
    await prisma.$transaction([
      prisma.accessRequest.update({ where: { id: req.id }, data: { status: "rejected", reviewerId: "u-super-1", reviewedAt: new Date(), rejectionReason: "Could not verify the company." } }),
      prisma.company.update({ where: { id: req.companyId }, data: { status: "rejected" } }),
      prisma.user.update({ where: { id: user!.id }, data: { status: "rejected" } }),
    ]);

    const soon = await post("company-signup", companyBody(`other@${site}.example`, site));
    expect(soon.status).toBe(429);
    expect(soon.body.error).toMatchObject({ code: "cooldown", message: "This website's registration was not approved recently." });
    const sameEmail = await post("signup", candidateBody(email));
    expect(sameEmail.status).toBe(429);
    expect(sameEmail.body.error).toMatchObject({ code: "cooldown", message: "A request from this email was not approved recently." });

    // 25 hours later both are free again.
    await prisma.accessRequest.update({ where: { id: req.id }, data: { reviewedAt: past(25 * 3_600_000) } });
    const later = await post("company-signup", companyBody(email, site));
    expect(later.status).toBe(201);
    expect((await prisma.user.findUnique({ where: { id: user!.id } }))!.deletedAt).not.toBeNull();
  }, T);
});

describe("recruiter signup", () => {
  test("matched by website → pending recruiter; after the code only THAT company's admin is told", async () => {
    const email = `${uid()}@hirelens.com`;
    const res = await post("recruiter-requests", recruiterBody(email, { name: "Some Other Name" }));
    expect(res.status).toBe(201);
    // The stamp: the matched company's name (not what was typed), how it was found, and that it is already approved.
    expect(res.body.matched).toEqual({ name: "HireLens Labs", by: "website", pending: false });
    expect(Object.keys(res.body.matched).sort()).toEqual(["by", "name", "pending"]);
    const user = await userOf(email);
    expect(user).toMatchObject({ role: "recruiter", status: "pending", companyId: "co-1", designation: "Recruiter" });
    const req = await prisma.accessRequest.findFirstOrThrow({ where: { userId: user!.id } });
    expect(req).toMatchObject({ kind: "recruiter_join", status: "unverified", matchedBy: "website", companyId: "co-1" });
    expect((req.flags as { code: string }[]).map((f) => f.code)).toContain("name-differs");
    expect((req.submitted as { hqCity: string }).hqCity).toBe("Pune");
    // What they typed never changes the company.
    expect((await prisma.company.findUniqueOrThrow({ where: { id: "co-1" } })).name).toBe("HireLens Labs");

    const done = await verify(email, await latestCode(email));
    // BUG-007: a one-time ticket for POST /auth/request-status (only its hash is stored — see requestStatus.test.ts).
    expect(done.body).toEqual({ outcome: "awaiting-approval", reviewer: "company-admin", companyName: "HireLens Labs", companyPending: false, ticket: expect.any(String) });
    expect(await prisma.notification.count({ where: { userId: "u-admin-1", kind: "access_requested", message: { contains: email } } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: { in: ["u-admin-2", "u-admin-3"] }, message: { contains: email } } })).toBe(0);
    expect((await mailsTo("neha@hirelens.com")).some((m) => m.kind === "access-requested" && m.text.includes(email))).toBe(true);
    expect((await postLogin(app, email, PASSWORD)).body.error.message).toBe("Your request to join HireLens Labs is waiting for its admin's approval.");
  }, T);

  test("name-only match is flagged as the impersonation shape; a pending company can be joined and nobody is told yet", async () => {
    const email = `${uid()}@gmail.com`;
    const res = await post(
      "recruiter-requests",
      recruiterBody(email, { name: "HireLens Labs Pvt Ltd", website: "https://hirelens-careers.com", linkedInUrl: "https://www.linkedin.com/in/amit-verma-hr" }, { fullName: "Amit Verma", mobile: "9876543210" })
    );
    expect(res.status).toBe(201);
    expect(res.body.matched).toEqual({ name: "HireLens Labs", by: "name", pending: false });
    const req = await prisma.accessRequest.findFirstOrThrow({ where: { user: { email } } });
    expect(req.matchedBy).toBe("name");
    const codes = (req.flags as { code: string }[]).map((f) => f.code);
    for (const code of ["matched-by-name", "website-differs", "duplicate-name", "free-email", "personal-linkedin"]) expect(codes).toContain(code);

    // GreenLeaf Organics (co-4) is still waiting for HireLens review.
    const joiner = `${uid()}@greenleaf.co.in`;
    const pending = await post("recruiter-requests", recruiterBody(joiner, { name: "GreenLeaf Organics", website: "greenleaf.co.in", linkedInUrl: "https://www.linkedin.com/company/greenleaf-organics" }));
    expect(pending.status).toBe(201);
    expect(pending.body.matched).toEqual({ name: "GreenLeaf Organics", by: "website", pending: true });
    const before = await prisma.notification.count({ where: { kind: "access_requested" } });
    const done = await verify(joiner, await latestCode(joiner));
    expect(done.body).toMatchObject({ outcome: "awaiting-approval", reviewer: "company-admin", companyPending: true });
    expect(await prisma.notification.count({ where: { kind: "access_requested" } })).toBe(before);
    expect((await mailsTo(joiner)).at(-1)!.text).toContain("still being reviewed by HireLens");
  }, T);

  test("no match → refused and NOTHING is created", async () => {
    const email = `${uid()}@nowhere.example`;
    const users = await prisma.user.count();
    const res = await post("recruiter-requests", recruiterBody(email, { name: "Nowhere Corp", website: "https://nowhere-corp.example", linkedInUrl: "https://www.linkedin.com/company/nowhere-corp" }));
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({ code: "company-not-found", message: `We couldn't find "Nowhere Corp" on HireLens.` });
    expect(await prisma.user.count()).toBe(users);
    expect(await mailsTo(email)).toEqual([]);

    // A refusal carries no company at all — nothing about a company that wasn't matched.
    expect(res.body.matched).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain("pending");

    const badRole = await post("recruiter-requests", recruiterBody(`${uid()}@hirelens.com`, {}, { designation: "CEO" }));
    expect(badRole.status).toBe(400);
    expect(badRole.body.matched).toBeUndefined();
  }, T);
});

describe("email codes", () => {
  test("after 5 wrong tries a new code is needed — and every failure gets the SAME answer (audit GA-018)", async () => {
    const email = `${uid()}@example.com`;
    await post("signup", candidateBody(email));
    const code = await latestCode(email);
    const wrong = code === "000000" ? "000001" : "000000";
    const answer = (res: { status: number; body: { error: { message: string; action?: string } } }) =>
      JSON.stringify([res.status, res.body.error.message, res.body.error.action]);

    const first = await verify(email, wrong);
    expect(first.status).toBe(400);
    expect(first.body.error.message).toMatch(/code or password isn't right/);
    for (let i = 0; i < 4; i++) expect(answer(await verify(email, wrong))).toBe(answer(first));
    // Even the right code is refused now (the tries are used up) — same words.
    expect(answer(await verify(email, code))).toBe(answer(first));

    // An expired code, an unknown email, a verified account: the same answer.
    const user = await userOf(email);
    await prisma.verificationCode.updateMany({ where: { userId: user!.id, usedAt: null }, data: { attempts: 0, expiresAt: past(1000) } });
    expect(answer(await verify(email, code))).toBe(answer(first));
    expect(answer(await verify("nobody-here@example.com", code))).toBe(answer(first));
    expect(answer(await verify("priya@example.com", code))).toBe(answer(first));
    // A malformed code is still the form's own message.
    expect((await verify(email, "12345")).body.error.message).toBe("Enter the 6-digit code.");
  }, T);

  test("'send code' answers the same for an unknown, a verified and a waiting email — and never re-sends inside the wait", async () => {
    const email = `${uid()}@example.com`;
    await post("signup", candidateBody(email));
    const answers = [];
    for (const who of [email, "nobody-here@example.com", "priya@example.com", "rhea@hirelens.app", "not an email"]) {
      const res = await post("verify-email/send", { email: who });
      answers.push([res.status, res.body]);
    }
    expect(new Set(answers.map((a) => JSON.stringify(a))).size).toBe(1);
    expect(answers[0]).toEqual([200, { resendIn: 60 }]);
    expect((await mailsTo(email)).length).toBe(1);
    expect(await mailsTo("nobody-here@example.com")).toEqual([]);
    expect(await mailsTo("priya@example.com")).toEqual([]);

    // After the wait a new code goes out and replaces the old one.
    const user = await userOf(email);
    const old = await latestCode(email);
    await prisma.verificationCode.updateMany({ where: { userId: user!.id, usedAt: null }, data: { sentAt: past(61_000) } });
    await post("verify-email/send", { email });
    expect((await mailsTo(email)).length).toBe(2);
    const fresh = await latestCode(email);
    if (fresh !== old) expect((await verify(email, old)).status).toBe(400);
    expect((await verify(email, fresh)).status).toBe(200);
  }, T);
});

describe("email abuse limits", () => {
  test("a form with a typo spends none of the network's signup allowance (audit GA-021)", async () => {
    const signupKeys = () => prisma.rateLimit.count({ where: { key: { startsWith: "signup:ip:" } } });
    expect((await post("signup", candidateBody(`${uid()}@example.com`, { password: "weak" }))).status).toBe(400);
    const s = uid();
    expect((await post("company-signup", companyBody(`${s}@x.example`, s, {}, { website: "not a website" }))).status).toBe(400);
    expect((await post("company-signup", companyBody(`${s}@x.example`, s, { password: "short1!" }))).status).toBe(400);
    expect((await post("recruiter-requests", recruiterBody(`${uid()}@hirelens.com`, { website: "not a website" }))).status).toBe(400);
    expect(await signupKeys()).toBe(0);
    // A valid form still counts.
    expect((await post("signup", candidateBody(`${uid()}@example.com`))).status).toBe(201);
    expect(await signupKeys()).toBe(1);
  }, T);

  test("one inbox gets at most 5 codes an hour, however many signups are restarted — and the 6th creates nothing", async () => {
    const email = `${uid()}@victim.example`;
    for (let i = 0; i < 5; i++) expect((await post("signup", candidateBody(email))).status).toBe(201);
    expect((await mailsTo(email)).length).toBe(5);

    const users = await prisma.user.count();
    const sixth = await post("signup", candidateBody(email));
    expect(sixth.status).toBe(429);
    expect(sixth.body.error.message).toBe("Too many codes were sent to this email address.");
    expect(Number(sixth.headers["retry-after"])).toBeGreaterThan(0);
    expect(await prisma.user.count()).toBe(users);
    expect((await mailsTo(email)).length).toBe(5);

    // "Send code" and a login can't get round it either — and still don't say why.
    expect((await post("verify-email/send", { email })).body).toEqual({ resendIn: 60 });
    expect((await postLogin(app, email, PASSWORD)).body.error.code).toBe("verify-email");
    expect((await mailsTo(email)).length).toBe(5);
    // Another inbox is not affected.
    expect((await post("signup", candidateBody(`${uid()}@example.com`))).status).toBe(201);
  }, T);

  test("one network: 50 signups an hour, 100 code requests an hour", async () => {
    // One real try, then the counter is set one short of the limit (50 and 100
    // real requests would take minutes): the next is the last one let through.
    const nearly = (prefix: string, count: number) =>
      prisma.rateLimit.updateMany({ where: { key: { startsWith: prefix } }, data: { count } });
    expect((await post("signup", candidateBody(`${uid()}@example.com`))).status).toBe(201);
    await nearly("signup:ip:", 49);
    expect((await post("signup", candidateBody(`${uid()}@example.com`))).status).toBe(201);
    const blocked = await post("signup", candidateBody(`${uid()}@example.com`));
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.message).toBe("Too many signups from this network.");
    expect((await post("company-signup", companyBody(`${uid()}@x.example`, uid()))).status).toBe(429);
    expect((await post("recruiter-requests", recruiterBody(`${uid()}@hirelens.com`, {}))).status).toBe(429);

    expect((await post("verify-email/send", { email: "nobody-here@example.com" })).status).toBe(200);
    await nearly("code:ip:", 99);
    expect((await post("verify-email/send", { email: "nobody-here@example.com" })).status).toBe(200);
    const tooMany = await post("verify-email/send", { email: "nobody-here@example.com" });
    expect(tooMany.status).toBe(429);
    expect(tooMany.body.error.message).toBe("Too many code requests from this network.");
  }, T);
});

describe("sending for real (a fake mail server)", () => {
  test("the code is delivered but never stored; a failing mail server doesn't fail the signup", async () => {
    const sent: { to: string; subject: string; text: string; html: string }[] = [];
    setEmailTransport(async (mail, html) => {
      sent.push({ to: mail.to, subject: mail.subject, text: mail.text, html });
    });
    const email = `${uid()}@example.com`;
    expect((await post("signup", candidateBody(email))).status).toBe(201);
    await emailsSettled();

    expect(sent.length).toBe(1);
    const code = sent[0]!.subject.match(/\d{6}/)![0];
    expect(sent[0]!.html).toContain('alt="HireLens"');
    for (const digit of code) expect(sent[0]!.html).toContain(`>${digit}</td>`);
    const [row] = await mailsTo(email);
    expect(row).toMatchObject({ status: "sent", kind: "verification-code" });
    expect(row!.sentAt).not.toBeNull();
    expect(row!.subject + row!.text).not.toContain(code);
    expect(row!.subject).toContain("••••••");
    expect((await verify(email, code)).status).toBe(200);

    setEmailTransport(async () => {
      throw new Error("SMTP is down");
    });
    const other = `${uid()}@example.com`;
    expect((await post("signup", candidateBody(other))).status).toBe(201);
    await emailsSettled();
    expect((await mailsTo(other))[0]).toMatchObject({ status: "failed", error: "SMTP is down", sentAt: null });
  }, T);

  test("daily budget: notices stop at 400 sent, codes at 480", async () => {
    const delivered: string[] = [];
    let code = "";
    setEmailTransport(async (mail) => {
      delivered.push(mail.kind);
      if (mail.code) code = mail.code;
    });
    const filler = (count: number) =>
      prisma.emailLog.createMany({
        data: Array.from({ length: count }, () => ({ id: newId("emailLog"), to: "budget@filler.example", kind: "request-received", subject: "x", text: "x", status: "sent" as const, sentAt: new Date(), sender: "sender-1@test.example" })),
      });
    await prisma.emailLog.deleteMany({ where: { status: "sent" } });
    await filler(DAILY_NOTICE_BUDGET);

    // A company signup: its code still goes out, the "received" notices don't.
    const site = uid();
    const email = `ceo@${site}.example`;
    expect((await post("company-signup", companyBody(email, site))).status).toBe(201);
    await emailsSettled();
    expect(delivered).toEqual(["verification-code"]);
    expect((await verify(email, code)).status).toBe(200);
    await emailsSettled();
    expect(delivered).toEqual(["verification-code"]);
    const received = (await mailsTo(email)).at(-1)!;
    expect(received).toMatchObject({ kind: "request-received", status: "failed", sentAt: null });
    expect(received.error).toMatch(/daily email budget/);

    await prisma.emailLog.deleteMany({ where: { to: "budget@filler.example" } });
    await filler(DAILY_CODE_BUDGET);
    const users = await prisma.user.count();
    const refused = await post("signup", candidateBody(`${uid()}@example.com`));
    expect(refused.status).toBe(503);
    expect(refused.body.error.message).toBe("We can't send emails right now.");
    expect(await prisma.user.count()).toBe(users);
    await prisma.emailLog.deleteMany({ where: { to: "budget@filler.example" } });
  }, T);
});

describe("email template and Turnstile (no database)", () => {
  test("what a person typed is escaped; links stay on this site; no scripts or remote files", () => {
    const html = renderEmailHtml({
      kind: "request-rejected",
      audience: "recruiter",
      subject: "Decision",
      text: `Hi <b>Kiran</b>,\n\nYour request for "Loom & Co" was not approved.`,
      quote: `<img src=x onerror=alert(1)>`,
      cta: { label: "Sign up <again>", path: "//evil.example/phish" },
    });
    expect(html).toContain("Hi &lt;b&gt;Kiran&lt;/b&gt;,");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<script");
    expect(html).not.toMatch(/(src|href)="https?:\/\/(?!localhost:5173)/);
    expect(html).toContain('href="http://localhost:5173/"');
    expect(html).toContain("@keyframes");
    expect(escapeHtml(`a'b"c`)).toBe("a&#39;b&quot;c");
  });

  test("Turnstile: only Cloudflare's clear yes passes", async () => {
    const answer = (body: unknown, ok = true) => (async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 })) as unknown as typeof fetch;
    expect(await turnstilePasses("token", "1.2.3.4", "secret", answer({ success: true }))).toBe(true);
    expect(await turnstilePasses("token", "1.2.3.4", "secret", answer({ success: false }))).toBe(false);
    expect(await turnstilePasses("token", "1.2.3.4", "secret", answer({ success: "true" }))).toBe(false);
    expect(await turnstilePasses("token", "1.2.3.4", "secret", answer({ success: true }, false))).toBe(false);
    expect(await turnstilePasses("", "1.2.3.4", "secret", answer({ success: true }))).toBe(false);
    expect(await turnstilePasses(undefined, "1.2.3.4", "secret", answer({ success: true }))).toBe(false);
    // No secret configured = nobody passes.
    expect(await turnstilePasses("token", "1.2.3.4", null, answer({ success: true }))).toBe(false);
    const down = (async () => {
      throw new Error("network");
    }) as unknown as typeof fetch;
    expect(await turnstilePasses("token", "1.2.3.4", "secret", down)).toBe(false);
  });
});

describe("lookups and the expiry sweep", () => {
  test("GET /api/lookups/signup: active industries in order + the fixed lists, no session needed", async () => {
    await prisma.industry.update({ where: { id: "it-software" }, data: { active: false } });
    const res = await request(app).get("/api/lookups/signup");
    await prisma.industry.update({ where: { id: "it-software" }, data: { active: true } });
    expect(res.status).toBe(200);
    expect(res.body.industries.length).toBe(19);
    expect(res.body.industries.some((i: { id: string }) => i.id === "it-software")).toBe(false);
    const orders = res.body.industries.map((i: { order: number }) => i.order);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    expect(res.body.companySizes).toEqual(["1-10", "11-50", "51-200", "201-500", "501-1000", "1000+"]);
    expect(res.body.adminDesignations).toContain("CEO");
    expect(res.body.recruiterDesignations).toContain("Talent Acquisition");
    // The lists behind the website key: the same rows the server's own matching reads.
    expect(res.body.websiteLists.sharedHosts).toContain("sites.google.com");
    expect(res.body.websiteLists.secondLevelSuffixes).toContain("co.in");
    expect(Object.keys(res.body.websiteLists).sort()).toEqual(["secondLevelSuffixes", "sharedHosts"]);
    expect(res.body.websiteLists.sharedHosts).toEqual((await prisma.sharedHost.findMany({ orderBy: { value: "asc" } })).map((r) => r.value));
  }, T);

  test("the sweep route needs the cron secret", async () => {
    for (const header of [undefined, "Bearer wrong", `Bearer ${TEST_CRON_SECRET}x`, TEST_CRON_SECRET]) {
      const req = request(app).get("/api/internal/sweep");
      const res = await (header ? req.set("Authorization", header) : req);
      expect(res.status).toBe(404);
    }
    const ok = await request(app).get("/api/internal/sweep").set("Authorization", `Bearer ${TEST_CRON_SECRET}`);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ requests: expect.any(Number), candidates: expect.any(Number), uploads: expect.any(Number) });
    expect((await request(app).post("/api/internal/sweep").set("Authorization", `Bearer ${TEST_CRON_SECRET}`)).status).toBe(200);
  }, T);

  test("unverified signups, unreviewed requests (with their waiting recruiters) and unclaimed uploads expire", async () => {
    // 1. A candidate who never entered the code, 25 hours old.
    const stale = `${uid()}@example.com`;
    await post("signup", candidateBody(stale));
    await prisma.user.updateMany({ where: { email: stale }, data: { createdAt: past(25 * 3_600_000) } });

    // 2. A verified company nobody reviewed, with a recruiter waiting to join it.
    const site = uid();
    const ceo = `ceo@${site}.example`;
    await post("company-signup", companyBody(ceo, site));
    await verify(ceo, await latestCode(ceo));
    const joiner = `hr@${site}.example`;
    await post("recruiter-requests", recruiterBody(joiner, { name: `Loomcraft ${site}`, website: `${site}.example`, linkedInUrl: `https://www.linkedin.com/company/${site}` }));
    await verify(joiner, await latestCode(joiner));
    const ceoUser = await userOf(ceo);
    await prisma.accessRequest.updateMany({ where: { userId: ceoUser!.id }, data: { createdAt: past(6 * 24 * 3_600_000), expiresAt: past(1000) } });

    // 3. A guest upload nobody claimed, past its day.
    const key = await guestUpload("resume", mustFixture("resume", "A01_standard_one_page.pdf"), "cv.pdf", "application/pdf");
    await prisma.upload.update({ where: { key }, data: { createdAt: past(2 * 86_400_000), expiresAt: past(1000) } });
    const fresh = await guestUpload("resume", mustFixture("resume", "A01_standard_one_page.pdf"), "cv2.pdf", "application/pdf");

    const res = await request(app).get("/api/internal/sweep").set("Authorization", `Bearer ${TEST_CRON_SECRET}`);
    expect(res.status).toBe(200);
    expect(res.body.uploads).toBe(1);

    expect(await prisma.user.findFirst({ where: { email: stale } })).toMatchObject({ status: "disabled" });
    expect((await prisma.user.findFirst({ where: { email: stale } }))!.deletedAt).not.toBeNull();

    const closedCeo = await prisma.user.findUniqueOrThrow({ where: { id: ceoUser!.id } });
    expect(closedCeo.status).toBe("rejected");
    expect(closedCeo.deletedAt).not.toBeNull();
    expect((await prisma.company.findUniqueOrThrow({ where: { id: ceoUser!.companyId! } })).status).toBe("rejected");
    const requests = await prisma.accessRequest.findMany({ where: { companyId: ceoUser!.companyId! } });
    expect(requests.map((r) => r.status)).toEqual(["expired", "expired"]);
    expect((await prisma.user.findFirst({ where: { email: joiner } }))!.deletedAt).not.toBeNull();
    expect((await mailsTo(ceo)).at(-1)).toMatchObject({ kind: "request-expired", subject: "Your HireLens request has expired" });
    expect((await mailsTo(joiner)).at(-1)).toMatchObject({ kind: "request-expired", subject: "Your HireLens request was closed" });
    expect(await prisma.auditLog.count({ where: { companyId: ceoUser!.companyId!, action: "request.expired", actorId: null } })).toBe(1);

    expect(await prisma.upload.findUnique({ where: { key } })).toBeNull();
    expect(fake.keys("tmp/")).toEqual([fresh]);

    // Free again at once: the same website and email can register (no cooldown after an expiry).
    expect((await post("company-signup", companyBody(ceo, site))).status).toBe(201);
    // And an expired signup can't log in.
    expect((await postLogin(app, stale, PASSWORD)).status).toBe(401);
  }, T);

  test("a login sweeps first: an expired pending request is refused as unknown, not as 'waiting'", async () => {
    const site = uid();
    const ceo = `ceo@${site}.example`;
    await post("company-signup", companyBody(ceo, site));
    await verify(ceo, await latestCode(ceo));
    const user = await userOf(ceo);
    await prisma.accessRequest.updateMany({ where: { userId: user!.id }, data: { createdAt: past(6 * 24 * 3_600_000), expiresAt: past(1000) } });
    const res = await postLogin(app, ceo, PASSWORD);
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe("Invalid credentials.");
  }, T);
});
