// B19, D4 (audit GA-004): the candidate signup's six details — father's name,
// experience, preferred location, expected salary, work preference, photo —
// are stored, shown to the candidate and to the recruiters of a job they
// applied to, and never sent to the AI.
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { setEmailTransport } from "../src/lib/email.js";
import { aiCalls, useFakeAi } from "./helpers/ai.js";
import { clearRateLimits, loginAs, mkLoginUser, sessionCookieOf } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { mkJob, mkResume, newId } from "./helpers/factory.js";
import { mustFixture, useFakeStorage, type FakeStorage } from "./helpers/fakeStorage.js";

const app = createApp();
const T = DB_TIMEOUT;
let fake: FakeStorage;
let amit: string; // recruiter of co-1 (u-rec-1)
let sara: string; // recruiter of co-1 (u-rec-2)
let neha: string; // admin of co-1
let ritu: string; // admin of co-2
let rhea: string; // the super-admin
let n = 0;
const uid = () => `d4${Date.now().toString(36)}${n++}`;

beforeAll(async () => {
  await resetAndSeed();
  await clearRateLimits();
  amit = await loginAs(app, "amit@hirelens.com");
  sara = await loginAs(app, "sara@hirelens.com");
  neha = await loginAs(app, "neha@hirelens.com");
  ritu = await loginAs(app, "ritu@threadline.in");
  rhea = await sessionCookieOf("u-super-1");
}, T);

beforeEach(async () => {
  fake = useFakeStorage();
  setEmailTransport(null);
  useFakeAi();
  await clearRateLimits();
});

const PNG = () => mustFixture("logo", "L01_png_transparent_512.png");

/** presign → the browser's PUT → confirm, as a guest (cookie "") or signed in. */
async function upload(kind: "photo" | "resume", bytes: Uint8Array, cookie = ""): Promise<string> {
  const contentType = kind === "photo" ? "image/png" : "application/pdf";
  const fileName = kind === "photo" ? "me.png" : "cv.pdf";
  const presigned = await request(app).post("/api/uploads/presign").set("Cookie", cookie).send({ kind, fileName, contentType, size: bytes.length });
  if (presigned.status !== 200) throw new Error(`presign failed: ${presigned.status} ${JSON.stringify(presigned.body)}`);
  fake.browserPut(presigned.body.key, bytes, contentType);
  const confirmed = await request(app).post("/api/uploads/confirm").set("Cookie", cookie).send({ key: presigned.body.key, acceptWarning: true });
  if (confirmed.status !== 200) throw new Error(`confirm failed: ${confirmed.status} ${JSON.stringify(confirmed.body)}`);
  return presigned.body.key as string;
}

const signupBody = (email: string, over: object = {}) => ({
  firstName: "Neel",
  surname: "Shah",
  email,
  mobile: "9876543210",
  password: "Mine#2026",
  location: "Surat",
  skills: ["React"],
  fatherName: "Rakesh Shah",
  experienceLevel: "1-2",
  preferredLocation: "Ahmedabad",
  expectedSalary: 600000,
  workPreference: "hybrid",
  ...over,
});
const signup = (body: object) => request(app).post("/api/auth/signup").send(body);
const profileOf = (email: string) =>
  prisma.user.findFirstOrThrow({ where: { email }, orderBy: { createdAt: "desc" }, include: { profile: true } });

/** A signed-in candidate with details, applied to `jobId`. */
async function applicantWithDetails(jobId: string) {
  const user = await mkLoginUser({ name: "Asha Patel" });
  const resume = await mkResume(user.id);
  fake.browserPut(resume.key, mustFixture("resume", "A01_standard_one_page.pdf"), "application/pdf");
  const photoKey = `photos/${user.id}/${Date.now().toString(36)}${n++}.webp`;
  fake.browserPut(photoKey, PNG(), "image/webp");
  await prisma.candidateProfile.create({
    data: {
      userId: user.id,
      resumeId: resume.id,
      fatherName: "Mahesh Patel",
      experienceLevel: "y3_5",
      preferredLocation: "Pune",
      expectedSalary: 900000,
      workPreference: "onsite",
      photoKey,
    },
  });
  const application = await prisma.application.create({
    data: { id: newId("application"), jobId, candidateId: user.id, stageId: "applied", resumeId: resume.id },
  });
  return { user, photoKey, application, cookie: await sessionCookieOf(user.id) };
}

