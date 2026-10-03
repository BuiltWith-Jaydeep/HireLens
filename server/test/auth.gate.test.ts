// POST /api/auth/superadmin — the hidden gate on the server
// (signup-and-approval-flow.md §11; pulled into B5 by the owner).
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { config, loadConfig } from "../src/config.js";
import { clearRateLimits, cookieOf, DEMO_PASSWORD, expectNoSecrets, postLogin, sessionSetCookie } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { TEST_GATE_PASSPHRASE } from "./helpers/env.js";
import { past } from "./helpers/factory.js";

const app = createApp();
const T = 60_000;
const NOPE = { error: { message: "Not available." } };

const gate = (passphrase: unknown, target = app) => request(target).post("/api/auth/superadmin").send({ passphrase });
const openGate = () => prisma.superadminGate.update({ where: { id: 1 }, data: { failures: 0, lockedUntil: null } });
const auditCount = (action: string) => prisma.auditLog.count({ where: { action } });

beforeAll(resetAndSeed, DB_TIMEOUT);
beforeEach(async () => {
  await clearRateLimits();
  await openGate();
});

describe("the right passphrase", () => {
  test("opens a super-admin session with the same kind of cookie", async () => {
    const before = await auditCount("superadmin.login");
    const res = await gate(TEST_GATE_PASSPHRASE);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: "u-super-1", role: "superadmin", companyId: null, status: "active" });
    expect(res.body.company).toBeNull();
    expectNoSecrets(res.body);
    const line = sessionSetCookie(res)!;
    expect(line).toContain("HttpOnly");
    expect(line).toContain("SameSite=Lax");

    const me = await request(app).get("/api/auth/me").set("Cookie", cookieOf(res));
    expect(me.body.user.role).toBe("superadmin");

    expect(await auditCount("superadmin.login")).toBe(before + 1);
    const row = await prisma.auditLog.findFirstOrThrow({ where: { action: "superadmin.login" }, orderBy: { createdAt: "desc" } });
    expect(row).toMatchObject({ actorId: "u-super-1", actorRole: "superadmin", targetType: "session", summary: "Opened the super-admin panel." });
  }, T);

  test("clears the wrong tries counted so far", async () => {
    await gate("wrong one");
    await gate("wrong two");
    expect((await prisma.superadminGate.findUniqueOrThrow({ where: { id: 1 } })).failures).toBe(2);
    expect((await gate(TEST_GATE_PASSPHRASE)).status).toBe(200);
    expect(await prisma.superadminGate.findUniqueOrThrow({ where: { id: 1 } })).toMatchObject({ failures: 0, lockedUntil: null });
  }, T);
});

