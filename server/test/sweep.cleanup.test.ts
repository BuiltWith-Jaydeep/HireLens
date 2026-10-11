// F4 — the daily sweep clears what is no longer needed, and survives itself
// (audit GE-001/GB-012/GA-008/GC-010, GE-011, GD-007, GD-008, GD-005/GC-009/GD-016,
// GD-006/GA-005, GB-011, GA-013). Every delete has a negative control: a row that
// is still live must be there after the sweep.
import { afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { setStorage } from "../src/lib/storage.js";
import { sweepExamFiles } from "../src/services/exams.js";
import { CODE_KEEP_HOURS, EMAIL_LOG_KEEP_DAYS, sweepExpired } from "../src/services/sweep.js";
import { useFakeAi } from "./helpers/ai.js";
import { clearRateLimits, cookieOf, mkLoginUser, postLogin, TEST_PASSWORD } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { TEST_CRON_SECRET } from "./helpers/env.js";
import { future, mkExamJob, mkUser, newId, past } from "./helpers/factory.js";
import { mustFixture, useFakeStorage, type FakeStorage } from "./helpers/fakeStorage.js";

const app = createApp();
const T = DB_TIMEOUT;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
let fake: FakeStorage;

beforeAll(async () => {
  await resetAndSeed();
}, T);
beforeEach(async () => {
  fake = useFakeStorage();
  useFakeAi();
  await clearRateLimits();
});
afterEach(() => setStorage(fake));

const daily = (options: { budgetMs?: number } = {}) => sweepExpired({ uploads: true, ...options });
const tag = () => newId("user").slice(-10);

// ================================================================ rate limits ===
describe("RateLimit rows (GE-001, GB-012, GC-010)", () => {
  const row = (key: string, over: { windowStart?: Date; lockedUntil?: Date | null; count?: number } = {}) =>
    prisma.rateLimit.create({ data: { key, count: over.count ?? 1, windowStart: over.windowStart ?? past(2 * DAY), lockedUntil: over.lockedUntil ?? null } });

  test("normal: rows whose window and lock have both ended are deleted; live ones survive", async () => {
    const t = tag();
    const gone = [`login:email:${t}-a@x.example`, `login:ip:${t}`, `ai:embedkey:${t}`, `search:user:${t}`];
    await row(gone[0]!);
    await row(gone[1]!, { lockedUntil: past(HOUR) }); // the lock ended too
    await row(gone[2]!, { lockedUntil: past(DAY) });
    await row(gone[3]!, { windowStart: past(25 * HOUR) });

    const kept = {
      window: `mail:day:${t}@x.example`, // a day-long window that began 20 h ago
      locked: `login:email:${t}-locked@x.example`, // window long over, lock still running
      resting: `ai:key:${t}`, // a resting AI key
      history: `ai:day:2026-10-01:${t}`, // usage history: ages out by itself after 30 days
      fresh: `public:ip:${t}`,
    };
    await row(kept.window, { windowStart: past(20 * HOUR), count: 9 });
    await row(kept.locked, { lockedUntil: future(HOUR), count: 0 });
    await row(kept.resting, { lockedUntil: future(5 * 60_000), count: 0 });
    await row(kept.history);
    await row(kept.fresh, { windowStart: past(60_000) });

    const result = await daily();
    expect(result.failed).toEqual([]);
    expect(result.cleaned.rateLimits).toBeGreaterThanOrEqual(4);

    expect(await prisma.rateLimit.count({ where: { key: { in: gone } } })).toBe(0);
    expect(await prisma.rateLimit.count({ where: { key: { in: Object.values(kept) } } })).toBe(5);
    // A kept counter still has its count — the sweep never "forgives" a live one.
    expect((await prisma.rateLimit.findUniqueOrThrow({ where: { key: kept.window } })).count).toBe(9);
  }, T);

  test("normal: invented-email login rows (GE-001) are gone a day later", async () => {
    const emails = Array.from({ length: 6 }, (_, i) => `nobody-${tag()}-${i}@x.example`);
    for (const email of emails) expect((await postLogin(app, email, "Wrong#Pass1")).status).toBe(401);
    const keys = emails.map((e) => `login:email:${e.toLowerCase()}`);
    expect(await prisma.rateLimit.count({ where: { key: { in: keys } } })).toBe(6);

    await prisma.rateLimit.updateMany({ where: { key: { in: keys } }, data: { windowStart: past(2 * DAY) } });
    await daily();
    expect(await prisma.rateLimit.count({ where: { key: { in: keys } } })).toBe(0);
  }, T);

  test("edge: the cleanup is the daily run's job — a login-time sweep deletes nothing of it", async () => {
    const key = `login:email:${tag()}@x.example`;
    await row(key);
    await sweepExpired();
    expect(await prisma.rateLimit.count({ where: { key } })).toBe(1);
  }, T);
});

// ============================================================ codes + tickets ===
describe("used and expired codes, expired setup tickets (GE-011)", () => {
  const code = (userId: string, over: { usedAt?: Date | null; expiresAt: Date }) =>
    prisma.verificationCode.create({
      data: { id: newId("verificationCode"), userId, email: `${userId}@test.example`, purpose: "verify_email", codeHash: "a".repeat(64), sentAt: past(3 * DAY), ...over },
    });

  test("normal: what can never work again is deleted; live and just-expired ones survive", async () => {
    const [u1, u2, u3, u4] = await Promise.all([mkUser(), mkUser(), mkUser(), mkUser()]);
    const keepMs = CODE_KEEP_HOURS * HOUR;
    const usedOld = await code(u1!.id, { usedAt: past(keepMs + HOUR), expiresAt: past(keepMs + 2 * HOUR) });
    const usedRecent = await code(u1!.id, { usedAt: past(HOUR), expiresAt: future(HOUR) });
    const expiredOld = await code(u2!.id, { expiresAt: past(keepMs + HOUR) });
    const expiredRecent = await code(u3!.id, { expiresAt: past(HOUR) });
    const live = await code(u4!.id, { expiresAt: future(600_000) });

    const t1 = await prisma.setupTicket.create({ data: { id: `old-${tag()}`, userId: u1!.id, createdAt: past(3 * DAY), expiresAt: past(keepMs + HOUR) } });
    const t2 = await prisma.setupTicket.create({ data: { id: `recent-${tag()}`, userId: u1!.id, createdAt: past(3 * DAY), expiresAt: past(HOUR) } });
    const t3 = await prisma.setupTicket.create({ data: { id: `live-${tag()}`, userId: u1!.id, createdAt: past(3 * DAY), expiresAt: future(HOUR) } });

    const result = await daily();
    expect(result.failed).toEqual([]);
    expect(result.cleaned.codes).toBeGreaterThanOrEqual(2);
    expect(result.cleaned.tickets).toBeGreaterThanOrEqual(1);

    const present = async (ids: string[]) => (await prisma.verificationCode.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((r) => r.id).sort();
    expect(await present([usedOld.id, usedRecent.id, expiredOld.id, expiredRecent.id, live.id])).toEqual(
      [usedRecent.id, expiredRecent.id, live.id].sort()
    );
    const tickets = (await prisma.setupTicket.findMany({ where: { id: { in: [t1.id, t2.id, t3.id] } }, select: { id: true } })).map((r) => r.id).sort();
    expect(tickets).toEqual([t2.id, t3.id].sort());
  }, T);
});

// ================================================================== uploads ===
describe("uploads past their day (GD-007, GA-005, GD-006)", () => {
  const upload = (key: string, over: { claimedAt?: Date | null; expiresAt: Date; kind?: "resume" | "exam" | "logo" }) =>
    prisma.upload.create({
      data: { key, kind: over.kind ?? "resume", contentType: "application/pdf", sizeBytes: 100, fileName: "cv.pdf", sha256: "b".repeat(64), claimedAt: over.claimedAt ?? null, createdAt: past(3 * DAY), expiresAt: over.expiresAt },
    });
  const tmp = () => `tmp/${tag()}${tag()}${tag()}`;
  const bytes = new Uint8Array(100);

  test("normal: expired rows go (file and row) — claimed or not; live ones and final files survive", async () => {
    const unclaimedOld = tmp();
    const claimedOld = tmp();
    const examOld = tmp();
    const unclaimedLive = tmp();
    const claimedLive = tmp();
    const finalKey = `resumes/u-${tag()}/${tag()}.pdf`;
    await upload(unclaimedOld, { expiresAt: past(HOUR) });
    await upload(claimedOld, { claimedAt: past(2 * HOUR), expiresAt: past(HOUR) });
    await upload(examOld, { kind: "exam", expiresAt: past(HOUR) });
    await upload(unclaimedLive, { expiresAt: future(HOUR) });
    await upload(claimedLive, { claimedAt: new Date(), expiresAt: future(HOUR) });
    for (const key of [unclaimedOld, claimedOld, examOld, unclaimedLive, claimedLive, finalKey]) fake.browserPut(key, bytes);

    const result = await daily();
    expect(result.failed).toEqual([]);
    expect(result.uploads).toBeGreaterThanOrEqual(3);

    const rows = (await prisma.upload.findMany({ where: { key: { in: [unclaimedOld, claimedOld, examOld, unclaimedLive, claimedLive] } } })).map((r) => r.key).sort();
    expect(rows).toEqual([unclaimedLive, claimedLive].sort());
    expect(fake.keys("tmp/").filter((k) => [unclaimedOld, claimedOld, examOld].includes(k))).toEqual([]);
    // A live upload's file and the claimed copy's final object are untouched.
    expect(fake.keys()).toEqual([unclaimedLive, claimedLive, finalKey].sort());
  }, T);

  test("edge: one file that can't be deleted keeps its row and does not stop the others (GD-005)", async () => {
    const bad = tmp();
    const good = tmp();
    await upload(bad, { expiresAt: past(2 * HOUR) }); // oldest first: it is met before `good`
    await upload(good, { expiresAt: past(HOUR) });
    fake.browserPut(bad, bytes);
    fake.browserPut(good, bytes);
    setStorage({
      ...fake,
      async delete(key) {
        if (key === bad) throw new Error("storage hiccup");
        return fake.delete(key);
      },
    });
    const errors = spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const result = await daily();
      expect(result.failed).toEqual([]);
    } finally {
      errors.mockRestore();
    }
    expect(await prisma.upload.findUnique({ where: { key: good } })).toBeNull();
    expect(fake.keys("tmp/")).toEqual([bad]);
    expect(await prisma.upload.findUnique({ where: { key: bad } })).not.toBeNull(); // tried again tomorrow
  }, T);
});

// =================================================================== emails ===
describe("EmailLog retention (GD-008)", () => {
  const mail = (createdAt: Date) =>
    prisma.emailLog.create({
      data: { id: newId("emailLog"), to: `${tag()}@x.example`, kind: "welcome", subject: "Hello", text: "Hi", status: "sent", sentAt: createdAt, createdAt },
    });

  test("normal: rows older than the retention are deleted; recent ones survive", async () => {
    const old = await mail(past((EMAIL_LOG_KEEP_DAYS + 1) * DAY));
    const nearly = await mail(past((EMAIL_LOG_KEEP_DAYS - 1) * DAY));
    const today = await mail(new Date());
    const result = await daily();
    expect(result.failed).toEqual([]);
    expect(result.cleaned.emailLog).toBeGreaterThanOrEqual(1);
    const ids = (await prisma.emailLog.findMany({ where: { id: { in: [old.id, nearly.id, today.id] } }, select: { id: true } })).map((r) => r.id).sort();
    expect(ids).toEqual([nearly.id, today.id].sort());
  }, T);
});

// ============================================== a sweep that survives itself ===
describe("one failing step, and the time budget (GD-005, GC-009, GD-016)", () => {
  test("a step that throws is logged and the steps after it still run", async () => {
    const oldMail = await prisma.emailLog.create({
      data: { id: newId("emailLog"), to: `${tag()}@x.example`, kind: "welcome", subject: "Old", text: "Old", status: "sent", sentAt: past((EMAIL_LOG_KEEP_DAYS + 5) * DAY), createdAt: past((EMAIL_LOG_KEEP_DAYS + 5) * DAY) },
    });
    // The client builds a model object on every access, so the model itself is swapped.
    const model = prisma.notification;
    Object.defineProperty(prisma, "notification", {
      configurable: true,
      get: () => ({
        deleteMany: async () => {
          throw new Error("database hiccup");
        },
      }),
    });
    const errors = spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const result = await daily();
      expect(result.failed).toContain("notifications");
    } finally {
      Object.defineProperty(prisma, "notification", { configurable: true, get: () => model });
      errors.mockRestore();
    }
    // "email log" comes after "notifications" in the run: it still happened.
    expect(await prisma.emailLog.findUnique({ where: { id: oldMail.id } })).toBeNull();
  }, T);

  test("a run with no time left starts no step — nothing is deleted, the skips are listed", async () => {
    const key = `login:email:${tag()}@x.example`;
    await prisma.rateLimit.create({ data: { key, count: 1, windowStart: past(3 * DAY) } });
    const result = await daily({ budgetMs: 0 });
    expect(result.skipped).toEqual(expect.arrayContaining(["rate limits", "codes", "uploads", "email log", "scores", "emails", "health"]));
    expect(result.failed).toEqual([]);
    expect(await prisma.rateLimit.count({ where: { key } })).toBe(1);
    // …and the same row goes with a normal budget.
    expect((await daily()).skipped).toEqual([]);
    expect(await prisma.rateLimit.count({ where: { key } })).toBe(0);
  }, T);

  test("the route answers with what was cleaned, failed and skipped", async () => {
    const res = await request(app).get("/api/internal/sweep").set("Authorization", `Bearer ${TEST_CRON_SECRET}`);
    expect(res.status).toBe(200);
    expect(res.body.cleaned).toEqual({ rateLimits: expect.any(Number), codes: expect.any(Number), tickets: expect.any(Number), emailLog: expect.any(Number) });
    expect(res.body.failed).toEqual([]);
    expect(res.body.skipped).toEqual([]);
  }, T);

  test("a closed job's exam files: one that can't be deleted does not stop the others", async () => {
    const { job, batch } = await mkExamJob();
    await prisma.job.update({ where: { id: job.id }, data: { status: "closed", closedAt: new Date() } });
    const second = await prisma.examImport.create({ data: { ...(await prisma.examImport.findUniqueOrThrow({ where: { id: batch.id } })), id: newId("examImport") } });
    const bad = `exams/${job.id}/bad.xlsx`;
    const good = `exams/${job.id}/good.xlsx`;
    await prisma.examImport.update({ where: { id: batch.id }, data: { fileKey: bad } });
    await prisma.examImport.update({ where: { id: second.id }, data: { fileKey: good } });
    fake.browserPut(bad, new Uint8Array(10));
    fake.browserPut(good, new Uint8Array(10));
    setStorage({
      ...fake,
      async delete(key) {
        if (key === bad) throw new Error("storage hiccup");
        return fake.delete(key);
      },
    });
    const errors = spyOn(console, "error").mockImplementation(() => undefined);
    try {
      expect(await sweepExamFiles()).toBe(1);
    } finally {
      errors.mockRestore();
    }
    expect(fake.keys(`exams/${job.id}/`)).toEqual([bad]);
    expect((await prisma.examImport.findUniqueOrThrow({ where: { id: second.id } })).fileKey).toBeNull();
    expect((await prisma.examImport.findUniqueOrThrow({ where: { id: batch.id } })).fileKey).toBe(bad);
  }, T);
});