describe("at signup", () => {
  test("the six details are stored; the photo is claimed to photos/<user>/…webp and its tmp copy is gone", async () => {
    const email = `${uid()}@example.com`;
    const photoKey = await upload("photo", PNG());
    expect((await signup(signupBody(email, { photoKey }))).status).toBe(201);
    const { id, profile } = await profileOf(email);
    expect(profile).toMatchObject({
      fatherName: "Rakesh Shah",
      experienceLevel: "y1_2",
      preferredLocation: "Ahmedabad",
      expectedSalary: 600000,
      workPreference: "hybrid",
    });
    expect(profile!.photoKey).toMatch(new RegExp(`^photos/${id}/[a-z0-9]{24}\\.webp$`));
    expect(fake.keys("tmp/")).toEqual([]);
    expect(fake.keys("photos/")).toEqual([profile!.photoKey!]);
  }, T);

  test("all six are optional", async () => {
    const email = `${uid()}@example.com`;
    const bare = signupBody(email, {
      fatherName: undefined,
      experienceLevel: undefined,
      preferredLocation: undefined,
      expectedSalary: undefined,
      workPreference: undefined,
    });
    expect((await signup(bare)).status).toBe(201);
    expect((await profileOf(email)).profile).toMatchObject({ fatherName: null, expectedSalary: null, photoKey: null });
  }, T);

  test("bad values are refused with the form's message, and nothing is created", async () => {
    const cases: [object, RegExp][] = [
      [{ expectedSalary: -1 }, /negative/],
      [{ expectedSalary: 100_000_001 }, /up to ₹1,00,00,000/],
      [{ expectedSalary: 1234.5 }, /whole rupees/],
      [{ experienceLevel: "10+" }, /experience/],
      [{ workPreference: "moon" }, /how you'd like to work/],
      [{ fatherName: "x".repeat(81) }, /too long/],
    ];
    for (const [over, message] of cases) {
      const email = `${uid()}@example.com`;
      const res = await signup(signupBody(email, over));
      expect(res.status, JSON.stringify(over)).toBe(400);
      expect(res.body.error.message).toMatch(message);
      expect(await prisma.user.count({ where: { email } })).toBe(0);
    }
  }, T);

  test("an unverified signup replaced by a new one loses its photo too", async () => {
    const email = `${uid()}@example.com`;
    expect((await signup(signupBody(email, { photoKey: await upload("photo", PNG()) }))).status).toBe(201);
    const first = (await profileOf(email)).profile!.photoKey!;
    expect(fake.keys("photos/")).toEqual([first]);
    expect((await signup(signupBody(email))).status).toBe(201);
    expect(fake.keys("photos/")).toEqual([]);
  }, T);
});

describe("on the profile", () => {
  test("the candidate reads and changes them; an empty value clears one", async () => {
    const me = await mkLoginUser();
    const cookie = await sessionCookieOf(me.id);
    const base = { headline: "", location: "", phone: "", skills: [], linkedIn: "", portfolio: "" };
    const saved = await request(app)
      .patch("/api/me/profile")
      .set("Cookie", cookie)
      .send({ ...base, fatherName: "Suresh Rao", experienceLevel: "5+", preferredLocation: "Remote", expectedSalary: 1500000, workPreference: "remote" });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ fatherName: "Suresh Rao", experienceLevel: "5+", expectedSalary: 1500000, workPreference: "remote", photoKey: null });

    const cleared = await request(app).patch("/api/me/profile").set("Cookie", cookie).send({ ...base, fatherName: "", expectedSalary: null });
    expect(cleared.body).toMatchObject({ fatherName: null, expectedSalary: null, experienceLevel: "5+" });
    expect((await request(app).get("/api/me/profile").set("Cookie", cookie)).body).toMatchObject({ fatherName: null, preferredLocation: "Remote" });
  }, T);

  test("a photo is set, replaced (the old file goes) and removed", async () => {
    const me = await mkLoginUser();
    const cookie = await sessionCookieOf(me.id);
    const first = await request(app).put("/api/me/photo").set("Cookie", cookie).send({ key: await upload("photo", PNG(), cookie) });
    expect(first.status).toBe(200);
    const firstKey = first.body.photoKey as string;
    expect(firstKey).toMatch(new RegExp(`^photos/${me.id}/`));

    const second = await request(app).put("/api/me/photo").set("Cookie", cookie).send({ key: await upload("photo", PNG(), cookie) });
    expect(second.body.photoKey).not.toBe(firstKey);
    expect(fake.keys("photos/")).toEqual([second.body.photoKey]);

    const removed = await request(app).delete("/api/me/photo").set("Cookie", cookie);
    expect([removed.status, removed.body.photoKey]).toEqual([200, null]);
    expect(fake.keys("photos/")).toEqual([]);
  }, T);

  test("only a candidate (or a guest at signup) may upload a photo", async () => {
    const res = await request(app).post("/api/uploads/presign").set("Cookie", amit).send({ kind: "photo", fileName: "me.png", contentType: "image/png", size: 1000 });
    expect(res.status).toBe(403);
  }, T);
});

