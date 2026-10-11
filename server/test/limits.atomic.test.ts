// Limits that tries sent at the same instant can't outrun (audit GB-001,
// GC-005, GE-003, GA-011). Every limit counts a use with ONE atomic statement
// BEFORE the action happens, so a burst gets exactly as many through as the
// rule allows — never "all of them passed the lock check first".
//
// The bursts are large (40 / 20 / 12) on purpose: with a handful of cold
// database connections the calls are served one by one and the race hides.
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { HttpError } from "../src/lib/errors.js";
import { hashPassword } from "../src/lib/password.js";
import { limitKey, spend, type LimitRule } from "../src/lib/rateLimit.js";
import { queryVector } from "../src/services/embeddings.js";
import { judgeResume } from "../src/services/scoring.js";
import { setHumanChecker } from "../src/lib/turnstile.js";
import { useFakeAi, useFakeEmbeddings } from "./helpers/ai.js";
import { clearRateLimits, cookieOf, DEMO_PASSWORD, postLogin } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { mustFixture } from "./helpers/fakeStorage.js";

const app = createApp();
const T = DB_TIMEOUT;
const MINUTE = 60_000;

beforeAll(async () => {
  await resetAndSeed();
}, T);
beforeEach(async () => {
  await clearRateLimits();
  useFakeAi();
  useFakeEmbeddings();
});
afterEach(() => setHumanChecker(undefined));

const tooMany = () => new HttpError(429, "Too many.", "Wait.");
const rule = (limit: number): LimitRule => ({ limit, windowMs: 60 * MINUTE, lockMs: 60 * MINUTE });
const outcome = (p: Promise<void>) =>
  p.then(
    () => "passed" as const,
    (e: unknown) => (e instanceof HttpError && e.status === 429 ? ("refused" as const) : Promise.reject(e))
  );
const setting = (key: string, value: number) => prisma.platformSetting.upsert({ where: { key }, create: { key, value }, update: { value } });

describe("spend() counts before it lets the action happen", () => {
  test("40 uses at the same instant on a limit of 3: exactly 3 pass, the rest get a 429 with a wait", async () => {
    const results = await Promise.all(Array.from({ length: 40 }, () => outcome(spend([["test:burst:one", rule(3)]], tooMany))));
    expect(results.filter((r) => r === "passed").length).toBe(3);
    expect(results.filter((r) => r === "refused").length).toBe(37);
    const row = await prisma.rateLimit.findUniqueOrThrow({ where: { key: "test:burst:one" } });
    expect(row.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
    const wait = await spend([["test:burst:one", rule(3)]], tooMany).catch((e: HttpError) => e.retryAfter);
    expect(wait).toBeGreaterThan(0);
  }, T);

  test("two keys: the tighter one decides, and the looser one is not left charged for refused uses", async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => outcome(spend([["test:burst:wide", rule(100)], ["test:burst:narrow", rule(2)]], tooMany)))
    );
    expect(results.filter((r) => r === "passed").length).toBe(2);
    const wide = await prisma.rateLimit.findUniqueOrThrow({ where: { key: "test:burst:wide" } });
    expect(wide.count).toBe(2);
    expect(wide.lockedUntil).toBeNull();
  }, T);

  test("a use that fills the limit is still allowed; the next one is refused; a limit of 1 allows one", async () => {
    for (let i = 0; i < 3; i++) await spend([["test:fill", rule(3)]], tooMany);
    expect(await outcome(spend([["test:fill", rule(3)]], tooMany))).toBe("refused");
    expect(await outcome(spend([["test:one", rule(1)]], tooMany))).toBe("passed");
    expect(await outcome(spend([["test:one", rule(1)]], tooMany))).toBe("refused");
  }, T);

  test("a window that has ended starts counting again", async () => {
    for (let i = 0; i < 3; i++) await spend([["test:window", rule(3)]], tooMany);
    await prisma.rateLimit.update({
      where: { key: "test:window" },
      data: { windowStart: new Date(Date.now() - 2 * 60 * MINUTE), lockedUntil: new Date(Date.now() - MINUTE) },
    });
    expect(await outcome(spend([["test:window", rule(3)]], tooMany))).toBe("passed");
  }, T);
});

describe("the hourly search and the daily resume analysis", () => {
  test("a burst of new searches by one person: only the hour's allowance reaches the AI", async () => {
    await setting("aiSearchesPerHour", 3);
    const burst = await Promise.all(Array.from({ length: 12 }, (_, i) => queryVector(`distinct payments query ${i}`, "u-cand-burst")));
    expect(burst.filter((r) => r.state === "used").length).toBe(3);
    expect(burst.filter((r) => r.state === "limit").length).toBe(9);
  }, T);

  test("a burst of resume analyses by one candidate: only the day's allowance is asked", async () => {
    await setting("aiResumeFilesPerDay", 2);
    const bytes = mustFixture("resume", "A01_standard_one_page.pdf");
    const burst = await Promise.all(Array.from({ length: 10 }, () => judgeResume("u-cand-burst", bytes)));
    expect(burst.filter((v) => !(v.kind === "unscored" && v.why === "limit")).length).toBe(2);
    expect(burst.filter((v) => v.kind === "unscored" && v.why === "limit").length).toBe(8);
  }, T);
});