// ============================================== a saved resume is never a 500 ===
describe("a storage hiccup after the resume is saved (GA-013)", () => {
  async function candidate() {
    const user = await mkLoginUser();
    const res = await postLogin(app, user.email, TEST_PASSWORD);
    return { id: user.id, cookie: cookieOf(res) };
  }
  async function stage(cookie: string, file: string) {
    const bytes = mustFixture("resume", file);
    const presign = await request(app)
      .post("/api/uploads/presign")
      .set("Cookie", cookie)
      .send({ kind: "resume", fileName: file, contentType: "application/pdf", size: bytes.length });
    expect(presign.status).toBe(200);
    fake.browserPut(presign.body.key, bytes);
    const confirm = await request(app).post("/api/uploads/confirm").set("Cookie", cookie).send({ key: presign.body.key, acceptWarning: true });
    expect(confirm.status).toBe(200);
    return presign.body.key as string;
  }
  const failingDelete = (match: (key: string) => boolean) =>
    setStorage({
      ...fake,
      async delete(key) {
        if (match(key)) throw new Error("storage hiccup");
        return fake.delete(key);
      },
    });

  test("the tmp file can't be deleted: the resume is still saved (200, not 500)", async () => {
    const me = await candidate();
    const key = await stage(me.cookie, "A01_standard_one_page.pdf");
    failingDelete((k) => k.startsWith("tmp/"));
    const res = await request(app).put("/api/me/resume").set("Cookie", me.cookie).send({ key });
    expect(res.status).toBe(200);
    const profile = await prisma.candidateProfile.findUniqueOrThrow({ where: { userId: me.id }, include: { resume: true } });
    expect(profile.resume?.key).toBe(res.body.key);
    // The leftover is the sweep's job: its row is still there to find it.
    expect(await prisma.upload.findUnique({ where: { key } })).not.toBeNull();
  }, T);

  test("the replaced resume's file can't be deleted: the new one is still saved", async () => {
    const me = await candidate();
    const first = await request(app).put("/api/me/resume").set("Cookie", me.cookie).send({ key: await stage(me.cookie, "A01_standard_one_page.pdf") });
    expect(first.status).toBe(200);
    failingDelete((k) => k.startsWith("resumes/"));
    const second = await request(app).put("/api/me/resume").set("Cookie", me.cookie).send({ key: await stage(me.cookie, "A07_sparse_fresher.pdf") });
    expect(second.status).toBe(200);
    expect(second.body.key).not.toBe(first.body.key);
  }, T);
});
