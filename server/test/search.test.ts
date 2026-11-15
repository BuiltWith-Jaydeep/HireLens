// B13a + B13b — search:
//   the Ctrl+K palette's job search (GET /api/search/jobs), and search by
//   meaning — when numbers are made (a job, a resume, a scan's summary, a typed
//   search), the Kanban box (GET /api/jobs/:id/applications/search), Find
//   candidates (GET /api/search/candidates), the public board (GET /api/jobs
//   ?smart=1), recommended and similar jobs, the limits, and the super-admin's
//   numbers. No test reaches a provider: helpers/ai.ts answers instead.
import { afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import request from "supertest";
import { istDay } from "@shared/analytics.js";
import { buildPipeline } from "@shared/pipeline.js";
import type { AiUsage, ApplicantSearch, CandidateSearchPage, Job, JobHit, RecommendedJobs } from "@shared/types/index.js";
import { createApp } from "../src/app.js";
import { config } from "../src/config.js";
import { backgroundSettled } from "../src/lib/background.js";
import { embedResume } from "../src/services/embeddings.js";
import { FAKE_MATCH, aiCalls, embedCalls, fakeVector, useFakeAi, useFakeEmbeddings } from "./helpers/ai.js";
import { clearRateLimits, cookieOf, loginAs, mkLoginUser, postLogin, sessionCookieOf, TEST_PASSWORD } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { TEST_CRON_SECRET } from "./helpers/env.js";
import { mkActiveCompany, mkJob, mkResume, mkUser, newId } from "./helpers/factory.js";
import { mustFixture, useFakeStorage, type FakeStorage } from "./helpers/fakeStorage.js";

const app = createApp();
const T = DB_TIMEOUT;
let fake: FakeStorage;
let neha: string; // admin of co-1
let ritu: string; // admin of co-2
let amit: string; // recruiter of co-1 (u-rec-1)
let sara: string; // recruiter of co-1 (u-rec-2)
let priya: string; // candidate
let rhea: string; // the super-admin
let other: Awaited<ReturnType<typeof mkActiveCompany>>; // another active company with its recruiter

/** Frontend resume (React), backend resume (payments), a scan with no text. */
const FRONTEND = "A01_standard_one_page.pdf";
const SCAN = "C01_scanned_image_only.pdf";

beforeAll(async () => {
  await resetAndSeed();
  await clearRateLimits();
  neha = await loginAs(app, "neha@hirelens.com");
  ritu = await loginAs(app, "ritu@threadline.in");
  amit = await loginAs(app, "amit@hirelens.com");
  sara = await loginAs(app, "sara@hirelens.com");
  priya = await loginAs(app, "priya@example.com");
  rhea = await sessionCookieOf("u-super-1");
  other = await mkActiveCompany();
}, T);

beforeEach(async () => {
  await backgroundSettled();
  fake = useFakeStorage();
  useFakeAi();
  useFakeEmbeddings();
  await clearRateLimits();
  await prisma.platformSetting.deleteMany({ where: { key: { in: ["aiDailyEmbeds", "aiSearchesPerHour"] } } });
});

const get = (path: string, cookie?: string) => request(app).get(path).set("Cookie", cookie ?? "");
const q = (text: string) => encodeURIComponent(text);
const setting = (key: string, value: number) => prisma.platformSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
const fail = (status: number) => ({ status, body: { error: { status: "X" } } });

interface Session {
  id: string;
  cookie: string;
}
async function candidate(name?: string): Promise<Session> {
  const user = await mkLoginUser(name ? { name } : {});
  return { id: user.id, cookie: cookieOf(await postLogin(app, user.email, TEST_PASSWORD)) };
}

async function upload(cookie: string, file: string): Promise<string> {
  const bytes = mustFixture("resume", file);
  const presigned = await request(app)
    .post("/api/uploads/presign")
    .set("Cookie", cookie)
    .send({ kind: "resume", fileName: "cv.pdf", contentType: "application/pdf", size: bytes.length });
  if (presigned.status !== 200) throw new Error(`presign failed: ${presigned.status} ${JSON.stringify(presigned.body)}`);
  fake.browserPut(presigned.body.key, bytes, "application/pdf");
  const confirmed = await request(app).post("/api/uploads/confirm").set("Cookie", cookie).send({ key: presigned.body.key, acceptWarning: true });
  if (confirmed.status !== 200) throw new Error(`confirm failed: ${confirmed.status} ${JSON.stringify(confirmed.body)}`);
  return presigned.body.key as string;
}
const setResume = async (who: Session, file = FRONTEND) =>
  request(app).put("/api/me/resume").set("Cookie", who.cookie).send({ key: await upload(who.cookie, file) });

const jobBody = (title: string, over: object = {}) => ({
  title,
  description: "A role described in more than forty characters, for the tests.",
  responsibilities: ["Ship features"],
  requirements: ["Clear writing"],
  location: "Remote (India)",
  type: "full-time",
  salaryMin: null,
  salaryMax: null,
  vacancies: 2,
  pipeline: buildPipeline(["Applied", "Interview", "Selected"]),
  status: "published",
  ...over,
});
async function createJob(title: string, over: object = {}, cookie = amit): Promise<Job> {
  const res = await request(app).post("/api/jobs").set("Cookie", cookie).send(jobBody(title, over));
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  await backgroundSettled();
  return res.body as Job;
}

/** Give a job / resume / application the numbers of `text` without asking anything. */
async function numbers(kind: "job" | "resume" | "application" | "query", refId: string, text: string): Promise<void> {
  const v = fakeVector(text);
  const length = Math.sqrt(v.reduce((sum, x) => sum + x * x, 0));
  const literal = `[${v.map((x) => x / length).join(",")}]`;
  await prisma.$executeRaw`
    INSERT INTO "Embedding" ("kind", "refId", "model", "textHash", "embedding")
    VALUES (${kind}, ${refId}, ${config.ai.embedModel}, 'test', ${literal}::vector)
    ON CONFLICT ("kind", "refId") DO UPDATE SET "embedding" = EXCLUDED."embedding", "model" = EXCLUDED."model"`;
}
const rowOf = async (kind: string, refId: string) =>
  (
    await prisma.$queryRaw<{ textHash: string; has: boolean }[]>`
      SELECT "textHash", ("embedding" IS NOT NULL) AS has FROM "Embedding" WHERE "kind" = ${kind} AND "refId" = ${refId}`
  )[0] ?? null;

/** An applicant of `jobId` whose resume is about `about` (empty = no numbers). */
async function applicant(jobId: string, about: string, over: { name?: string; outcome?: "rejected" } = {}) {
  const user = await mkUser(over.name ? { name: over.name } : {});
  const resume = await mkResume(user.id);
  const application = await prisma.application.create({
    data: {
      id: newId("application"),
      jobId,
      candidateId: user.id,
      resumeId: resume.id,
      ...(over.outcome ? { stageId: null, outcome: over.outcome } : { stageId: "applied" }),
    },
  });
  if (about) await numbers("resume", resume.id, about);
  return { user, resume, application };
}

/** Nothing a client could turn into a "fit" number. */
const expectNoNumbers = (body: unknown) => expect(JSON.stringify(body)).not.toMatch(/embedding|closeness|vector|textHash|"best"/i);
const titles = (hits: { title: string }[]) => hits.map((h) => h.title).sort();

// =========================================================== Ctrl+K (B13a) ===
describe("the Ctrl+K job search", () => {
  const tag = `Zebra${Date.now().toString(36)}`;
  let own: Job;
  let ids: Record<string, string>;

  beforeAll(async () => {
    useFakeEmbeddings();
    own = await createJob(`${tag} Painter`);
    const draft = await createJob(`${tag} Draft`, { status: "draft" });
    const saras = await createJob(`${tag} Welder`, {}, sara);
    const closed = await mkJob({ title: `${tag} Closed`, status: "closed", closedAt: new Date() });
    const byCity = await mkJob({ title: "Signal Engineer", location: `${tag} City` });
    const theirs = await mkJob({ title: `${tag} Tailor`, companyId: other.company.id, postedByRecruiterId: other.recruiter.id });
    const hidden = await mkJob({ title: `${tag} Hidden`, status: "draft", companyId: other.company.id, postedByRecruiterId: other.recruiter.id });
    ids = { own: own.id, draft: draft.id, saras: saras.id, closed: closed.id, byCity: byCity.id, theirs: theirs.id, hidden: hidden.id };
  }, T);

  const search = async (cookie: string) => (await get(`/api/search/jobs?q=${tag}`, cookie)).body as JobHit[];

  test("a bad page number gets a plain message, not the validator's own words (S-029)", async () => {
    const res = await get("/api/jobs?page=0");
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe(`The "page" you sent isn't valid.`);
    expect(JSON.stringify(res.body)).not.toMatch(/Too small|expected number/i);
  }, T);

  test("a guest is refused; a search of one letter, or of nothing, is a 400", async () => {
    expect((await get(`/api/search/jobs?q=${tag}`)).status).toBe(401);
    expect((await get("/api/search/jobs?q=a", amit)).status).toBe(400);
    expect((await get("/api/search/jobs", amit)).status).toBe(400);
    expect((await get(`/api/search/jobs?q=${"x".repeat(61)}`, amit)).status).toBe(400);
  }, T);

  test("a recruiter finds their own jobs of every status — never a colleague's or another company's", async () => {
    const hits = await search(amit);
    expect(titles(hits)).toEqual([`${tag} Closed`, `${tag} Draft`, `${tag} Painter`, "Signal Engineer"].sort());
    // A title match is listed before a job that only matches by its location.
    expect(hits[hits.length - 1]!.title).toBe("Signal Engineer");
    expect(Object.keys(hits[0]!).sort()).toEqual(["companyName", "id", "location", "status", "title"]);
  }, T);

  test("the admin finds every job of the company; another company's admin finds none of them", async () => {
    expect(titles(await search(neha))).toEqual([`${tag} Closed`, `${tag} Draft`, `${tag} Painter`, `${tag} Welder`, "Signal Engineer"].sort());
    expect(await search(ritu)).toEqual([]);
  }, T);

  test("a candidate finds published jobs of active companies only — no draft, no closed job", async () => {
    const hits = await search(priya);
    expect(titles(hits)).toEqual([`${tag} Painter`, `${tag} Tailor`, `${tag} Welder`, "Signal Engineer"].sort());
    expect(hits.every((h) => h.status === "published")).toBe(true);
    await prisma.company.update({ where: { id: other.company.id }, data: { status: "disabled", disabledAt: new Date() } });
    expect(titles(await search(priya))).not.toContain(`${tag} Tailor`);
    await prisma.company.update({ where: { id: other.company.id }, data: { status: "active", disabledAt: null } });
  }, T);

  test("the super-admin has no jobs: an empty list", async () => {
    expect(await search(rhea)).toEqual([]);
  }, T);

  test("asked by id (the Recent group), only the jobs this person can still open come back", async () => {
    const all = Object.values(ids).join(",");
    const mine = (await get(`/api/search/jobs?ids=${all}`, amit)).body as JobHit[];
    expect(mine.map((h) => h.id).sort()).toEqual([ids.own!, ids.draft!, ids.closed!, ids.byCity!].sort());
    const candidates = (await get(`/api/search/jobs?ids=${all}`, priya)).body as JobHit[];
    expect(candidates.map((h) => h.id).sort()).toEqual([ids.own!, ids.saras!, ids.byCity!, ids.theirs!].sort());
  }, T);

  test("the palette never asks the AI, and too many searches a minute are a 429", async () => {
    useFakeEmbeddings();
    await search(amit);
    expect([aiCalls.length, embedCalls.length]).toEqual([0, 0]);
    await prisma.rateLimit.update({ where: { key: "search:user:u-rec-1" }, data: { lockedUntil: new Date(Date.now() + 30_000) } });
    const res = await get(`/api/search/jobs?q=${tag}`, amit);
    expect(res.status).toBe(429);
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
  }, T);
});

// ===================================================== when numbers are made ===
describe("stored numbers", () => {
  test("a published job is read once; an edit of its text reads it again, any other edit doesn't; a draft never", async () => {
    const job = await createJob("Numbers Role");
    expect(embedCalls.map((c) => c.use)).toEqual(["store"]);
    expect((await rowOf("job", job.id))?.has).toBe(true);

    const edit = (input: object) => request(app).patch(`/api/jobs/${job.id}`).set("Cookie", amit).send({ input, stageMoves: {} });
    expect((await edit({ vacancies: 5 })).status).toBe(200);
    await backgroundSettled();
    expect(embedCalls.length).toBe(1);
    expect((await edit({ title: "Numbers Role, renamed" })).status).toBe(200);
    await backgroundSettled();
    expect(embedCalls.length).toBe(2);

    const draft = await createJob("Numbers Draft", { status: "draft" });
    expect(embedCalls.length).toBe(2);
    expect(await rowOf("job", draft.id)).toBeNull();
    await request(app).patch(`/api/jobs/${draft.id}`).set("Cookie", amit).send({ input: { status: "published" }, stageMoves: {} });
    await backgroundSettled();
    expect(embedCalls.length).toBe(3);
    expect((await rowOf("job", draft.id))?.has).toBe(true);
  }, T);

  test("a resume is read once per file: the same file again asks nothing; a scan is remembered as having no text", async () => {
    const me = await candidate();
    expect((await setResume(me)).status).toBe(200);
    await backgroundSettled();
    expect(embedCalls.length).toBe(1);
    const resume = (await prisma.resume.findFirstOrThrow({ where: { candidateId: me.id } })).id;
    expect((await rowOf("resume", resume))?.has).toBe(true);
    expect((await setResume(me)).status).toBe(200);
    await backgroundSettled();
    expect(embedCalls.length).toBe(1);

    const scanner = await candidate();
    expect((await setResume(scanner, SCAN)).status).toBe(200);
    await backgroundSettled();
    expect(embedCalls.length).toBe(1);
    const scan = (await prisma.resume.findFirstOrThrow({ where: { candidateId: scanner.id } })).id;
    expect(await rowOf("resume", scan)).toEqual({ textHash: "no-text", has: false });
  }, T);

  test("a storage error while reading a resume means 'try again later', never 'no file' (audit GC-002)", async () => {
    const me = await candidate();
    expect((await setResume(me)).status).toBe(200);
    await backgroundSettled();
    const resume = (await prisma.resume.findFirstOrThrow({ where: { candidateId: me.id } })).id;
    await prisma.$executeRaw`DELETE FROM "Embedding" WHERE "kind" = 'resume' AND "refId" = ${resume}`;

    const realGet = fake.get;
    fake.get = async () => {
      throw new Error("storage is not answering");
    };
    try {
      expect(await embedResume(resume)).toBe("busy");
    } finally {
      fake.get = realGet;
    }
    expect(await rowOf("resume", resume)).toBeNull(); // nothing remembered
    expect(await embedResume(resume)).toBe("stored");
    // Leave the stored numbers as they were: "by meaning" is measured against
    // the average of every stored resume, which later tests rely on.
    await prisma.$executeRaw`DELETE FROM "Embedding" WHERE "kind" = 'resume' AND "refId" = ${resume}`;
  }, T);

  test("an application sent with a scan is found through the summary the AI wrote about it", async () => {
    const job = await createJob("Scan Role");
    const me = await candidate();
    await setResume(me, SCAN);
    const applied = await request(app).post("/api/applications").set("Cookie", me.cookie).send({ jobId: job.id });
    expect(applied.status).toBe(201);
    await backgroundSettled();
    const row = await rowOf("application", applied.body.id as string);
    expect(row?.has).toBe(true);
    // The summary and the strengths were sent — never the gaps (what the resume does NOT show).
    const sent = embedCalls[embedCalls.length - 1]!.text;
    expect(sent).toContain(FAKE_MATCH.summary);
    expect(sent).not.toContain(FAKE_MATCH.gaps[0]!);

    const found = (await get(`/api/jobs/${job.id}/applications/search?q=${q("react front end")}`, amit)).body as ApplicantSearch;
    expect(found).toEqual({ ids: [applied.body.id as string], smart: "used", unsearchable: 0 });
  }, T);

  test("the AI being busy leaves a job without numbers; the daily run fills it in and forgets what is stale", async () => {
    useFakeEmbeddings(() => fail(500));
    const warn = spyOn(console, "warn").mockImplementation(() => undefined);
    const job = await createJob("Late Numbers");
    warn.mockRestore();
    expect(await rowOf("job", job.id)).toBeNull();

    await numbers("query", "old-search", "something nobody asks any more");
    await prisma.$executeRaw`UPDATE "Embedding" SET "usedAt" = now() - interval '40 days' WHERE "kind" = 'query' AND "refId" = 'old-search'`;
    await numbers("resume", "resume-that-is-gone", "react");

    await clearRateLimits();
    useFakeEmbeddings();
    const sweep = await request(app).post("/api/internal/sweep").set("Authorization", `Bearer ${TEST_CRON_SECRET}`);
    expect(sweep.status).toBe(200);
    expect(sweep.body.embedded.jobs).toBeGreaterThanOrEqual(1);
    expect((await rowOf("job", job.id))?.has).toBe(true);
    expect(await rowOf("query", "old-search")).toBeNull();
    expect(await rowOf("resume", "resume-that-is-gone")).toBeNull();
  }, T);
});

// ============================================================ the Kanban box ===
describe("the Kanban box", () => {
  let job: Awaited<ReturnType<typeof mkJob>>;
  let react: Awaited<ReturnType<typeof applicant>>;
  let payments: Awaited<ReturnType<typeof applicant>>;
  const find = (text: string, cookie = amit) => get(`/api/jobs/${job.id}/applications/search?q=${q(text)}`, cookie);

  beforeAll(async () => {
    job = await mkJob({ title: "Board Search Role" });
    react = await applicant(job.id, "React front-end developer");
    payments = await applicant(job.id, "Razorpay payments integration");
    await applicant(job.id, ""); // no numbers at all
  }, T);

  test("it answers the applicants who match by meaning, and how many can't be compared", async () => {
    const res = await find("worked with payments");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ids: [payments.application.id], smart: "used", unsearchable: 1 });
    expect(((await find("front end")).body as ApplicantSearch).ids).toEqual([react.application.id]);
    expectNoNumbers(res.body);
  }, T);

  test("a search nothing is close to finds nobody (the floor)", async () => {
    expect(((await find("zzzz qqqq xxxx")).body as ApplicantSearch).ids).toEqual([]);
  }, T);

  test("the same search again — whatever its case or spacing — asks the AI nothing", async () => {
    await find("handled payments before");
    expect(embedCalls.length).toBe(1);
    expect(embedCalls[0]!.use).toBe("search");
    await find("  Handled   PAYMENTS before ");
    await find("handled payments before", neha);
    expect(embedCalls.length).toBe(1);
  }, T);

  test("only the job's owner and the company's admin: a colleague and another company get the board's 404", async () => {
    expect((await find("payments", neha)).status).toBe(200);
    for (const cookie of [sara, ritu]) {
      const res = await find("payments", cookie);
      expect([res.status, res.body.error.message]).toEqual([404, "We couldn't find that job's pipeline."]);
    }
    expect((await find("payments", priya)).status).toBe(403);
    expect((await find("payments", rhea)).status).toBe(403);
    expect((await find("payments", "")).status).toBe(401);
    expect((await find("pa")).status).toBe(400);
    expect((await get(`/api/jobs/no-such-job/applications/search?q=payments`, amit)).status).toBe(404);
  }, T);
});

