// B11 — applications, moves and evaluations:
//   /api/applications (apply, the candidate's own, moves, decline, withdraw),
//   /api/jobs/:id/applications (the board), /api/evaluations.
// Ported from the scenarios of client/src/lib/api/applications.test.ts, plus
// what only the server can prove: who may read a board and move a card, the
// company scope, a card moved meanwhile, the daily limit, and that nothing
// private ever reaches a candidate.
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { buildPipeline, FINAL_STAGE_ID } from "@shared/pipeline.js";
import type { Application, Evaluation, Job } from "@shared/types/index.js";
import { APPLICATIONS_PER_DAY, REJECTION_REASON_MAX } from "@shared/validation/jobs.js";
import { createApp } from "../src/app.js";
import { refund } from "../src/lib/rateLimit.js";
import { clearRateLimits, loginAs, mkLoginUser, sessionCookieOf } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { mkResume, newId } from "./helpers/factory.js";
import { mustFixture, useFakeStorage, type FakeStorage } from "./helpers/fakeStorage.js";

const app = createApp();
const T = DB_TIMEOUT;
let fake: FakeStorage;
let neha: string; // admin of co-1
let ritu: string; // admin of co-2
let amit: string; // recruiter of co-1 (u-rec-1)
let sara: string; // recruiter of co-1 (u-rec-2)

beforeAll(async () => {
  await resetAndSeed();
  await clearRateLimits();
  fake = useFakeStorage();
  neha = await loginAs(app, "neha@hirelens.com");
  ritu = await loginAs(app, "ritu@threadline.in");
  amit = await loginAs(app, "amit@hirelens.com");
  sara = await loginAs(app, "sara@hirelens.com");
}, T);

beforeEach(clearRateLimits);

type Method = "get" | "post" | "patch" | "delete";
const call = (method: Method, path: string, cookie?: string, body: object = {}) => {
  const req = request(app)[method](path).set("Cookie", cookie ?? "");
  return method === "get" || method === "delete" ? req : req.send(body);
};
const get = (path: string, cookie?: string) => call("get", path, cookie);
const post = (path: string, cookie?: string, body: object = {}) => call("post", path, cookie, body);
const patch = (path: string, cookie?: string, body: object = {}) => call("patch", path, cookie, body);
const message = (res: request.Response) => (res.body as { error: { message: string } }).error.message;

const STAGES_A = ["Applied", "Exam", "Selected"];
const STAGES_B = ["Applied", "Technical Interview", "Coding Round", "HR Interview", "Selected"];
async function createJob(title: string, stages = STAGES_A, vacancies = 2, cookie = amit): Promise<Job> {
  const res = await post("/api/jobs", cookie, {
    title,
    description: "A role described in more than forty characters, for the tests.",
    responsibilities: [],
    requirements: ["TypeScript", "React"],
    location: "Remote (India)",
    type: "full-time",
    salaryMin: null,
    salaryMax: null,
    vacancies,
    pipeline: buildPipeline(stages),
    status: "published",
  });
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as Job;
}
const stageId = (job: Job, name: string) => job.pipeline.find((s) => s.name === name)!.id;

