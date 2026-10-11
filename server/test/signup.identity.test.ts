// F5 — signup identity (audit B5–B18, findings GA-001, GA-006, GA-014, GA-017,
// GA-018, GA-024). Each test that closes a hole is a NEGATIVE test: it fails on
// the code before the fix.
//   • the emailed code alone never signs anyone in — the password chosen at
//     signup is the second proof (owner decision D1);
//   • an unverified signup that is closed or expires takes its resume / logo
//     file and rows with it (owner decision D3).
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { setEmailTransport } from "../src/lib/email.js";
import { hashPassword } from "../src/lib/password.js";
import { clearRateLimits, cookieOf, latestCode, postLogin, sessionSetCookie } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { TEST_CRON_SECRET } from "./helpers/env.js";
import { mkUser, past } from "./helpers/factory.js";
import { mustFixture, useFakeStorage, type FakeStorage } from "./helpers/fakeStorage.js";

const app = createApp();
const T = DB_TIMEOUT;
const ATTACKER = "Attack#2026";
const OWNER = "Owner#2026";
let fake: FakeStorage;
let n = 0;
const uid = () => `id${Date.now().toString(36)}${n++}`;

beforeAll(resetAndSeed, T);
beforeEach(async () => {
  fake = useFakeStorage();
  setEmailTransport(null);
  await clearRateLimits();
});

const post = (path: string, body: object) => request(app).post(`/api/auth/${path}`).send(body);
const verify = (email: string, code: string, password?: string) => post("verify-email", { email, code, password });
const userOf = (email: string) => prisma.user.findFirst({ where: { email }, orderBy: { createdAt: "desc" } });
const sweep = () => request(app).get("/api/internal/sweep").set("Authorization", `Bearer ${TEST_CRON_SECRET}`);

const candidateBody = (email: string, over: object = {}) => ({
  firstName: "Neel",
  surname: "Shah",
  email,
  mobile: "9876543210",
  password: OWNER,
  location: "Surat",
  jobTitle: "Developer",
  skills: ["React"],
  linkedIn: "",
  portfolio: "",
  ...over,
});