// ================================================== exact words in a resume ===
describe("exact words in a resume", () => {
  const tag = `ew${Date.now().toString(36)}`;
  let job: Awaited<ReturnType<typeof mkJob>>;
  let player: Awaited<ReturnType<typeof applicant>>;
  let payer: Awaited<ReturnType<typeof applicant>>;
  let scan: Awaited<ReturnType<typeof applicant>>;
  const find = async (text: string, cookie = amit) =>
    (await get(`/api/jobs/${job.id}/applications/search?q=${q(text)}`, cookie)).body as ApplicantSearch;
  const people = async (text: string, cookie = amit) =>
    (await get(`/api/search/candidates?q=${q(text)}`, cookie)).body as CandidateSearchPage;
  /** What was read from a resume file, as embedResume keeps it. */
  const resumeSays = (resumeId: string, text: string | null) =>
    prisma.$executeRaw`UPDATE "Embedding" SET "text" = ${text} WHERE "kind" = 'resume' AND "refId" = ${resumeId}`;
  const textOf = async (resumeId: string) =>
    (await prisma.$queryRaw<{ text: string | null }[]>`SELECT "text" FROM "Embedding" WHERE "kind" = 'resume' AND "refId" = ${resumeId}`)[0]?.text;

  beforeAll(async () => {
    job = await mkJob({ title: `${tag} Words Role` });
    player = await applicant(job.id, "React front-end developer");
    await resumeSays(
      player.resume.id,
      "Senior developer.\nPlays kabaddi at state level. Handled payments reconciliation in Tally.\nKnows C++ and JavaScript."
    );
    payer = await applicant(job.id, "Razorpay payments integration");
    // A scan: no text of its own — the AI's summary and strengths stand in.
    scan = await applicant(job.id, "");
    await prisma.application.update({
      where: { id: scan.application.id },
      data: { matchScore: 60, aiSummary: "A careful bookkeeper who coaches a kabaddi team.", aiStrengths: ["Tally certified"], aiGaps: ["No Quidditch shown"] },
    });
  }, T);

  test("one small detail of a resume is found by its word — in a scan's AI summary too — and the text is never sent", async () => {
    const found = await find("kabaddi");
    expect([found.smart, [...found.ids].sort()]).toEqual(["used", [player.application.id, scan.application.id].sort()]);
    expect(JSON.stringify(found)).not.toMatch(/state level|bookkeeper/);
    // The gaps name what a resume does NOT show: never searched.
    expect((await find("quidditch")).ids).toEqual([]);
  }, T);

  test("every typed word must be there; a word matches from its start, whatever its case", async () => {
    expect([...(await find("KABADDI tally")).ids].sort()).toEqual([player.application.id, scan.application.id].sort());
    expect((await find("kabaddi zebra")).ids).toEqual([]);
    expect((await find("kabad")).ids.length).toBe(2);
    expect((await find("abaddi")).ids).toEqual([]);
    expect((await find("c++")).ids).toEqual([player.application.id]);
    expect((await find("script")).ids).toEqual([]); // not the middle of "JavaScript"
  }, T);

  test("word matches are listed before the ones found by meaning", async () => {
    expect((await find("payments kabaddi")).ids).toEqual([player.application.id, payer.application.id]);
  }, T);

  test("when the AI can't be asked the words still answer", async () => {
    useFakeEmbeddings(undefined, []);
    expect(await find("kabaddi coaches")).toEqual({ ids: [scan.application.id], smart: "busy", unsearchable: 0 });
    expect(embedCalls.length).toBe(0);
  }, T);

  test("Find candidates: a name first, then the resumes with the words; a colleague's applicant is never found by them", async () => {
    const named = await applicant(job.id, "Retail store cashier", { name: `Kabaddi ${tag}` });
    const sarasJob = await mkJob({ title: `${tag} Other Role`, postedByRecruiterId: "u-rec-2" });
    const ofSara = await applicant(sarasJob.id, "Retail store cashier");
    await resumeSays(ofSara.resume.id, "Captain of the kabaddi team.");

    const page = await people("kabaddi");
    expect(page.items.map((i) => [i.candidateId, i.by])).toEqual(
      expect.arrayContaining([
        [player.user.id, "words"],
        [scan.user.id, "words"],
      ])
    );
    expect(page.items[0]).toMatchObject({ candidateId: named.user.id, by: "name" });
    expect(page.total).toBe(3);
    expect(page.items.map((i) => i.candidateId)).not.toContain(ofSara.user.id);
    expect((await people("kabaddi", sara)).items.map((i) => [i.candidateId, i.by])).toEqual([[ofSara.user.id, "words"]]);
    expect((await people("kabaddi", ritu)).items).toEqual([]);
    expect(JSON.stringify(page)).not.toMatch(/state level|bookkeeper|"text"/);
  }, T);

  test("a resume's text is kept when it is read, filled in for older rows by the daily run, and gone with the resume", async () => {
    const me = await candidate();
    expect((await setResume(me)).status).toBe(200);
    await backgroundSettled();
    const first = (await prisma.resume.findFirstOrThrow({ where: { candidateId: me.id } })).id;
    const kept = (await textOf(first))!;
    expect(kept.length).toBeGreaterThan(100);

    // A row read before the text was kept: the daily run reads the file again — and asks the AI nothing.
    await resumeSays(first, null);
    useFakeEmbeddings();
    const sweep = await request(app).post("/api/internal/sweep").set("Authorization", `Bearer ${TEST_CRON_SECRET}`);
    expect(sweep.status).toBe(200);
    expect((await textOf(first))!.length).toBeGreaterThan(100);
    // Never this resume's text (the same sweep may still be giving numbers to jobs).
    expect(embedCalls.some((c) => c.text.includes(kept.slice(0, 80)))).toBe(false);

    // Replaced on the profile and used by no application: the row and its text go at once.
    expect((await setResume(me, "A04_non_it_retail.pdf")).status).toBe(200);
    await backgroundSettled();
    expect(await prisma.resume.findUnique({ where: { id: first } })).toBeNull();
    expect(await textOf(first)).toBeUndefined();
  }, T);
});