interface Person {
  id: string;
  name: string;
  cookie: string;
}
/** A candidate with a resume on their profile, signed in. */
async function mkCandidate(name = "Test Candidate", withResume = true): Promise<Person> {
  const user = await mkLoginUser({ name });
  if (withResume) {
    const resume = await mkResume(user.id);
    // The AI reads the stored file at apply (B13).
    fake.browserPut(resume.key, mustFixture("resume", "A01_standard_one_page.pdf"), "application/pdf");
    await prisma.candidateProfile.create({ data: { userId: user.id, resumeId: resume.id, headline: "React developer", skills: ["React", "TypeScript"] } });
  }
  return { id: user.id, name, cookie: await sessionCookieOf(user.id) };
}
async function apply(job: Job, person?: Person): Promise<{ app: Application; who: Person }> {
  const who = person ?? (await mkCandidate());
  const res = await post("/api/applications", who.cookie, { jobId: job.id });
  if (res.status !== 201) throw new Error(`apply failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { app: res.body as Application, who };
}
const move = (id: string, stage: string, cookie = amit, extra: object = {}) => patch(`/api/applications/${id}/stage`, cookie, { stageId: stage, ...extra });
async function advance(id: string, job: Job, names: string[]) {
  for (const name of names) {
    const res = await move(id, stageId(job, name));
    if (res.status !== 200) throw new Error(`move to ${name} failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
}
const board = async (job: Job, cookie = amit) => (await get(`/api/jobs/${job.id}/applications`, cookie)).body as Application[];
const notesOf = (userId: string, jobId: string) =>
  prisma.notification.findMany({ where: { userId, jobId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
const PRIVATE = ["matchScore", "matchFeedback", "latestScore", "aiSummary", "aiStrengths", "aiGaps", "skills"];
function expectNoPrivate(body: unknown) {
  const text = JSON.stringify(body);
  for (const key of PRIVATE) expect(text.includes(`"${key}"`)).toBe(false);
}

// ==================================================================== apply ===
describe("POST /api/applications", () => {
  test("normal: applies with the profile's resume; the match score is stored once and hidden from the candidate", async () => {
    const a = await createJob("Apply A");
    const { app: mine, who } = await apply(a);
    expect(mine.stage).toMatchObject({ name: "Applied", kind: "applied", total: 3 });
    expect(mine.candidateName).toBe(who.name);
    expect(mine.timeline.map((e) => e.label)).toEqual(["Application submitted"]);
    expectNoPrivate(mine);

    const card = (await board(a))[0]!;
    expect(card.id).toBe(mine.id);
    expect(typeof card.matchScore).toBe("number");
    expect(card.matchFeedback!.length).toBeGreaterThan(0);
    expect(card.resume!.fileName).toBe("resume.pdf");

    // UML 3.2.3: the candidate and the job's recruiter are told.
    expect((await notesOf(who.id, a.id))[0]!.message).toContain("was received");
    const owner = (await notesOf("u-rec-1", a.id))[0]!;
    expect([owner.kind, owner.href]).toEqual(["new_applicant", `/recruiter/jobs/${a.id}/board`]);
    expect(await notesOf("u-rec-2", a.id)).toHaveLength(0);
  }, T);

  test("normal: the profile at apply time is stored whole; a later profile edit never changes it; the board gets the skills, the candidate nothing", async () => {
    const a = await createJob("Apply snapshot");
    const who = await mkCandidate("Snap Shot");
    await prisma.user.update({ where: { id: who.id }, data: { phone: "9876543210" } });
    await prisma.candidateProfile.update({
      where: { userId: who.id },
      data: {
        location: "Pune",
        linkedIn: "https://linkedin.com/in/snap",
        portfolio: "https://snap.dev",
        fatherName: "Ramesh",
        experienceLevel: "y3_5",
        preferredLocation: "Bengaluru",
        expectedSalary: 1200000,
        workPreference: "hybrid",
      },
    });
    const { app: mine } = await apply(a, who);
    expectNoPrivate(mine);

    const stored = await prisma.application.findUniqueOrThrow({ where: { id: mine.id } });
    expect(stored.profileAtApply).toEqual({
      v: 1,
      asOf: "apply",
      skills: ["React", "TypeScript"],
      headline: "React developer",
      location: "Pune",
      phone: "9876543210",
      linkedIn: "https://linkedin.com/in/snap",
      portfolio: "https://snap.dev",
      fatherName: "Ramesh",
      experienceLevel: "3-5",
      preferredLocation: "Bengaluru",
      expectedSalary: 1200000,
      workPreference: "hybrid",
      photoKey: null,
    });

    // The candidate edits the profile afterwards: the stored copy and the board's skills stay.
    await prisma.candidateProfile.update({ where: { userId: who.id }, data: { skills: ["Go"], headline: "Gopher" } });
    expect((await board(a))[0]!.skills).toEqual(["React", "TypeScript"]);
    expect((await prisma.application.findUniqueOrThrow({ where: { id: mine.id } })).profileAtApply).toMatchObject({ headline: "React developer" });
  }, T);

  test("normal: who applies comes from the session — an id in the body is ignored", async () => {
    const a = await createJob("Apply body");
    const who = await mkCandidate("Real Person");
    const res = await post("/api/applications", who.cookie, { jobId: a.id, candidateId: "u-cand-1", candidateName: "Somebody Else" });
    expect(res.status).toBe(201);
    expect((res.body as Application).candidateId).toBe(who.id);
    expect((res.body as Application).candidateName).toBe("Real Person");
  }, T);

  test("edge: one application per job for good, and only to a published job of an active company", async () => {
    const a = await createJob("Apply once");
    const { app: mine, who } = await apply(a);
    const twice = await post("/api/applications", who.cookie, { jobId: a.id });
    expect(twice.status).toBe(409);
    expect(message(twice)).toBe("You have already applied to this job.");
    // Not after a withdrawal either (owner decision 2026-10-03).
    expect((await patch(`/api/applications/${mine.id}/withdraw`, who.cookie)).status).toBe(200);
    expect((await post("/api/applications", who.cookie, { jobId: a.id })).status).toBe(409);

    const other = await mkCandidate();
    await patch(`/api/jobs/${a.id}/close-request`, amit);
    const closing = await post("/api/applications", other.cookie, { jobId: a.id });
    expect(closing.status).toBe(409);
    expect(message(closing)).toMatch(/no longer accepting/);
    for (const id of ["job-6", "job-7", "job-nope"]) expect((await post("/api/applications", other.cookie, { jobId: id })).status).toBe(409);

    await prisma.company.update({ where: { id: "co-2" }, data: { status: "disabled", disabledAt: new Date() } });
    try {
      expect((await post("/api/applications", other.cookie, { jobId: "job-9" })).status).toBe(409);
    } finally {
      await prisma.company.update({ where: { id: "co-2" }, data: { status: "active", disabledAt: null } });
    }
  }, T);

  test("RBAC: only a candidate applies", async () => {
    const a = await createJob("Apply roles");
    expect((await post("/api/applications", undefined, { jobId: a.id })).status).toBe(401);
    for (const cookie of [amit, neha]) expect((await post("/api/applications", cookie, { jobId: a.id })).status).toBe(403);
  }, T);

  test("normal: a candidate without a profile resume must attach one; an uploaded file is used for this application", async () => {
    const a = await createJob("Apply upload");
    const who = await mkCandidate("No Resume Yet", false);
    const none = await post("/api/applications", who.cookie, { jobId: a.id });
    expect(none.status).toBe(400);
    expect(message(none)).toBe("Attach your resume to continue.");

    const key = `tmp/${newId("resume").replace(/[^a-z0-9]/g, "")}${"0".repeat(12)}`;
    fake.browserPut(key, new Uint8Array(4000));
    await prisma.upload.create({
      data: {
        key,
        kind: "resume",
        contentType: "application/pdf",
        sizeBytes: 4000,
        fileName: "fresh-cv.pdf",
        sha256: "a".repeat(64),
        ownerId: who.id,
        confirmedAt: new Date(),
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    const res = await post("/api/applications", who.cookie, { jobId: a.id, resumeKey: key });
    expect(res.status).toBe(201);
    const resume = (res.body as Application).resume!;
    expect(resume.fileName).toBe("fresh-cv.pdf");
    expect(resume.key.startsWith(`resumes/${who.id}/`)).toBe(true);
    // The upload is claimed, its tmp object is gone, and the file is in its final place.
    expect((await prisma.upload.findUniqueOrThrow({ where: { key } })).claimedAt).toBeTruthy();
    expect(fake.keys("tmp/")).not.toContain(key);
    expect(fake.keys("resumes/")).toContain(resume.key);
    // The profile had no resume, so this one becomes it.
    const profile = await prisma.candidateProfile.findUniqueOrThrow({ where: { userId: who.id }, include: { resume: true } });
    expect(profile.resume!.key).toBe(resume.key);
    // Somebody else's upload key is refused.
    const thief = await mkCandidate();
    const b = await createJob("Apply upload 2");
    expect((await post("/api/applications", thief.cookie, { jobId: b.id, resumeKey: key })).status).toBe(404);
  }, T);

  test("edge: an uploaded resume doesn't replace the one on the profile", async () => {
    const a = await createJob("Apply other resume");
    const who = await mkCandidate();
    const before = await prisma.candidateProfile.findUniqueOrThrow({ where: { userId: who.id } });
    const key = `tmp/${newId("resume").replace(/[^a-z0-9]/g, "")}${"0".repeat(12)}`;
    fake.browserPut(key, new Uint8Array(5000));
    await prisma.upload.create({
      data: { key, kind: "resume", contentType: "application/pdf", sizeBytes: 5000, fileName: "tailored.pdf", sha256: "b".repeat(64), ownerId: who.id, confirmedAt: new Date(), expiresAt: new Date(Date.now() + 3_600_000) },
    });
    const res = await post("/api/applications", who.cookie, { jobId: a.id, resumeKey: key });
    expect((res.body as Application).resume!.fileName).toBe("tailored.pdf");
    expect((await prisma.candidateProfile.findUniqueOrThrow({ where: { userId: who.id } })).resumeId).toBe(before.resumeId);
  }, T);

  test("race (audit GB-009): one upload sent to two jobs at once is used once", async () => {
    const a = await createJob("Upload race A");
    const b = await createJob("Upload race B");
    const who = await mkCandidate();
    const key = `tmp/${newId("resume").replace(/[^a-z0-9]/g, "")}${"1".repeat(12)}`;
    fake.browserPut(key, new Uint8Array(4500));
    await prisma.upload.create({
      data: { key, kind: "resume", contentType: "application/pdf", sizeBytes: 4500, fileName: "once.pdf", sha256: "c".repeat(64), ownerId: who.id, confirmedAt: new Date(), expiresAt: new Date(Date.now() + 3_600_000) },
    });
    const results = await Promise.all([a, b].map((job) => post("/api/applications", who.cookie, { jobId: job.id, resumeKey: key })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 404]);
    expect(await prisma.resume.count({ where: { candidateId: who.id, fileName: "once.pdf" } })).toBe(1);
  }, T);

  test(`edge: at most ${APPLICATIONS_PER_DAY} applications a day`, async () => {
    const who = await mkCandidate();
    // Nine already sent today.
    await prisma.rateLimit.create({ data: { key: `apply:user:${who.id}`, count: APPLICATIONS_PER_DAY - 1, windowStart: new Date() } });
    const tenth = await createJob("Apply limit 10");
    expect((await post("/api/applications", who.cookie, { jobId: tenth.id })).status).toBe(201);
    const eleventh = await createJob("Apply limit 11");
    const res = await post("/api/applications", who.cookie, { jobId: eleventh.id });
    expect(res.status).toBe(429);
    expect(message(res)).toContain(`${APPLICATIONS_PER_DAY} applications`);
    expect(res.headers["retry-after"]).toBeDefined();
    expect(await prisma.application.count({ where: { candidateId: who.id, jobId: eleventh.id } })).toBe(0);
  }, T);

  test("edge: an application that didn't go through doesn't use up one of the day's", async () => {
    const who = await mkCandidate();
    const key = `apply:user:${who.id}`;
    const used = async () => (await prisma.rateLimit.findUnique({ where: { key } }))?.count ?? 0;
    // Two submits at the same moment: one is saved, and only that one counts.
    const a = await createJob("Apply refund");
    const both = await Promise.all([0, 1].map(() => post("/api/applications", who.cookie, { jobId: a.id })));
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await used()).toBe(1);

    // Giving a use back: one less — and a use that had just locked the day unlocks it.
    const rule = { limit: APPLICATIONS_PER_DAY, windowMs: 86_400_000, lockMs: 86_400_000 };
    await prisma.rateLimit.update({ where: { key }, data: { count: 3 } });
    await refund(key, rule);
    expect(await used()).toBe(2);
    await prisma.rateLimit.update({ where: { key }, data: { count: 0, lockedUntil: new Date(Date.now() + 86_400_000) } });
    await refund(key, rule);
    const row = await prisma.rateLimit.findUniqueOrThrow({ where: { key } });
    expect(row.count).toBe(APPLICATIONS_PER_DAY - 1);
    expect(row.lockedUntil).toBeNull();
    const next = await createJob("Apply after refund");
    expect((await post("/api/applications", who.cookie, { jobId: next.id })).status).toBe(201);
  }, T);
});

// ==================================================================== board ===
describe("GET /api/jobs/:id/applications — the board", () => {
  test("normal: each job's applications only use that job's stages", async () => {
    const a = await createJob("Board A");
    const b = await createJob("Board B", STAGES_B, 5);
    await apply(a);
    await apply(a);
    for (let i = 0; i < 3; i++) await apply(b);
    const boardA = await board(a);
    const boardB = await board(b);
    expect([boardA.length, boardB.length]).toEqual([2, 3]);
    expect(boardA.every((x) => x.jobId === a.id)).toBe(true);
    expect(boardA[0]!.stage).toMatchObject({ name: "Applied", kind: "applied", total: 3 });
    expect(boardB[0]!.stage).toMatchObject({ name: "Applied", kind: "applied", total: 5 });
  }, T);

  test("RBAC: the owner and the company's admin read it — a colleague, another company and a candidate don't", async () => {
    const a = await createJob("Board roles");
    const { who } = await apply(a);
    expect((await get(`/api/jobs/${a.id}/applications`, amit)).status).toBe(200);
    expect((await get(`/api/jobs/${a.id}/applications`, neha)).status).toBe(200);
    for (const cookie of [sara, ritu]) {
      const res = await get(`/api/jobs/${a.id}/applications`, cookie);
      expect(res.status).toBe(404);
      expect(message(res)).toBe("We couldn't find that job's pipeline.");
    }
    expect((await get(`/api/jobs/${a.id}/applications`, who.cookie)).status).toBe(403);
    expect((await get(`/api/jobs/${a.id}/applications`)).status).toBe(401);
    // The recruiter's dashboard list holds only their own jobs' applications.
    const mine = (await get("/api/applications", amit)).body as Application[];
    const ownJobs = new Set((await prisma.job.findMany({ where: { postedByRecruiterId: "u-rec-1" } })).map((j) => j.id));
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((x) => ownJobs.has(x.jobId))).toBe(true);
  }, T);
});

// ==================================================================== moves ===
describe("PATCH /api/applications/:id/stage", () => {
  test("normal: a move changes only that application, adds a timeline row and tells the candidate", async () => {
    const b = await createJob("Move B", STAGES_B, 5);
    const first = await apply(b);
    const second = await apply(b);
    const res = await move(first.app.id, stageId(b, "Technical Interview"));
    expect(res.status).toBe(200);
    expect((res.body as Application).stage.name).toBe("Technical Interview");
    expect((res.body as Application).timeline.at(-1)!.label).toBe("Moved to Technical Interview");
    const cards = await board(b);
    expect(cards.find((x) => x.id === first.app.id)!.stage.name).toBe("Technical Interview");
    expect(cards.find((x) => x.id === second.app.id)!.stage.name).toBe("Applied");
    expect((await notesOf(first.who.id, b.id))[0]!.message).toContain("moved to Technical Interview");
    // One step back is a move too.
    expect((await move(first.app.id, "applied")).status).toBe(200);
    // S-027: a move to an earlier stage says "moved back".
    expect((await notesOf(first.who.id, b.id))[0]!.message).toContain("moved back to Applied");
  }, T);

  test("edge: invalid moves are refused with the board's own reasons", async () => {
    const a = await createJob("Move rules A");
    const b = await createJob("Move rules B", STAGES_B, 5);
    const { app: card } = await apply(b);
    const skip = await move(card.id, stageId(b, "Coding Round"));
    expect(skip.status).toBe(400);
    expect(message(skip)).toMatch(/one stage at a time/);
    expect(message(await move(card.id, stageId(a, "Exam")))).toMatch(/isn't part of this job/);
    expect(message(await move(card.id, "withdrawn"))).toMatch(/Only the candidate/);
    expect(message(await move(card.id, "declined"))).toMatch(/final stage can decline/);
    expect(message(await move(card.id, "applied"))).toMatch(/already in that stage/);
    expect((await move("app-nope", "rejected")).status).toBe(404);
  }, T);

  test("normal: rejecting is final and tells the candidate", async () => {
    const a = await createJob("Move reject");
    const { app: card, who } = await apply(a);
    const res = await move(card.id, "rejected");
    expect((res.body as Application).stage.kind).toBe("rejected");
    expect((res.body as Application).rejectionReason).toBe("Not selected for this role.");
    expect(message(await move(card.id, stageId(a, "Exam")))).toMatch(/final/);
    expect((await notesOf(who.id, a.id))[0]!.message).toContain("not taken forward");
  }, T);

  test("normal: the recruiter's own reason is kept, cut to its limit, and read by the candidate and the admin", async () => {
    const a = await createJob("Move reject reason");
    const { app: card, who } = await apply(a);
    const res = await move(card.id, "rejected", amit, { reason: "  The role needs more backend experience.  " });
    expect((res.body as Application).rejectionReason).toBe("The role needs more backend experience.");
    const mine = (await get(`/api/applications/${card.id}`, who.cookie)).body as Application;
    expect(mine.rejectionReason).toBe("The role needs more backend experience.");
    expect((await board(a, neha)).find((x) => x.id === card.id)!.rejectionReason).toBe("The role needs more backend experience.");

    // Spaces only → the standard message; too long → cut.
    const { app: blank } = await apply(a);
    expect(((await move(blank.id, "rejected", amit, { reason: "   " })).body as Application).rejectionReason).toBe("Not selected for this role.");
    const { app: long } = await apply(a);
    const cut = (await move(long.id, "rejected", amit, { reason: "x".repeat(REJECTION_REASON_MAX + 50) })).body as Application;
    expect(cut.rejectionReason).toHaveLength(REJECTION_REASON_MAX);
  }, T);

  test("RBAC: only the job's owner moves a card — the admin and a colleague get 403, another company 404", async () => {
    const a = await createJob("Move roles");
    const { app: card, who } = await apply(a);
    for (const cookie of [sara, neha]) {
      const res = await move(card.id, stageId(a, "Exam"), cookie);
      expect(res.status).toBe(403);
      expect(message(res)).toBe("Only the job's owner can move candidates.");
    }
    expect((await move(card.id, stageId(a, "Exam"), ritu)).status).toBe(404);
    expect((await move(card.id, stageId(a, "Exam"), who.cookie)).status).toBe(403);
    expect((await move(card.id, stageId(a, "Exam"), "")).status).toBe(401);
    expect((await board(a))[0]!.stageId).toBe("applied");
  }, T);

  test("edge: a card that was moved meanwhile answers 409 and stays where it is", async () => {
    const b = await createJob("Move twice", STAGES_B, 5);
    const { app: card, who } = await apply(b);
    const tech = stageId(b, "Technical Interview");
    // Tab 1 moves it; tab 2 still shows it in Applied.
    expect((await move(card.id, tech, amit, { fromStageId: "applied" })).status).toBe(200);
    const stale = await move(card.id, tech, amit, { fromStageId: "applied" });
    expect(stale.status).toBe(409);
    expect(message(stale)).toBe("This candidate was moved by someone else.");
    const reject = await move(card.id, "rejected", amit, { fromStageId: "applied" });
    expect(reject.status).toBe(409);
    expect((await board(b))[0]!.stageId).toBe(tech);
    // The candidate withdraws while the recruiter drags.
    await patch(`/api/applications/${card.id}/withdraw`, who.cookie);
    expect((await move(card.id, stageId(b, "Coding Round"), amit, { fromStageId: tech })).status).toBe(409);
  }, T);

  test("normal: the board stays workable while closing and is read-only once closed", async () => {
    const a = await createJob("Move closing");
    const { app: card } = await apply(a);
    await patch(`/api/jobs/${a.id}/close-request`, amit);
    expect((await move(card.id, stageId(a, "Exam"))).status).toBe(200);
    await move(card.id, FINAL_STAGE_ID);
    await patch(`/api/admin/jobs/${a.id}/close`, neha);
    const closed = await move(card.id, "declined");
    expect(closed.status).toBe(400);
    expect(message(closed)).toMatch(/closed/);
  }, T);

  test("normal: the company's admin — and only that one — is told when a candidate reaches the final stage", async () => {
    const a = await createJob("Move hire");
    const { app: card, who } = await apply(a);
    await advance(card.id, a, ["Exam", "Selected"]);
    const admin = (await notesOf("u-admin-1", a.id)).find((n) => n.kind === "candidate_hired")!;
    expect(admin.message).toContain(who.name);
    expect(await notesOf("u-admin-2", a.id)).toHaveLength(0);
  }, T);
});

// ================================================================= capacity ===
describe("capacity: never closes the job, notifies the owner and the admin once per crossing", () => {
  test("2 required: 1 → nothing, 2 → one notice, 3 → still open and no second notice; a freed seat resets it", async () => {
    const a = await createJob("Capacity"); // vacancies 2
    const cards = [];
    for (let i = 0; i < 4; i++) cards.push(await apply(a));
    const capacityNotes = async (userId: string) => (await notesOf(userId, a.id)).filter((n) => n.kind === "capacity_reached");

    await advance(cards[0]!.app.id, a, ["Exam", "Selected"]);
    expect(await capacityNotes("u-rec-1")).toHaveLength(0);

    await advance(cards[1]!.app.id, a, ["Exam", "Selected"]);
    const owner = await capacityNotes("u-rec-1");
    expect(owner).toHaveLength(1);
    expect(owner[0]!.message).toContain("2 of 2 confirmed");
    expect(owner[0]!.href).toBe(`/recruiter/jobs/${a.id}/board`);
    expect(await capacityNotes("u-admin-1")).toHaveLength(1);
    expect(await capacityNotes("u-rec-2")).toHaveLength(0);

    await advance(cards[2]!.app.id, a, ["Exam", "Selected"]);
    expect(await capacityNotes("u-rec-1")).toHaveLength(1);
    expect(((await get(`/api/jobs/${a.id}`)).body as Job).status).toBe("published");

    // Two decline: 3 → 1, below the vacancies, so the marker is cleared…
    await patch(`/api/applications/${cards[2]!.app.id}/decline`, cards[2]!.who.cookie);
    expect(((await get(`/api/jobs/${a.id}`, amit)).body as Job).capacityNotifiedAt).toBeTruthy();
    await patch(`/api/applications/${cards[1]!.app.id}/decline`, cards[1]!.who.cookie);
    expect(((await get(`/api/jobs/${a.id}`, amit)).body as Job).capacityNotifiedAt).toBeNull();
    // …and the next crossing notifies again.
    await advance(cards[3]!.app.id, a, ["Exam", "Selected"]);
    expect(await capacityNotes("u-rec-1")).toHaveLength(2);
  }, T);
});

// ======================================================== the candidate side ===
describe("the candidate's own applications", () => {
  test("privacy: no candidate endpoint ever carries a match score or a recruiter's score", async () => {
    const a = await createJob("Privacy");
    const { app: mine, who } = await apply(a);
    await post("/api/evaluations", amit, { applicationId: mine.id, score: 8, note: "Strong." });
    await advance(mine.id, a, ["Exam", "Selected"]);
    expect((await board(a))[0]!.latestScore).toBe(8);

    const list = await get("/api/applications/mine", who.cookie);
    expect((list.body as Application[]).map((x) => x.id)).toEqual([mine.id]);
    expectNoPrivate(list.body);
    expectNoPrivate((await get(`/api/applications/${mine.id}`, who.cookie)).body);
    const declined = await patch(`/api/applications/${mine.id}/decline`, who.cookie, { reason: "Took another offer" });
    expect(declined.status).toBe(200);
    expectNoPrivate(declined.body);
    // Evaluations are never readable by a candidate.
    expect((await get(`/api/applications/${mine.id}/evaluations`, who.cookie)).status).toBe(403);
  }, T);

  test("ownership: a candidate can't read, withdraw or decline someone else's application", async () => {
    const a = await createJob("Ownership");
    const { app: mine, who } = await apply(a);
    const other = await mkCandidate();
    const missing = await get("/api/applications/app-nope", other.cookie);
    for (const res of [
      await get(`/api/applications/${mine.id}`, other.cookie),
      await patch(`/api/applications/${mine.id}/withdraw`, other.cookie),
      await patch(`/api/applications/${mine.id}/decline`, other.cookie),
    ]) {
      expect(res.status).toBe(404);
      expect(message(res)).toBe(message(missing));
    }
    expect((await get(`/api/applications/${mine.id}`, who.cookie)).status).toBe(200);
    // A recruiter has no candidate view.
    expect((await get(`/api/applications/${mine.id}`, amit)).status).toBe(403);
    expect((await get("/api/applications/mine", amit)).status).toBe(403);
  }, T);

  test("normal: withdrawing keeps the record as Withdrawn and tells the job's recruiter; not from the final stage", async () => {
    const a = await createJob("Withdraw");
    const { app: mine, who } = await apply(a);
    const w = await patch(`/api/applications/${mine.id}/withdraw`, who.cookie);
    expect((w.body as Application).stage.kind).toBe("withdrawn");
    expect((await board(a)).find((x) => x.id === mine.id)!.stage.kind).toBe("withdrawn");
    expect((await notesOf("u-rec-1", a.id))[0]!.kind).toBe("application_withdrawn");
    expect((await patch(`/api/applications/${mine.id}/withdraw`, who.cookie)).status).toBe(409);

    const second = await apply(a);
    await advance(second.app.id, a, ["Exam", "Selected"]);
    const late = await patch(`/api/applications/${second.app.id}/withdraw`, second.who.cookie);
    expect(late.status).toBe(409);
    expect(message(late)).toBe("This application can no longer be withdrawn.");
  }, T);

  test("normal: the candidate declines from the final stage — seat freed, recruiter and admin told", async () => {
    const a = await createJob("Decline");
    const { app: mine, who } = await apply(a);
    const early = await patch(`/api/applications/${mine.id}/decline`, who.cookie);
    expect(early.status).toBe(409);
    expect(message(early)).toBe("This offer can no longer be declined.");

    await advance(mine.id, a, ["Exam", "Selected"]);
    const d = await patch(`/api/applications/${mine.id}/decline`, who.cookie, { reason: "  Took another offer  " });
    const body = d.body as Application;
    expect(body.stage.kind).toBe("declined");
    expect(body.declineReason).toBe("Took another offer");
    expect(body.timeline.at(-1)!.label).toBe("You declined the offer");
    expect((await notesOf("u-rec-1", a.id))[0]!.kind).toBe("offer_declined");
    expect((await notesOf("u-admin-1", a.id))[0]!.kind).toBe("offer_declined");
    expect((await board(a)).filter((x) => x.stageId === FINAL_STAGE_ID)).toHaveLength(0);
  }, T);

  test("normal: the recruiter can mark the offer declined; not once the job is closed", async () => {
    const a = await createJob("Decline by recruiter");
    const first = await apply(a);
    await advance(first.app.id, a, ["Exam", "Selected"]);
    const d = await move(first.app.id, "declined", amit, { reason: "Relocation" });
    expect((d.body as Application).stage.kind).toBe("declined");
    expect((d.body as Application).declineReason).toBe("Relocation");
    expect((await notesOf(first.who.id, a.id))[0]!.message).toMatch(/offer declined/);
    expect(message(await move(first.app.id, FINAL_STAGE_ID))).toMatch(/final/);

    const second = await apply(a);
    await advance(second.app.id, a, ["Exam", "Selected"]);
    await patch(`/api/admin/jobs/${a.id}/close`, neha);
    const late = await patch(`/api/applications/${second.app.id}/decline`, second.who.cookie);
    expect(late.status).toBe(409);
  }, T);
});

// ============================================================== evaluations ===
describe("evaluations", () => {
  test("normal: the owner scores a candidate — the writer and the stage come from the server", async () => {
    const b = await createJob("Evaluate", STAGES_B, 5);
    const { app: card } = await apply(b);
    await advance(card.id, b, ["Technical Interview"]);
    const res = await post("/api/evaluations", amit, {
      applicationId: card.id,
      score: 7,
      note: "  Solid fundamentals.  ",
      recruiterId: "u-rec-2",
      recruiterName: "Somebody Else",
      stageId: "final",
      stageName: "Selected",
    });
    expect(res.status).toBe(201);
    const saved = res.body as Evaluation;
    expect([saved.recruiterId, saved.recruiterName, saved.stageName, saved.note]).toEqual(["u-rec-1", "Amit Verma", "Technical Interview", "Solid fundamentals."]);
    await post("/api/evaluations", amit, { applicationId: card.id, score: 9, note: "Second round went well." });

    const list = (await get(`/api/applications/${card.id}/evaluations`, amit)).body as Evaluation[];
    expect(list.map((e) => e.score)).toEqual([9, 7]);
    expect((await board(b))[0]!.latestScore).toBe(9);
    // The company's admin reads them too.
    expect(((await get(`/api/applications/${card.id}/evaluations`, neha)).body as Evaluation[]).length).toBe(2);
  }, T);

  test("RBAC + edge: only the owner writes; a colleague and another company see nothing; bad scores and closed jobs are refused", async () => {
    const a = await createJob("Evaluate roles");
    const { app: card } = await apply(a);
    const body = { applicationId: card.id, score: 6, note: "Fine." };
    expect((await post("/api/evaluations", sara, body)).status).toBe(403);
    expect((await post("/api/evaluations", neha, body)).status).toBe(403);
    expect((await post("/api/evaluations", ritu, body)).status).toBe(404);
    expect((await post("/api/evaluations", undefined, body)).status).toBe(401);
    expect((await get(`/api/applications/${card.id}/evaluations`, sara)).status).toBe(404);
    expect((await get(`/api/applications/${card.id}/evaluations`, ritu)).status).toBe(404);

    for (const score of [0, 11, 7.5]) {
      const bad = await post("/api/evaluations", amit, { ...body, score });
      expect(bad.status).toBe(400);
      expect(message(bad)).toBe("A score must be between 1 and 10.");
    }
    expect((await post("/api/evaluations", amit, { ...body, note: "x".repeat(501) })).status).toBe(400);
    // A blank note is a 400 with a message, not the database's 500 (audit GB-003).
    for (const note of ["", "   ", "\n\t "]) {
      const blank = await post("/api/evaluations", amit, { ...body, note });
      expect(blank.status).toBe(400);
      expect(message(blank)).toBe("Add a short note about this candidate.");
    }

    await patch(`/api/admin/jobs/${a.id}/close`, neha);
    const closed = await post("/api/evaluations", amit, body);
    expect(closed.status).toBe(409);
    expect(message(closed)).toMatch(/closed/);
    expect(await prisma.evaluation.count({ where: { applicationId: card.id } })).toBe(0);
  }, T);

  test("race (audit GB-005): an evaluation sent while the job is being closed is either before the close or refused", async () => {
    const a = await createJob("Eval race");
    const { app: card } = await apply(a);
    const body = { applicationId: card.id, score: 7, note: "Sent during the close." };
    const [closing, evaluating] = await Promise.all([patch(`/api/admin/jobs/${a.id}/close`, neha), post("/api/evaluations", amit, body)]);
    expect(closing.status).toBe(200);
    expect([201, 409]).toContain(evaluating.status);
    const job = await prisma.job.findUniqueOrThrow({ where: { id: a.id } });
    for (const e of await prisma.evaluation.findMany({ where: { applicationId: card.id } })) {
      expect(e.createdAt.getTime()).toBeLessThanOrEqual(job.closedAt!.getTime());
    }
  }, T);
});

// ================================================================ the files ===
describe("the resume an application was sent with", () => {
  test("RBAC: the job's owner and its company's admin open it; a colleague and another company don't", async () => {
    const a = await createJob("Resume access");
    const { app: card } = await apply(a);
    const key = (await board(a))[0]!.resume!.key;
    fake.browserPut(key, new Uint8Array(100));
    expect((await get(`/api/files/${key}?as=json`, amit)).status).toBe(200);
    expect((await get(`/api/files/${key}?as=json`, neha)).status).toBe(200);
    expect((await get(`/api/files/${key}?as=json`, sara)).status).toBe(403);
    expect((await get(`/api/files/${key}?as=json`, ritu)).status).toBe(403);
    expect(card.resume!.key).toBe(key);
  }, T);
});