describe("changing a password", () => {
  const change = (cookie: string, body: object) => request(app).post("/api/me/password").set("Cookie", cookie).send(body);

  test("20 wrong current passwords at the same instant: only five are compared, the rest are refused", async () => {
    const cookie = cookieOf(await postLogin(app, "sara@hirelens.com", DEMO_PASSWORD));
    const burst = await Promise.all(
      Array.from({ length: 20 }, (_, i) => change(cookie, { currentPassword: `Wrong#Guess${i}`, newPassword: "Brand#New2026" }))
    );
    expect(burst.filter((r) => r.status === 400).length).toBe(5);
    expect(burst.filter((r) => r.status === 429).length).toBe(15);
    // The right one is refused too until the lock ends; nothing changed.
    const right = await change(cookie, { currentPassword: DEMO_PASSWORD, newPassword: "Brand#New2026" });
    expect(right.status).toBe(429);
    expect(Number(right.headers["retry-after"])).toBeGreaterThan(0);
  }, T);

  test("the right current password with a weak new one does not use up the allowance", async () => {
    const cookie = cookieOf(await postLogin(app, "sara@hirelens.com", DEMO_PASSWORD));
    for (let i = 0; i < 7; i++) {
      const res = await change(cookie, { currentPassword: DEMO_PASSWORD, newPassword: "short" });
      expect(res.status).toBe(400);
    }
    const row = await prisma.rateLimit.findUnique({ where: { key: limitKey.passwordChange("u-rec-2") } });
    expect(row?.lockedUntil ?? null).toBeNull();
    expect(row?.count ?? 0).toBe(0);
  }, T);

  test("a wrong try and then the right password still works, and clears the count", async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "karan@example.com" } });
    const cookie = cookieOf(await postLogin(app, user.email, DEMO_PASSWORD));
    try {
      expect((await change(cookie, { currentPassword: "Wrong#Guess1", newPassword: "Brand#New2026" })).status).toBe(400);
      expect((await change(cookie, { currentPassword: DEMO_PASSWORD, newPassword: "Brand#New2026" })).status).toBe(200);
      expect(await prisma.rateLimit.count({ where: { key: limitKey.passwordChange(user.id) } })).toBe(0);
    } finally {
      await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(DEMO_PASSWORD) } });
    }
  }, T);
});

describe("the hidden gate", () => {
  const gate = (passphrase: string) => request(app).post("/api/auth/superadmin").send({ passphrase, turnstileToken: "a-real-person" });
  const gateRow = () => prisma.superadminGate.findUniqueOrThrow({ where: { id: 1 } });

  beforeEach(async () => {
    setHumanChecker(async () => true);
    await prisma.superadminGate.update({ where: { id: 1 }, data: { failures: 0, lockedUntil: null } });
  });

  test("12 wrong passphrases at the same instant: only the three allowed are compared (and logged), then the gate is locked", async () => {
    const before = await prisma.auditLog.count({ where: { action: "superadmin.login-failed" } });
    const burst = await Promise.all(Array.from({ length: 12 }, (_, i) => gate(`wrong-passphrase-${i}`)));
    expect(burst.every((r) => r.status === 401)).toBe(true);
    expect(await prisma.auditLog.count({ where: { action: "superadmin.login-failed" } })).toBe(before + 3);
    expect(await prisma.auditLog.count({ where: { action: "superadmin.gate-locked" } })).toBeGreaterThanOrEqual(1);
    const row = await gateRow();
    expect(row.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
  }, T);

  test("a refused try at a locked gate leaves nothing counted against the address", async () => {
    await prisma.superadminGate.update({ where: { id: 1 }, data: { lockedUntil: new Date(Date.now() + 5 * MINUTE) } });
    for (let i = 0; i < 12; i++) expect((await gate("whatever")).status).toBe(401);
    expect(await prisma.rateLimit.count({ where: { key: { startsWith: "gate:ip:" }, count: { gt: 0 } } })).toBe(0);
  }, T);

  test("a missing gate row does not shut the owner out (only the per-address rule applies)", async () => {
    const saved = await gateRow();
    await prisma.superadminGate.delete({ where: { id: 1 } });
    try {
      expect((await gate("wrong-passphrase")).status).toBe(401);
      expect((await gate("wrong-passphrase-again")).status).toBe(401);
    } finally {
      await prisma.superadminGate.create({ data: { id: 1, failures: saved.failures, lockedUntil: saved.lockedUntil } });
    }
  }, T);
});