// ===================================================== searching never costs scoring ===
describe("the limits", () => {
  let job: Awaited<ReturnType<typeof mkJob>>;
  let warn: ReturnType<typeof spyOn>;
  beforeAll(async () => {
    job = await mkJob({ title: "Limits Role" });
    await applicant(job.id, "Razorpay payments integration");
  }, T);
  beforeEach(() => {
    warn = spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => warn.mockRestore());
  const find = async (text: string, cookie = amit) => (await get(`/api/jobs/${job.id}/applications/search?q=${q(text)}`, cookie)).body as ApplicantSearch;
  const resting = (prefix: string) => prisma.rateLimit.count({ where: { key: { startsWith: prefix }, lockedUntil: { gt: new Date() } } });
  const usage = async () => (await get("/api/super/ai", rhea)).body as AiUsage;

  test("a key Google rate-limits for embeddings rests for embeddings only — scoring keeps every key and its budget", async () => {
    useFakeEmbeddings(() => fail(429));
    expect(await find("payments one")).toEqual({ ids: [], smart: "busy", unsearchable: 0 });
    expect(await resting("ai:embedkey:")).toBe(3); // three keys tried for one request
    expect(await resting("ai:key:")).toBe(0);
    const seen = await usage();
    expect(seen.calls).toBe(0); // the scoring budget is untouched
    expect(seen.keys.every((k) => k.state === "working")).toBe(true);
    expect(seen.search.keys).toEqual({ working: 1, total: 4 });
    expect(seen.search.failures).toBe(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("TESTKEY");

    // …and a search that wasn't asked doesn't use up one of the hour's searches.
    await setting("aiSearchesPerHour", 1);
    await prisma.rateLimit.deleteMany({ where: { key: { startsWith: "ai:embedkey:" } } });
    useFakeEmbeddings();
    expect((await find("payments two")).smart).toBe("used");
  }, T);

  test("a person's new searches for the hour run out: by words only, while a repeated search still works", async () => {
    await setting("aiSearchesPerHour", 2);
    expect((await find("payments alpha")).smart).toBe("used");
    expect((await find("payments beta")).smart).toBe("used");
    expect(await find("payments gamma")).toEqual({ ids: [], smart: "limit", unsearchable: 0 });
    expect((await find("payments alpha")).smart).toBe("used");
    // It is this person's limit, not the company's.
    expect((await find("payments gamma", neha)).smart).toBe("used");
  }, T);

  test("near the day's embedding budget typed searches stop first; a new job is still read; at the budget nothing is", async () => {
    await setting("aiDailyEmbeds", 10);
    const today = `ai:day:${istDay(Date.now())}:embed-store`;
    await prisma.rateLimit.create({ data: { key: today, count: 8, windowStart: new Date() } });
    expect((await find("payments at eighty percent")).smart).toBe("busy");
    expect(embedCalls.length).toBe(0);
    const read = await createJob("Read At Eighty Percent");
    expect((await rowOf("job", read.id))?.has).toBe(true);

    await prisma.rateLimit.update({ where: { key: today }, data: { count: 10 } });
    const unread = await createJob("Not Read At The Budget");
    expect(await rowOf("job", unread.id)).toBeNull();
    expect((await usage()).calls).toBe(0);
  }, T);

  test("no keys at all: every search is by words, and nothing fails", async () => {
    useFakeEmbeddings(undefined, []);
    expect((await find("payments with no keys")).smart).toBe("busy");
    const board = await get(`/api/jobs?q=${q("Limits Role")}&smart=1`, priya);
    expect([board.status, board.body.smart]).toEqual([200, "busy"]);
    expect((board.body.items as Job[]).map((j) => j.title)).toContain("Limits Role");
  }, T);
});

// ============================================================ Find candidates ===
describe("Find candidates", () => {
  const tag = `fc${Date.now().toString(36)}`;
  let mine: Awaited<ReturnType<typeof mkJob>>;
  let mineToo: Awaited<ReturnType<typeof mkJob>>;
  let twice: Awaited<ReturnType<typeof applicant>>;
  let named: Awaited<ReturnType<typeof applicant>>;
  let rejected: Awaited<ReturnType<typeof applicant>>;
  let ofSara: Awaited<ReturnType<typeof applicant>>;
  let ofOther: Awaited<ReturnType<typeof applicant>>;
  const find = async (text: string, cookie = amit, page = 1) =>
    (await get(`/api/search/candidates?q=${q(text)}&page=${page}`, cookie)).body as CandidateSearchPage;
  const people = (page: CandidateSearchPage) => page.items.map((i) => i.candidateId);

  beforeAll(async () => {
    mine = await mkJob({ title: `${tag} Nursing Lead` });
    mineToo = await mkJob({ title: `${tag} Ward Manager`, status: "closed", closedAt: new Date() });
    const sarasJob = await mkJob({ title: `${tag} Night Nurse`, postedByRecruiterId: "u-rec-2" });
    const othersJob = await mkJob({ title: `${tag} Clinic Nurse`, companyId: other.company.id, postedByRecruiterId: other.recruiter.id });

    twice = await applicant(mine.id, "Paediatric nurse, hospital ward");
    await prisma.application.create({
      data: { id: newId("application"), jobId: mineToo.id, candidateId: twice.user.id, resumeId: twice.resume.id, stageId: null, outcome: "withdrawn" },
    });
    rejected = await applicant(mine.id, "Hospital patient care", { outcome: "rejected" });
    named = await applicant(mine.id, "Retail store cashier", { name: `Hospital ${tag}` });
    await applicant(mine.id, "React front-end developer");
    ofSara = await applicant(sarasJob.id, "Nursing in a hospital");
    ofOther = await applicant(othersJob.id, "Nursing in a hospital");
  }, T);

  test("one row per person, their best application; a name match comes first; rejected and closed-job applicants are included", async () => {
    const page = await find("hospital");
    expect(page.smart).toBe("used");
    expect(page.total).toBe(3);
    expect(people(page)).toEqual(expect.arrayContaining([twice.user.id, rejected.user.id, named.user.id]));
    expect(page.items[0]).toMatchObject({ candidateId: named.user.id, by: "name", otherApplications: 0 });
    const both = page.items.find((i) => i.candidateId === twice.user.id)!;
    expect(both).toMatchObject({ by: "meaning", otherApplications: 1, jobTitle: `${tag} Nursing Lead` });
    expect(page.items.find((i) => i.candidateId === rejected.user.id)!.stage.kind).toBe("rejected");
    expectNoNumbers(page);
  }, T);

  test("a recruiter never sees an applicant of a colleague's job; the admin sees the company's; another company sees neither", async () => {
    expect(people(await find("hospital experience"))).not.toContain(ofSara.user.id);
    const company = await find("hospital experience", neha);
    expect(people(company)).toContain(ofSara.user.id);
    expect(people(company)).not.toContain(ofOther.user.id);
    expect(people(await find("hospital experience", sara))).toEqual([ofSara.user.id]);
    expect(people(await find("hospital experience", ritu))).toEqual([]);
  }, T);

  test("when the AI can't be asked the names still answer", async () => {
    useFakeEmbeddings(undefined, []);
    const page = await find(`hospital ${tag}`);
    expect([page.smart, people(page)]).toEqual(["busy", [named.user.id]]);
  }, T);

  test("a page past the end is empty but knows the total; guards and validation", async () => {
    const page = await find("hospital", amit, 2);
    expect([page.items.length, page.total, page.page]).toEqual([0, 3, 2]);
    expect((await get("/api/search/candidates?q=hospital", priya)).status).toBe(403);
    expect((await get("/api/search/candidates?q=hospital", rhea)).status).toBe(403);
    expect((await get("/api/search/candidates?q=hospital")).status).toBe(401);
    expect((await get("/api/search/candidates?q=ho", amit)).status).toBe(400);
  }, T);
});

// ============================================================ the public board ===
describe("the public board", () => {
  const tag = `pb${Date.now().toString(36)}`;
  let byWord: Job;
  let byMeaning: Job;
  const boardOf = (cookie?: string, extra = "&smart=1") => get(`/api/jobs?q=${q(`${tag} payments`)}${extra}`, cookie);

  beforeAll(async () => {
    useFakeEmbeddings();
    byWord = await createJob(`${tag} payments engineer`);
    byMeaning = await createJob(`Checkout developer ${tag}`, { description: "Razorpay and fintech integrations for an online shop, end to end." });
    // Close in meaning, but not for the board: a closed job and a draft.
    const closed = await mkJob({ title: "Closed fintech role", status: "closed", closedAt: new Date() });
    await numbers("job", closed.id, "fintech payments");
    const draft = await mkJob({ title: "Draft fintech role", status: "draft" });
    await numbers("job", draft.id, "fintech payments");
  }, T);

  test("a guest gets the word search exactly as before — no AI is asked for them", async () => {
    useFakeEmbeddings();
    const res = await boardOf();
    expect(res.status).toBe(200);
    expect((res.body.items as Job[]).map((j) => j.id)).toEqual([byWord.id]);
    expect(res.body.smart).toBeUndefined();
    expect(embedCalls.length).toBe(0);
  }, T);

  test("signed in and asked for: the word matches first, then the jobs that mean the same", async () => {
    const res = await boardOf(priya);
    expect(res.status).toBe(200);
    const items = res.body.items as Job[];
    expect(items[0]!.id).toBe(byWord.id);
    expect(items.map((j) => j.id)).toContain(byMeaning.id);
    expect(res.body.related).toContain(byMeaning.id);
    expect(res.body.related).not.toContain(byWord.id);
    expect([res.body.smart, res.body.total]).toEqual(["used", items.length]);
    expect(items.every((j) => j.status === "published")).toBe(true);
    expectNoNumbers(res.body);
    // Not asked for: the plain word search.
    expect(((await boardOf(priya, "")).body.items as Job[]).map((j) => j.id)).toEqual([byWord.id]);
  }, T);
});

// ============================================ recommended for you · similar roles ===
describe("recommended and similar jobs", () => {
  let open: Job;
  let applied: Job;
  let me: Session;

  beforeAll(async () => {
    fake = useFakeStorage();
    useFakeAi();
    useFakeEmbeddings();
    await clearRateLimits();
    open = await createJob("React front-end developer, open");
    applied = await createJob("React front-end developer, applied to");
    const closed = await mkJob({ title: "React role, closed", status: "closed", closedAt: new Date() });
    await numbers("job", closed.id, "react front-end");
    me = await candidate();
    await setResume(me);
    expect((await request(app).post("/api/applications").set("Cookie", me.cookie).send({ jobId: applied.id })).status).toBe(201);
    await backgroundSettled();
  }, T);

  const recommended = async (cookie: string) => (await get("/api/me/recommended-jobs", cookie)).body as RecommendedJobs;

  test("open jobs close to the profile's resume, without the ones already applied to or closed — and no score", async () => {
    const calls = embedCalls.length;
    const list = await recommended(me.cookie);
    expect(list.reason).toBe("ok");
    const ids = list.jobs.map((j) => j.id);
    expect(ids).toContain(open.id);
    expect(ids).not.toContain(applied.id);
    expect(list.jobs.every((j) => j.status === "published")).toBe(true);
    expect(list.jobs.length).toBeLessThanOrEqual(5);
    expectNoNumbers(list);
    expect(JSON.stringify(list)).not.toMatch(/matchScore|generalScore/i);
    expect(embedCalls.length).toBe(calls); // stored numbers against stored numbers
  }, T);

  test("no resume, a scan, and nothing close each say why the list is empty", async () => {
    const nobody = await candidate();
    expect(await recommended(nobody.cookie)).toEqual({ jobs: [], reason: "no-resume" });
    const scanner = await candidate();
    await setResume(scanner, SCAN);
    await backgroundSettled();
    expect(await recommended(scanner.cookie)).toEqual({ jobs: [], reason: "not-ready" });
    const retail = await candidate();
    await setResume(retail, "A04_non_it_retail.pdf");
    await backgroundSettled();
    const profile = await prisma.candidateProfile.findUniqueOrThrow({ where: { userId: retail.id } });
    await numbers("resume", profile.resumeId!, "a topic no job is about, at all");
    // S-004: nothing is close, so the newest open jobs she has not applied to are offered instead.
    const fallback = await recommended(retail.cookie);
    expect(fallback.reason).toBe("newest");
    expect(fallback.jobs.length).toBeGreaterThan(0);
    expect(fallback.jobs.length).toBeLessThanOrEqual(5);
    const open = await prisma.job.count({ where: { id: { in: fallback.jobs.map((j) => j.id) }, status: "published" } });
    expect(open).toBe(fallback.jobs.length);
    expect(JSON.stringify(fallback)).not.toMatch(/score|similarity|match/i);
  }, T);

  test("only a candidate has recommendations", async () => {
    expect((await get("/api/me/recommended-jobs", amit)).status).toBe(403);
    expect((await get("/api/me/recommended-jobs")).status).toBe(401);
  }, T);

  test("similar roles: open jobs close to this one, never itself; a hidden job stays a 404", async () => {
    const res = await get(`/api/jobs/${open.id}/similar`);
    expect(res.status).toBe(200);
    const ids = (res.body as Job[]).map((j) => j.id);
    expect(ids).toContain(applied.id);
    expect(ids).not.toContain(open.id);
    expect((res.body as Job[]).every((j) => j.status === "published")).toBe(true);
    expect(ids.length).toBeLessThanOrEqual(4);
    expectNoNumbers(res.body);

    const draft = await createJob("React draft", { status: "draft" });
    expect((await get(`/api/jobs/${draft.id}/similar`)).status).toBe(404);
    expect((await get(`/api/jobs/${draft.id}/similar`, amit)).body).toEqual([]);
  }, T);
});

// ====================================================== the super-admin's numbers ===
describe("the super-admin's search numbers", () => {
  const usage = async () => (await get("/api/super/ai", rhea)).body as AiUsage;
  const save = (body: object, cookie = rhea) => request(app).patch("/api/super/ai/search-settings").set("Cookie", cookie).send(body);

  test("today's embedding calls by use, the keys and the two limits — beside the scoring numbers", async () => {
    await createJob("Counted Role");
    const seen = await usage();
    expect(seen.search).toMatchObject({
      model: config.ai.embedModel,
      calls: 1,
      failures: 0,
      byUse: { search: 0, store: 1 },
      keys: { working: 4, total: 4 },
      settings: { aiDailyEmbeds: 1500, aiSearchesPerHour: 30 },
    });
    expect(seen.calls).toBe(0);
    expect(seen.settings).toEqual({ aiDailyCalls: 1000, aiResumeFilesPerDay: 5 });
    expect(JSON.stringify(seen)).not.toContain("TESTKEY");
  }, T);

  test("the super-admin changes the two limits (audited); bad values and everyone else are refused", async () => {
    const res = await save({ aiDailyEmbeds: 400, aiSearchesPerHour: 12 });
    expect([res.status, res.body]).toEqual([200, { aiDailyEmbeds: 400, aiSearchesPerHour: 12 }]);
    expect((await usage()).search.settings).toEqual({ aiDailyEmbeds: 400, aiSearchesPerHour: 12 });
    const row = await prisma.auditLog.findFirst({ where: { action: "settings.updated", targetId: "ai-search" }, orderBy: { createdAt: "desc" } });
    expect(row?.summary).toContain("400 embedding calls a day");

    for (const body of [{ aiDailyEmbeds: 0, aiSearchesPerHour: 5 }, { aiDailyEmbeds: 10, aiSearchesPerHour: 1001 }, { aiDailyEmbeds: 2.5, aiSearchesPerHour: 5 }, { aiDailyEmbeds: 10 }]) {
      expect((await save(body)).status).toBe(400);
    }
    for (const cookie of [neha, amit, priya]) expect((await save({ aiDailyEmbeds: 1, aiSearchesPerHour: 1 }, cookie)).status).toBe(403);
    expect((await save({ aiDailyEmbeds: 1, aiSearchesPerHour: 1 }, "")).status).toBe(401);
    expect((await usage()).search.settings).toEqual({ aiDailyEmbeds: 400, aiSearchesPerHour: 12 });
  }, T);
});
