// The audit log's filters (who · kind · period · company) on /api/audit, and the
// super-admin's Excel export /api/super/audit/export (every matching row, with
// the company's name; the export itself is written to the log).
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { clearRateLimits, sessionCookieOf } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { newId, past } from "./helpers/factory.js";

const app = createApp();
const T = DB_TIMEOUT;
const DAY = 86_400_000;
let neha: string; // admin of co-1
let amit: string; // recruiter of co-1
let priya: string; // candidate
let rhea: string; // the super-admin

beforeAll(async () => {
  await resetAndSeed();
  neha = await sessionCookieOf("u-admin-1");
  amit = await sessionCookieOf("u-rec-1");
  priya = await sessionCookieOf("u-cand-1");
  rhea = await sessionCookieOf("u-super-1");
}, T);

beforeEach(clearRateLimits);

const get = (path: string, cookie?: string) => request(app).get(path).set("Cookie", cookie ?? "");

const mark = `flt${Date.now()}`;
const row = (over: { companyId: string; action: string; actorRole: "admin" | "superadmin" | "system"; summary: string; age?: number }) => ({
  id: newId("auditLog"),
  actorName: "Filter Tester",
  actorRole: over.actorRole,
  companyId: over.companyId,
  action: over.action,
  targetType: "company" as const,
  targetId: over.companyId,
  summary: `${over.summary} ${mark}`,
  createdAt: past(over.age ?? 60_000),
});

describe("audit filters", () => {
  beforeAll(async () => {
    await prisma.auditLog.createMany({
      data: [
        row({ companyId: "co-1", action: "company.profile-updated", actorRole: "admin", summary: "A" }),
        row({ companyId: "co-1", action: "job.published", actorRole: "admin", summary: "B" }),
        row({ companyId: "co-2", action: "industry.updated", actorRole: "superadmin", summary: "C" }),
        row({ companyId: "co-2", action: "request.expired", actorRole: "system", summary: "D", age: 10 * DAY }),
        row({ companyId: "co-2", action: "company.disabled", actorRole: "superadmin", summary: "E", age: 45 * DAY }),
      ],
    });
  }, T);

  const summaries = (res: request.Response) => (res.body as { summary: string }[]).map((e) => e.summary.replace(` ${mark}`, "")).sort();

  test("who did it", async () => {
    expect(summaries(await get(`/api/audit?q=${mark}&role=superadmin`, rhea))).toEqual(["C", "E"]);
    expect(summaries(await get(`/api/audit?q=${mark}&role=system`, rhea))).toEqual(["D"]);
  }, T);

  test("kind of action", async () => {
    expect(summaries(await get(`/api/audit?q=${mark}&kind=companies`, rhea))).toEqual(["A", "E"]);
    expect(summaries(await get(`/api/audit?q=${mark}&kind=hiring`, rhea))).toEqual(["B"]);
    expect(summaries(await get(`/api/audit?q=${mark}&kind=platform`, rhea))).toEqual(["C"]);
  }, T);

  test("period counts back from now", async () => {
    expect(summaries(await get(`/api/audit?q=${mark}&period=day`, rhea))).toEqual(["A", "B", "C"]);
    expect(summaries(await get(`/api/audit?q=${mark}&period=month`, rhea))).toEqual(["A", "B", "C", "D"]);
    expect(summaries(await get(`/api/audit?q=${mark}`, rhea)).length).toBe(5);
  }, T);

  test("a company filter narrows the super-admin; an admin stays in their own company", async () => {
    expect(summaries(await get(`/api/audit?q=${mark}&companyId=co-2`, rhea))).toEqual(["C", "D", "E"]);
    // Neha asking for co-2 still sees only co-1's rows.
    expect(summaries(await get(`/api/audit?q=${mark}&companyId=co-2`, neha))).toEqual(["A", "B"]);
  }, T);

  test("a value outside the lists is refused", async () => {
    for (const q of ["role=king", "kind=everything", "period=forever"]) expect((await get(`/api/audit?${q}`, rhea)).status).toBe(400);
  }, T);
});

describe("the audit export", () => {
  test("no session → 401, anyone but the super-admin → 403", async () => {
    expect((await get("/api/super/audit/export")).status).toBe(401);
    for (const cookie of [priya, amit, neha]) expect((await get("/api/super/audit/export", cookie)).status).toBe(403);
  }, T);

  test("holds every matching row with its company's name", async () => {
    const res = await get(`/api/super/audit/export?q=${mark}&kind=companies`, rhea);
    expect(res.status).toBe(200);
    expect(res.body.truncated).toBe(false);
    const rows = res.body.rows as { summary: string; companyId: string; companyName: string | null }[];
    expect(rows.length).toBe(2);
    expect(rows.every((r) => r.companyName && r.companyName.length > 0)).toBe(true);
    expect(rows.map((r) => r.companyId).sort()).toEqual(["co-1", "co-2"]);
  }, T);

  test("writes one row to the log, and that row is not in its own file", async () => {
    const before = await prisma.auditLog.count({ where: { action: "audit.exported" } });
    const res = await get(`/api/super/audit/export?q=${mark}`, rhea);
    expect(res.status).toBe(200);
    expect((res.body.rows as { action: string }[]).some((r) => r.action === "audit.exported")).toBe(false);
    expect(await prisma.auditLog.count({ where: { action: "audit.exported" } })).toBe(before + 1);
    const last = await prisma.auditLog.findFirst({ where: { action: "audit.exported" }, orderBy: { createdAt: "desc" } });
    expect(last?.summary).toContain("5 rows");
  }, T);

  test("a bad filter is refused and writes nothing", async () => {
    const before = await prisma.auditLog.count({ where: { action: "audit.exported" } });
    expect((await get("/api/super/audit/export?period=forever", rhea)).status).toBe(400);
    expect(await prisma.auditLog.count({ where: { action: "audit.exported" } })).toBe(before);
  }, T);
});
