// The super-admin's matching lists and timers (phases.md B17):
// /api/super/lookups and /api/super/settings.
import { beforeAll, describe, expect, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { loginAs, sessionCookieOf } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { mkCompany } from "./helpers/factory.js";

const app = createApp();
const T = 60_000;
let rhea = "";

beforeAll(async () => {
  await resetAndSeed();
  rhea = await sessionCookieOf("u-super-1");
}, DB_TIMEOUT);

const get = (path: string, cookie = rhea) => request(app).get(path).set("Cookie", cookie);
const add = (list: string, value: unknown) => request(app).post(`/api/super/lookups/${list}`).set("Cookie", rhea).send({ value });
const remove = (list: string, value: string) =>
  request(app).delete(`/api/super/lookups/${list}`).query({ value }).set("Cookie", rhea);
const patch = (body: object) => request(app).patch("/api/super/settings").set("Cookie", rhea).send(body);

const TIMERS = {
  otpTtlMinutes: 10,
  otpResendSeconds: 60,
  otpMaxAttempts: 5,
  unverifiedTtlHours: 24,
  pendingTtlDays: 5,
  rejectCooldownHours: 24,
  superadminMaxAttempts: 3,
  superadminLockMinutes: 5,
};

describe("who may call it", () => {
  test(
    "no session 401; a company admin and a recruiter 403",
    async () => {
      for (const path of ["/api/super/lookups", "/api/super/settings"]) {
        expect((await request(app).get(path)).status).toBe(401);
        for (const email of ["neha@hirelens.com", "amit@hirelens.com"]) {
          expect((await get(path, await loginAs(app, email))).status).toBe(403);
        }
      }
      expect((await request(app).post("/api/super/lookups/sharedHosts").send({ value: "x.example" })).status).toBe(401);
      expect((await request(app).patch("/api/super/settings").send(TIMERS)).status).toBe(401);
    },
    T
  );
});

describe("the lists", () => {
  test(
    "reading: the three editable lists, sorted — never the two-part endings",
    async () => {
      const res = await get("/api/super/lookups");
      expect(res.status).toBe(200);
      expect(Object.keys(res.body).sort()).toEqual(["freeEmailDomains", "nameStopwords", "sharedHosts"]);
      expect(res.body.freeEmailDomains).toContain("gmail.com");
      expect(res.body.sharedHosts).toContain("sites.google.com");
      expect(res.body.nameStopwords).toEqual([...res.body.nameStopwords].sort((a: string, b: string) => a.localeCompare(b)));
    },
    T
  );

  test(
    "a free email provider is added (cleaned up) and removed, each with an audit row",
    async () => {
      const added = await add("freeEmailDomains", "  https://www.FastMail.com/login ");
      expect(added.status).toBe(201);
      expect(added.body.freeEmailDomains).toContain("fastmail.com");
      expect(added.body.companiesUpdated).toBe(0);
      expect(await prisma.freeEmailDomain.count({ where: { value: "fastmail.com" } })).toBe(1);

      expect((await add("freeEmailDomains", "fastmail.com")).status).toBe(409);

      const removed = await remove("freeEmailDomains", "fastmail.com");
      expect(removed.status).toBe(200);
      expect(removed.body.freeEmailDomains).not.toContain("fastmail.com");
      expect((await remove("freeEmailDomains", "fastmail.com")).status).toBe(404);

      const rows = await prisma.auditLog.findMany({ where: { targetId: "freeEmailDomains" }, orderBy: { createdAt: "asc" } });
      expect(rows.map((r) => r.action)).toEqual(["lookup.added", "lookup.removed"]);
      expect(rows[0]!.actorId).toBe("u-super-1");
    },
    T
  );

  test(
    "values that aren't a domain or a single word are refused",
    async () => {
      for (const value of ["", "   ", "not a domain", "localhost"]) {
        expect((await add("sharedHosts", value)).status).toBe(400);
      }
      for (const value of ["two words", "semi;colon", ""]) {
        expect((await add("nameStopwords", value)).status).toBe(400);
      }
      expect((await add("secondLevelSuffixes", "co.xx")).status).toBe(400);
      expect((await add("sharedHosts", 42)).status).toBe(400);
    },
    T
  );

  test(
    "a new shared host re-keys the companies on it",
    async () => {
      const { company } = await mkCompany({
        name: "Pottery Corner",
        nameKey: "pottery corner",
        website: "https://potterycorner.bigcartel.example/shop",
        domainKey: "bigcartel.example",
        status: "active",
        approvedAt: new Date(),
      });
      const res = await add("sharedHosts", "bigcartel.example");
      expect(res.status).toBe(201);
      expect(res.body.companiesUpdated).toBe(1);
      const after = await prisma.company.findUniqueOrThrow({ where: { id: company.id } });
      expect(after.domainKey).toBe("potterycorner.bigcartel.example/shop");
      expect(after.sharedHost).toBe(true);

      // Taking it out again puts the old key back.
      const back = await remove("sharedHosts", "bigcartel.example");
      expect(back.body.companiesUpdated).toBe(1);
      const restored = await prisma.company.findUniqueOrThrow({ where: { id: company.id } });
      expect(restored.domainKey).toBe("bigcartel.example");
      expect(restored.sharedHost).toBe(false);
    },
    T
  );

  test(
    "removing a shared host that two companies sit on is refused, and nothing changes",
    async () => {
      const a = await mkCompany({
        name: "Alpha Tutors",
        nameKey: "alpha tutors",
        website: "https://sites.google.com/view/alpha-tutors",
        domainKey: "sites.google.com/view/alpha-tutors",
        sharedHost: true,
        status: "active",
        approvedAt: new Date(),
      });
      const res = await remove("sharedHosts", "sites.google.com");
      expect(res.status).toBe(409);
      expect(res.body.error.message).toContain("look like the same company");
      expect(await prisma.sharedHost.count({ where: { value: "sites.google.com" } })).toBe(1);
      const after = await prisma.company.findUniqueOrThrow({ where: { id: a.company.id } });
      expect(after.domainKey).toBe("sites.google.com/view/alpha-tutors");
      expect(await prisma.auditLog.count({ where: { targetId: "sharedHosts", action: "lookup.removed", summary: { contains: "sites.google.com" } } })).toBe(0);
    },
    T
  );

  test(
    "a new ignored word re-keys names, and is refused when two companies would get the same name",
    async () => {
      const one = await mkCompany({ name: "Zephyr Holdings", nameKey: "zephyr holdings", status: "active", approvedAt: new Date() });
      const ok = await add("nameStopwords", "Holdings");
      expect(ok.status).toBe(201);
      expect(ok.body.nameStopwords).toContain("holdings");
      expect((await prisma.company.findUniqueOrThrow({ where: { id: one.company.id } })).nameKey).toBe("zephyr");

      await mkCompany({ name: "Quartz", nameKey: "quartz", status: "active", approvedAt: new Date() });
      await mkCompany({ name: "Quartz Foods", nameKey: "quartz foods", status: "pending" });
      const clash = await add("nameStopwords", "foods");
      expect(clash.status).toBe(409);
      expect(clash.body.error.message).toContain("Quartz");
      expect(await prisma.companyNameStopword.count({ where: { value: "foods" } })).toBe(0);
    },
    T
  );

  test(
    "a rejected company never blocks an edit",
    async () => {
      await mkCompany({ name: "Onyx", nameKey: "onyx", status: "active", approvedAt: new Date() });
      await mkCompany({ name: "Onyx Bakers", nameKey: "onyx bakers", status: "rejected", rejectionReason: "Duplicate registration." });
      expect((await add("nameStopwords", "bakers")).status).toBe(201);
    },
    T
  );
});

describe("the timers", () => {
  test(
    "reading: the eight timers, never the AI limits",
    async () => {
      const res = await get("/api/super/settings");
      expect(res.status).toBe(200);
      expect(res.body).toEqual(TIMERS);
    },
    T
  );

  test(
    "a change is saved, used at once and audited; saving the same again logs nothing",
    async () => {
      const res = await patch({ ...TIMERS, otpTtlMinutes: 15, pendingTtlDays: 7 });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ...TIMERS, otpTtlMinutes: 15, pendingTtlDays: 7 });
      expect((await get("/api/super/settings")).body.otpTtlMinutes).toBe(15);

      const rows = await prisma.auditLog.findMany({ where: { targetId: "timers" } });
      expect(rows).toHaveLength(1);
      expect(rows[0]!.summary).toContain("otpTtlMinutes 10 → 15");
      expect(rows[0]!.summary).toContain("pendingTtlDays 5 → 7");

      await patch({ ...TIMERS, otpTtlMinutes: 15, pendingTtlDays: 7 });
      expect(await prisma.auditLog.count({ where: { targetId: "timers" } })).toBe(1);
      // The AI limits live on their own page and are untouched.
      expect((await get("/api/super/ai")).body.settings.aiDailyCalls).toBe(1000);
      await patch(TIMERS);
    },
    T
  );

  test(
    "zero, a fraction, too much, text and a missing timer are refused",
    async () => {
      for (const body of [
        { ...TIMERS, otpTtlMinutes: 0 },
        { ...TIMERS, otpTtlMinutes: 1.5 },
        { ...TIMERS, otpTtlMinutes: 61 },
        { ...TIMERS, otpMaxAttempts: 2 },
        { ...TIMERS, pendingTtlDays: "5" },
        { ...TIMERS, superadminLockMinutes: -1 },
        // The only super-admin door can't be shut by one typo (audit GE-007).
        { ...TIMERS, superadminMaxAttempts: 1 },
        { ...TIMERS, superadminMaxAttempts: 2 },
        { ...TIMERS, superadminLockMinutes: 61 },
        { ...TIMERS, superadminLockMinutes: 1440 },
        { otpTtlMinutes: 10 },
      ]) {
        expect((await patch(body)).status).toBe(400);
      }
      expect((await get("/api/super/settings")).body).toEqual(TIMERS);
      // The edges themselves are allowed.
      expect((await patch({ ...TIMERS, superadminMaxAttempts: 3, superadminLockMinutes: 60 })).status).toBe(200);
      await patch(TIMERS);
    },
    T
  );
});