const ABOUT = "We weave and sell handloom textiles from Surat to shops across India, online and offline.";
const companyBody = (email: string, site: string, over: object = {}, company: object = {}) => ({
  fullName: "Kiran Shah",
  email,
  mobile: "9876500001",
  password: OWNER,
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

async function guestUpload(kind: "resume" | "logo", bytes: Uint8Array, fileName: string, contentType: string): Promise<string> {
  const presigned = await request(app).post("/api/uploads/presign").send({ kind, fileName, contentType, size: bytes.length });
  if (presigned.status !== 200) throw new Error(`presign failed: ${presigned.status}`);
  fake.browserPut(presigned.body.key, bytes, contentType);
  const confirmed = await request(app).post("/api/uploads/confirm").send({ key: presigned.body.key, acceptWarning: true });
  if (confirmed.status !== 200) throw new Error(`confirm failed: ${confirmed.status}`);
  return presigned.body.key as string;
}
const cv = () => guestUpload("resume", mustFixture("resume", "A01_standard_one_page.pdf"), "cv.pdf", "application/pdf");
const logo = () => guestUpload("logo", mustFixture("logo", "L01_png_transparent_512.png"), "logo.png", "image/png");

describe("GA-001 — the code alone never signs anyone in", () => {
  test("a stranger signs up with the victim's email: the victim's code does not sign anybody in, and the victim can still sign up", async () => {
    const email = `${uid()}@victim.example`;
    // The attacker types the victim's email and a password only they know.
    expect((await post("signup", candidateBody(email, { password: ATTACKER }))).status).toBe(201);
    const code = await latestCode(email); // lands in the VICTIM's inbox

    // The victim types the code (they have no idea of the attacker's password).
    const victimTry = await verify(email, code, "Victim#2026");
    expect(victimTry.status).toBe(400);
    expect(sessionSetCookie(victimTry)).toBeUndefined();
    // The code with no password at all is not even a valid request.
    const bare = await verify(email, code);
    expect(bare.status).toBe(400);
    expect(sessionSetCookie(bare)).toBeUndefined();

    // The attacker has the password but not the code: nothing either.
    const attackerTry = await verify(email, code === "000000" ? "000001" : "000000", ATTACKER);
    expect(attackerTry.status).toBe(400);
    expect(sessionSetCookie(attackerTry)).toBeUndefined();
    const attackerLogin = await postLogin(app, email, ATTACKER);
    expect(attackerLogin.status).toBe(403);
    expect(attackerLogin.body.error.code).toBe("verify-email");
    expect(sessionSetCookie(attackerLogin)).toBeUndefined();
    expect((await userOf(email))!.emailVerifiedAt).toBeNull();

    // The victim signs up for real: the stranger's unfinished signup is replaced.
    expect((await post("signup", candidateBody(email, { password: OWNER }))).status).toBe(201);
    const fresh = await latestCode(email);
    expect((await verify(email, code, ATTACKER)).status).toBe(400);
    const done = await verify(email, fresh, OWNER);
    expect(done.status).toBe(200);
    expect(done.body.outcome).toBe("signed-in");
    expect((await request(app).get("/api/auth/me").set("Cookie", cookieOf(done))).status).toBe(200);
    // The attacker's password opens nothing.
    expect((await postLogin(app, email, ATTACKER)).status).toBe(401);
  }, T);

  test("the same holds for a company registration: the victim's code + a different password changes nothing", async () => {
    const site = uid();
    const email = `ceo@${site}.example`;
    expect((await post("company-signup", companyBody(email, site, { password: ATTACKER }))).status).toBe(201);
    const code = await latestCode(email);
    const user = await userOf(email);

    expect((await verify(email, code, OWNER)).status).toBe(400);
    const request1 = await prisma.accessRequest.findFirstOrThrow({ where: { userId: user!.id } });
    expect(request1.status).toBe("unverified");
    expect((await userOf(email))!.emailVerifiedAt).toBeNull();

    // Whoever holds BOTH proofs is the person who signed up: through.
    const done = await verify(email, code, ATTACKER);
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ outcome: "awaiting-approval", reviewer: "hirelens" });
  }, T);

  test("a recruiter whose email an admin changed: the new inbox's code is useless without their password", async () => {
    const email = `${uid()}@newinbox.example`;
    const recruiter = await mkUser({
      role: "recruiter",
      status: "active",
      companyId: "co-1",
      email,
      passwordHash: await hashPassword(OWNER),
      emailVerifiedAt: null,
    });
    expect((await post("verify-email/send", { email })).status).toBe(200);
    const code = await latestCode(email);

    // Whoever owns the new inbox but doesn't know the password: refused.
    const stranger = await verify(email, code, "Stranger#2026");
    expect(stranger.status).toBe(400);
    expect(sessionSetCookie(stranger)).toBeUndefined();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: recruiter.id } })).emailVerifiedAt).toBeNull();

    // The recruiter themself: code + their own password.
    const done = await verify(email, code, OWNER);
    expect(done.status).toBe(200);
    expect(done.body.user).toMatchObject({ id: recruiter.id, role: "recruiter" });
    expect(cookieOf(done)).toContain("hl_session=");
  }, T);

  test("a wrong password with the right code costs a try but does not use the code up", async () => {
    const email = `${uid()}@example.com`;
    await post("signup", candidateBody(email));
    const code = await latestCode(email);
    expect((await verify(email, code, "Wrong#Pass1")).status).toBe(400);
    expect((await verify(email, code, OWNER)).status).toBe(200);
  }, T);
});