describe("for the recruiters of a job they applied to", () => {
  test("the panel's read: the owner and the company's admin — nobody else", async () => {
    const job = await mkJob({ title: "Details Role" });
    const { application, cookie } = await applicantWithDetails(job.id);
    const path = `/api/applications/${application.id}/candidate`;
    for (const who of [amit, neha]) {
      const res = await request(app).get(path).set("Cookie", who);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ fatherName: "Mahesh Patel", experienceLevel: "3-5", preferredLocation: "Pune", expectedSalary: 900000, workPreference: "onsite" });
    }
    for (const who of [sara, ritu]) expect((await request(app).get(path).set("Cookie", who)).status).toBe(404);
    for (const who of [cookie, rhea]) expect((await request(app).get(path).set("Cookie", who)).status).toBe(403);
    expect((await request(app).get(path)).status).toBe(401);
  }, T);

  test("the photo opens for the candidate, the owner and the admin — not a colleague, another company or the super-admin", async () => {
    const job = await mkJob({ title: "Photo Role" });
    const { photoKey, cookie } = await applicantWithDetails(job.id);
    const path = `/api/files/${photoKey}?as=json`;
    for (const who of [cookie, amit, neha]) {
      const res = await request(app).get(path).set("Cookie", who);
      expect(res.status).toBe(200);
      expect(res.body.url).toContain(photoKey);
    }
    for (const who of [sara, ritu, rhea]) expect((await request(app).get(path).set("Cookie", who)).status).toBe(403);
    expect((await request(app).get(`/api/files/photos/nobody/none.webp`).set("Cookie", amit)).status).toBe(404);
  }, T);

  test("the AI never sees them: applying sends no detail of the profile", async () => {
    const job = await mkJob({ title: "Blind Role" });
    const user = await mkLoginUser({ name: "Ravi Kumar" });
    const resume = await mkResume(user.id);
    fake.browserPut(resume.key, mustFixture("resume", "A01_standard_one_page.pdf"), "application/pdf");
    await prisma.candidateProfile.create({
      data: { userId: user.id, resumeId: resume.id, fatherName: "Gopal Kumar", preferredLocation: "Jaipurgarh", expectedSalary: 777777 },
    });
    const res = await request(app).post("/api/applications").set("Cookie", await sessionCookieOf(user.id)).send({ jobId: job.id });
    expect(res.status).toBe(201);
    expect(aiCalls.length).toBeGreaterThan(0);
    const sent = JSON.stringify(aiCalls.map((c) => c.body));
    for (const detail of ["Gopal", "Jaipurgarh", "777777"]) expect(sent).not.toContain(detail);
  }, T);
});