describe("every refusal is the same silent answer", () => {
  test("a wrong passphrase: 401 'Not available.', no cookie, a failure counted and audited", async () => {
    const before = await auditCount("superadmin.login-failed");
    const res = await gate("definitely not it");
    expect(res.status).toBe(401);
    expect(res.body).toEqual(NOPE);
    expect(sessionSetCookie(res)).toBeUndefined();
    expect((await prisma.superadminGate.findUniqueOrThrow({ where: { id: 1 } })).failures).toBe(1);

    expect(await auditCount("superadmin.login-failed")).toBe(before + 1);
    const row = await prisma.auditLog.findFirstOrThrow({ where: { action: "superadmin.login-failed" }, orderBy: { createdAt: "desc" } });
    expect(row).toMatchObject({ actorId: null, actorName: "HireLens", actorRole: "system", targetType: "session", companyId: null });
    // The audit row never holds what was typed.
    expect(JSON.stringify(row)).not.toContain("definitely not it");
  }, T);

  test("malformed bodies get the same answer as a wrong passphrase", async () => {
    const bodies: unknown[] = [{}, { passphrase: "" }, { passphrase: null }, { passphrase: 12345 }, { passphrase: ["x"] }, { passphrase: { $ne: "" } }, { passphrase: "x".repeat(5000) }, { password: TEST_GATE_PASSPHRASE }];
    for (const body of bodies) {
      await openGate();
      const res = await request(app).post("/api/auth/superadmin").send(body as object);
      expect(res.status).toBe(401);
      expect(res.body).toEqual(NOPE);
    }
  }, T);

  test("3 wrong tries shut the gate for 5 minutes — even for the right passphrase", async () => {
    const locks = await auditCount("superadmin.gate-locked");
    for (let i = 0; i < 3; i++) expect((await gate(`wrong ${i}`)).body).toEqual(NOPE);

    const row = await prisma.superadminGate.findUniqueOrThrow({ where: { id: 1 } });
    const minutes = (row.lockedUntil!.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(4.5);
    expect(minutes).toBeLessThanOrEqual(5);
    expect(row.failures).toBe(0);
    expect(await auditCount("superadmin.gate-locked")).toBe(locks + 1);

    const right = await gate(TEST_GATE_PASSPHRASE);
    expect(right.status).toBe(401);
    expect(right.body).toEqual(NOPE);
    expect(sessionSetCookie(right)).toBeUndefined();

    // The lock is a database row: a new app instance (a restart, another function) sees it.
    expect((await gate(TEST_GATE_PASSPHRASE, createApp())).status).toBe(401);

    // When the lock has run out, the right passphrase works again.
    await prisma.superadminGate.update({ where: { id: 1 }, data: { lockedUntil: past(1000) } });
    expect((await gate(TEST_GATE_PASSPHRASE)).status).toBe(200);
  }, T);

  test("tries while the gate is locked are not counted or audited", async () => {
    for (let i = 0; i < 3; i++) await gate(`wrong ${i}`);
    const failed = await auditCount("superadmin.login-failed");
    await gate("during the lock");
    await gate(TEST_GATE_PASSPHRASE);
    expect(await auditCount("superadmin.login-failed")).toBe(failed);
    expect((await prisma.superadminGate.findUniqueOrThrow({ where: { id: 1 } })).failures).toBe(0);
  }, T);

  test("simultaneous wrong tries are all counted", async () => {
    const results = await Promise.all([gate("a"), gate("b")]);
    expect(results.every((r) => r.status === 401)).toBe(true);
    expect((await prisma.superadminGate.findUniqueOrThrow({ where: { id: 1 } })).failures).toBe(2);
  }, T);

  test("one address is cut off after 10 wrong tries, whatever the gate's own lock says", async () => {
    for (let i = 0; i < 10; i++) {
      await openGate();
      expect((await gate(`wrong ${i}`)).status).toBe(401);
    }
    await openGate();
    const res = await gate(TEST_GATE_PASSPHRASE);
    expect(res.status).toBe(401);
    expect(res.body).toEqual(NOPE);
    expect((await prisma.rateLimit.findUniqueOrThrow({ where: { key: (await prisma.rateLimit.findFirstOrThrow({ where: { key: { startsWith: "gate:ip:" } } })).key } })).lockedUntil).not.toBeNull();
  }, T);
});

describe("no passphrase hash configured", () => {
  const real = config.superadminPassphraseHash;
  afterEach(() => {
    config.superadminPassphraseHash = real;
  });

  test("the gate never opens", async () => {
    config.superadminPassphraseHash = null;
    for (const passphrase of [TEST_GATE_PASSPHRASE, "", "anything"]) {
      await openGate();
      const res = await gate(passphrase);
      expect(res.status).toBe(401);
      expect(res.body).toEqual(NOPE);
    }
  }, T);

  test("config: empty = off, the printed base64 value and a raw bcrypt hash both load, anything else is refused at start-up", () => {
    const base = { JWT_SECRET: "x".repeat(48), DATABASE_URL: "postgresql://u:p@localhost/db", S3_ENDPOINT: "https://s3.eu-central-003.backblazeb2.com", S3_REGION: "eu-central-003", S3_BUCKET: "b", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s" };
    const hash = "$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234";
    expect(loadConfig(base).superadminPassphraseHash).toBeNull();
    expect(loadConfig({ ...base, SUPERADMIN_PASSPHRASE_HASH: "" }).superadminPassphraseHash).toBeNull();
    expect(loadConfig({ ...base, SUPERADMIN_PASSPHRASE_HASH: hash }).superadminPassphraseHash).toBe(hash);
    expect(loadConfig({ ...base, SUPERADMIN_PASSPHRASE_HASH: Buffer.from(hash).toString("base64") }).superadminPassphraseHash).toBe(hash);
    expect(() => loadConfig({ ...base, SUPERADMIN_PASSPHRASE_HASH: "my plain passphrase" })).toThrow(/SUPERADMIN_PASSPHRASE_HASH/);
    expect(() => loadConfig({ ...base, JWT_EXPIRES_IN: "soon" })).toThrow(/JWT_EXPIRES_IN/);
    expect(loadConfig({ ...base, JWT_EXPIRES_IN: "12h" }).sessionTtlSeconds).toBe(43_200);
  });
});

describe("the gate is the super-admin's ONLY door", () => {
  test("the normal login refuses the super-admin, with any password — including the passphrase", async () => {
    const superadmin = await prisma.user.findUniqueOrThrow({ where: { id: "u-super-1" } });
    expect(superadmin.passwordHash).toBeNull();
    for (const password of [DEMO_PASSWORD, TEST_GATE_PASSPHRASE]) {
      const res = await postLogin(app, superadmin.email, password);
      expect(res.status).toBe(401);
      expect(res.body.error.message).toBe("Invalid credentials.");
      await clearRateLimits();
    }
  }, T);

  test("a disabled or deleted super-admin can't be reached through the gate either", async () => {
    await prisma.user.update({ where: { id: "u-super-1" }, data: { status: "disabled" } });
    expect((await gate(TEST_GATE_PASSPHRASE)).body).toEqual(NOPE);
    await prisma.user.update({ where: { id: "u-super-1" }, data: { status: "active" } });
    expect((await gate(TEST_GATE_PASSPHRASE)).status).toBe(200);
  }, T);

  test("the gate is not reachable with GET, and a request from another site is refused", async () => {
    expect((await request(app).get("/api/auth/superadmin")).status).toBe(404);
    const res = await request(app).post("/api/auth/superadmin").set("Origin", "https://evil.example.com").send({ passphrase: TEST_GATE_PASSPHRASE });
    expect(res.status).toBe(403);
  }, T);
});