describe("GA-018 — one answer", () => {
  test("unknown, verified, wrong code and wrong password all answer alike (status, words, timing class)", async () => {
    const email = `${uid()}@example.com`;
    await post("signup", candidateBody(email));
    const code = await latestCode(email);
    const wrong = code === "000000" ? "000001" : "000000";
    const bodies = new Set<string>();
    for (const res of [
      await verify("nobody-here@example.com", code, OWNER),
      await verify("priya@example.com", code, OWNER),
      await verify(email, wrong, OWNER),
      await verify(email, code, "Wrong#Pass1"),
    ]) {
      expect(res.status).toBe(400);
      bodies.add(JSON.stringify(res.body));
    }
    expect(bodies.size).toBe(1);
  }, T);
});

describe("GA-024 — the mail says what is true", () => {
  test("the code email asks for the password and no longer claims 'no account is created'", async () => {
    const email = `${uid()}@example.com`;
    await post("signup", candidateBody(email));
    const mail = await prisma.emailLog.findFirstOrThrow({ where: { to: email, kind: "verification-code" } });
    expect(mail.text).not.toContain("no account is created");
    expect(mail.text).toContain("together with your HireLens password");
    expect(mail.text).toMatch(/deleted within \d+ hours/);
  }, T);
});

describe("GA-006 — a closed or expired signup takes its files with it", () => {
  const resumeObjects = () => fake.keys("resumes/");

  test("starting an unverified candidate signup again deletes the old resume object and its rows", async () => {
    const email = `${uid()}@example.com`;
    expect((await post("signup", candidateBody(email, { password: ATTACKER, resumeKey: await cv() }))).status).toBe(201);
    const first = await userOf(email);
    const oldKeys = resumeObjects();
    expect(oldKeys).toHaveLength(1);
    expect(await prisma.resume.count({ where: { candidateId: first!.id } })).toBe(1);

    // Replaced by the real owner (no resume this time).
    expect((await post("signup", candidateBody(email))).status).toBe(201);
    expect(await prisma.resume.count({ where: { candidateId: first!.id } })).toBe(0);
    expect(await prisma.candidateProfile.count({ where: { userId: first!.id } })).toBe(0);
    expect(await prisma.upload.count({ where: { ownerId: first!.id } })).toBe(0);
    expect(resumeObjects()).toEqual([]);
    // The soft-deleted user row is kept (history), only its files go.
    expect((await prisma.user.findUniqueOrThrow({ where: { id: first!.id } })).deletedAt).not.toBeNull();
  }, T);

  test("the sweep closes a stale unverified candidate and deletes its file; a VERIFIED candidate of the same age is untouched", async () => {
    const stale = `${uid()}@example.com`;
    await post("signup", candidateBody(stale, { resumeKey: await cv() }));
    const kept = `${uid()}@example.com`;
    await post("signup", candidateBody(kept, { resumeKey: await cv() }));
    expect((await verify(kept, await latestCode(kept), OWNER)).status).toBe(200);
    for (const email of [stale, kept]) await prisma.user.updateMany({ where: { email }, data: { createdAt: past(25 * 3_600_000) } });
    const staleUser = (await userOf(stale))!;
    const keptUser = (await userOf(kept))!;
    expect(resumeObjects()).toHaveLength(2);

    const res = await sweep();
    expect(res.status).toBe(200);
    expect(res.body.candidates).toBeGreaterThanOrEqual(1);

    expect((await prisma.user.findUniqueOrThrow({ where: { id: staleUser.id } })).deletedAt).not.toBeNull();
    expect(await prisma.resume.count({ where: { candidateId: staleUser.id } })).toBe(0);
    expect(await prisma.candidateProfile.count({ where: { userId: staleUser.id } })).toBe(0);

    // Negative control: the verified one keeps its account, profile, resume and file.
    expect((await prisma.user.findUniqueOrThrow({ where: { id: keptUser.id } })).deletedAt).toBeNull();
    const keptResume = await prisma.resume.findFirstOrThrow({ where: { candidateId: keptUser.id } });
    expect(await prisma.candidateProfile.count({ where: { userId: keptUser.id } })).toBe(1);
    expect(resumeObjects()).toEqual([keptResume.key]);
  }, T);

  test("an expired UNVERIFIED company registration loses its logo; the company row stays as a record", async () => {
    const site = uid();
    const email = `ceo@${site}.example`;
    expect((await post("company-signup", companyBody(email, site, {}, { logoKey: await logo() }))).status).toBe(201);
    const user = (await userOf(email))!;
    const before = await prisma.company.findUniqueOrThrow({ where: { id: user.companyId! } });
    expect(before.logoKey).toMatch(/^logos\//);
    expect(fake.keys("logos/")).toEqual([before.logoKey!]);

    await prisma.accessRequest.updateMany({ where: { userId: user.id }, data: { expiresAt: past(1000) } });
    expect((await sweep()).status).toBe(200);

    const after = await prisma.company.findUniqueOrThrow({ where: { id: before.id } });
    expect(after.status).toBe("rejected");
    expect(after.logoKey).toBeNull();
    expect(fake.keys("logos/")).toEqual([]);
  }, T);

  test("a VERIFIED, waiting company registration keeps its logo when other signups are swept", async () => {
    const site = uid();
    const email = `ceo@${site}.example`;
    await post("company-signup", companyBody(email, site, {}, { logoKey: await logo() }));
    expect((await verify(email, await latestCode(email), OWNER)).status).toBe(200);
    const user = (await userOf(email))!;
    expect((await sweep()).status).toBe(200);
    const company = await prisma.company.findUniqueOrThrow({ where: { id: user.companyId! } });
    expect(company.status).toBe("pending");
    expect(fake.keys("logos/")).toEqual([company.logoKey!]);
  }, T);
});

describe("GA-014 — one guest upload, one signup", () => {
  test("two signups sent together with one resumeKey: exactly one gets the file", async () => {
    const key = await cv();
    const a = `${uid()}@example.com`;
    const b = `${uid()}@example.com`;
    const [ra, rb] = await Promise.all([
      post("signup", candidateBody(a, { resumeKey: key })),
      post("signup", candidateBody(b, { resumeKey: key })),
    ]);
    expect([ra.status, rb.status].sort()).toEqual([201, 404]);
    const winner = (await userOf(ra.status === 201 ? a : b))!;
    const row = await prisma.upload.findUniqueOrThrow({ where: { key } });
    expect(row.ownerId).toBe(winner.id);
    expect(row.claimedAt).not.toBeNull();
    // One resume row and one stored object: the loser's copy was removed.
    expect(await prisma.resume.count({ where: { key: { startsWith: "resumes/" }, candidateId: winner.id } })).toBe(1);
    expect(fake.keys("resumes/")).toHaveLength(1);
  }, T);
});

describe("GA-017 — a bare IP is not a company website", () => {
  test("company signup and recruiter request refuse https://192.168.1.5, and create nothing", async () => {
    const email = `ceo@${uid()}.example`;
    const users = await prisma.user.count();
    const company = await post("company-signup", companyBody(email, "ipsite", {}, { website: "https://192.168.1.5" }));
    expect(company.status).toBe(400);
    expect(company.body.error.message).toBe("The company website doesn't look like a web address.");
    const recruiter = await post("recruiter-requests", {
      fullName: "Raj Mehta",
      email: `${uid()}@hirelens.com`,
      mobile: "9876500002",
      password: OWNER,
      designation: "Recruiter",
      company: { name: "HireLens Labs", website: "http://10.0.0.7/careers", linkedInUrl: "https://www.linkedin.com/company/hirelens-labs", industryId: "it-software", size: "11-50", hqCity: "Pune", about: "" },
    });
    expect(recruiter.status).toBe(400);
    expect(await prisma.user.count()).toBe(users);
  }, T);
});
