// B8 part 2 — pipeline templates, the audit log and notifications:
//   /api/templates        (a company's admin + recruiters, and the super-admin for the global ones)
//   /api/audit            (a company's admin: own company · the super-admin: every row)
//   /api/notifications    (every signed-in user, their own rows only)
// Ported from the scenarios of client/src/lib/api/platform.test.ts.
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { NOTIFICATION_KEEP_DAYS } from "../src/services/sweep.js";
import { clearRateLimits, expectNoSecrets, mkLoginUser, sessionCookieOf } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { TEST_CRON_SECRET } from "./helpers/env.js";
import { mkActiveCompany, newId, past } from "./helpers/factory.js";

const app = createApp();
const T = DB_TIMEOUT;
const DAY = 86_400_000;
let neha: string; // admin of co-1 (HireLens Labs)
let amit: string; // recruiter of co-1
let ritu: string; // admin of co-2 (Threadline Apparel)
let sanjay: string; // recruiter of co-2
let crew: string; // recruiter of co-3 (Brew & Bloom Cafe)
let priya: string; // candidate
let rhea: string; // the super-admin

beforeAll(async () => {
  await resetAndSeed();
  neha = await sessionCookieOf("u-admin-1");
  amit = await sessionCookieOf("u-rec-1");
  ritu = await sessionCookieOf("u-admin-2");
  sanjay = await sessionCookieOf("u-rec-5");
  crew = await sessionCookieOf("u-rec-6");
  priya = await sessionCookieOf("u-cand-1");
  rhea = await sessionCookieOf("u-super-1");
}, T);

beforeEach(clearRateLimits);

type Method = "get" | "post" | "patch" | "delete";
const call = (method: Method, path: string, cookie?: string, body?: object) => {
  const req = request(app)[method](path).set("Cookie", cookie ?? "");
  return body ? req.send(body) : req;
};
const get = (path: string, cookie?: string) => call("get", path, cookie);

const template = (name: string, over: object = {}) => ({
  name,
  description: "",
  stages: ["Applied", "Chat", "Trial day", "Selected"],
  ...over,
});
const ids = (res: request.Response) => (res.body as { id: string }[]).map((x) => x.id);

// ------------------------------------------------------------- templates ---

describe("pipeline templates", () => {
  const routes: [Method, string][] = [
    ["get", "/api/templates"],
    ["post", "/api/templates"],
    ["patch", "/api/templates/standard"],
    ["delete", "/api/templates/standard"],
  ];

  test("no session → 401, a candidate → 403, on every route", async () => {
    for (const [method, path] of routes) {
      expect(`${method} ${(await call(method, path, undefined, {})).status}`).toBe(`${method} 401`);
      expect(`${method} ${(await call(method, path, priya, template("Mine"))).status}`).toBe(`${method} 403`);
    }
    expect(await prisma.pipelineTemplate.count({ where: { id: "standard" } })).toBe(1);
  }, T);

  test("everyone sees the global ones (default first); a company's own stay inside it", async () => {
    const mine = await get("/api/templates", amit);
    expect(mine.status).toBe(200);
    expectNoSecrets(mine.body);
    expect(mine.body[0]).toMatchObject({ id: "standard", scope: "global", isDefault: true, companyId: null });
    expect(ids(mine)).not.toContain("tpl-co3-crew");

    const cafe = await get("/api/templates", crew);
    expect(cafe.body.at(-1)).toMatchObject({ id: "tpl-co3-crew", scope: "company", companyId: "co-3" });

    // The super-admin manages the global rows and never sees a company's.
    const all = await get("/api/templates", rhea);
    expect(all.body.every((t: { scope: string }) => t.scope === "global")).toBe(true);
    expect(all.body.length).toBe(mine.body.length);
  }, T);

  test("a recruiter saves one; only its creator or the company's admin changes it", async () => {
    const made = await call("post", "/api/templates", sanjay, template("  Store hiring  ", { examStages: ["Chat", "Selected", "Nope"] }));
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ name: "Store hiring", scope: "company", companyId: "co-2", createdById: "u-rec-5", examStages: ["Chat"] });
    const id = made.body.id as string;
    expect(await prisma.auditLog.count({ where: { action: "template.created", targetId: id, companyId: "co-2" } })).toBe(1);

    expect(ids(await get("/api/templates", ritu))).toContain(id);
    expect(ids(await get("/api/templates", amit))).not.toContain(id);

    // Another company — and the super-admin — get the same 404 as for a missing id.
    const missing = await call("patch", "/api/templates/tpl-nope", amit, template("Hijack"));
    expect(missing.status).toBe(404);
    for (const cookie of [amit, neha, rhea]) {
      const res = await call("patch", `/api/templates/${id}`, cookie, template("Hijack"));
      expect(res.status).toBe(404);
      expect(res.body).toEqual(missing.body);
      expect((await call("delete", `/api/templates/${id}`, cookie)).status).toBe(404);
    }
    // A colleague who didn't create it, and anyone on a global one: refused.
    const colleague = await mkLoginUser({ role: "recruiter", companyId: "co-2" });
    const other = await sessionCookieOf(colleague.id);
    expect((await call("patch", `/api/templates/${id}`, other, template("Hijack"))).status).toBe(403);
    expect((await call("delete", `/api/templates/${id}`, other)).status).toBe(403);
    expect((await call("patch", "/api/templates/standard", sanjay, template("Mine"))).status).toBe(403);
    expect((await call("delete", "/api/templates/technical", ritu)).status).toBe(403);
    expect((await prisma.pipelineTemplate.findUniqueOrThrow({ where: { id } })).name).toBe("Store hiring");

    // The company's admin edits it (keeping its own name is not a clash); the creator deletes it.
    const edited = await call("patch", `/api/templates/${id}`, ritu, template("Store hiring", { stages: ["Applied", "Interview", "Hired"] }));
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ id, stages: ["Applied", "Interview", "Hired"], createdById: "u-rec-5" });
    expect((await call("delete", `/api/templates/${id}`, sanjay)).status).toBe(204);
    expect(await prisma.pipelineTemplate.findUnique({ where: { id } })).toBeNull();
    expect(await prisma.auditLog.count({ where: { targetId: id, action: { in: ["template.updated", "template.deleted"] } } })).toBe(2);
  }, T);

  test("the form's rules: name, description, stages, one name per list", async () => {
    const refused = async (body: object, status: number, message: RegExp) => {
      const res = await call("post", "/api/templates", amit, body);
      expect(`${res.status} ${res.body.error?.message}`).toMatch(new RegExp(`^${status} .*${message.source}`));
    };
    await refused(template("A"), 400, /Name the template in 2–40 characters/);
    await refused(template("x".repeat(41)), 400, /Name the template in 2–40 characters/);
    await refused(template("Long words", { description: "d".repeat(121) }), 400, /Keep the description under 120/);
    await refused(template("One stage", { stages: ["Applied"] }), 400, /The stages aren't valid/);
    await refused(template("Twins", { stages: ["Applied", "Chat", "chat", "Hired"] }), 400, /share a name/);
    await refused({ name: "No stages" }, 400, /stages/);
    // A company can't reuse a global name (in any case) or one of its own.
    await refused(template("STANDARD"), 409, /already exists/);
    expect((await call("post", "/api/templates", amit, template("Campus drive"))).status).toBe(201);
    await refused(template("campus drive"), 409, /already exists/);
    // …while another company may use the same name.
    expect((await call("post", "/api/templates", sanjay, template("Campus drive"))).status).toBe(201);
  }, T);

  test("the super-admin manages the global ones; the default can't be deleted", async () => {
    // A global template may share its name with a company's own (which the super-admin never sees).
    const made = await call("post", "/api/templates", rhea, template("Cafe crew", { stages: ["Applied", "Interview", "Hired"] }));
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ scope: "global", companyId: null, isDefault: false });
    expect(ids(await get("/api/templates", amit))).toContain(made.body.id);
    expect((await call("post", "/api/templates", rhea, template("technical"))).status).toBe(409);

    const renamed = await call("patch", `/api/templates/${made.body.id}`, rhea, template("Clinic staff"));
    expect(renamed.body.name).toBe("Clinic staff");
    const kept = await call("delete", "/api/templates/standard", rhea);
    expect(kept.status).toBe(409);
    expect(kept.body.error.message).toMatch(/default template can't be deleted/);
    expect((await call("delete", `/api/templates/${made.body.id}`, rhea)).status).toBe(204);
    expect(await prisma.auditLog.count({ where: { targetId: made.body.id, companyId: null } })).toBe(3);
  }, T);

  test("a company keeps at most 20 templates of its own; global ones don't count", async () => {
    const { company, recruiter } = await mkActiveCompany();
    const cookie = await sessionCookieOf(recruiter.id);
    await prisma.pipelineTemplate.createMany({
      data: Array.from({ length: 20 }, (_, i) => ({
        id: newId("template"),
        name: `Saved ${i}`,
        nameKey: `saved ${i}`,
        stages: ["Applied", "Hired"],
        scope: "company" as const,
        companyId: company.id,
        createdById: recruiter.id,
      })),
    });
    const full = await call("post", "/api/templates", cookie, template("One too many"));
    expect(full.status).toBe(409);
    expect(full.body.error.message).toMatch(/already has 20 saved templates/);
    // Deleting one makes room again.
    const one = await prisma.pipelineTemplate.findFirstOrThrow({ where: { companyId: company.id } });
    expect((await call("delete", `/api/templates/${one.id}`, cookie)).status).toBe(204);
    expect((await call("post", "/api/templates", cookie, template("Fits now"))).status).toBe(201);
  }, T);
});

// ------------------------------------------------------------- audit log ---

describe("the audit log", () => {
  test("no session → 401; a candidate and a recruiter → 403", async () => {
    expect((await get("/api/audit")).status).toBe(401);
    for (const cookie of [priya, amit]) expect((await get("/api/audit", cookie)).status).toBe(403);
  }, T);

  test("a company admin reads only their company's rows; the super-admin reads all", async () => {
    await prisma.auditLog.create({
      data: { id: newId("auditLog"), actorName: "Ritu", actorRole: "admin", companyId: "co-2", action: "company.profile-updated", targetType: "company", targetId: "co-2", summary: "Updated Threadline's profile." },
    });
    const own = await get("/api/audit", ritu);
    expect(own.status).toBe(200);
    expectNoSecrets(own.body);
    expect(own.body.length).toBeGreaterThan(0);
    expect(own.body.every((e: { companyId: string }) => e.companyId === "co-2")).toBe(true);
    expect(own.body[0]).toMatchObject({ action: "company.profile-updated", actorRole: "admin", targetType: "company" });
    expect((await get("/api/audit", neha)).body.some((e: { companyId: string }) => e.companyId === "co-2")).toBe(false);

    const all = await get("/api/audit", rhea);
    const companies = new Set(all.body.map((e: { companyId: string | null }) => e.companyId));
    expect(companies.has("co-1") && companies.has("co-2")).toBe(true);
    const times = all.body.map((e: { createdAt: string }) => e.createdAt);
    expect(times).toEqual([...times].sort().reverse());
  }, T);

  test("?q= searches the summary, the actor and the action — as typed, and inside the admin's company only", async () => {
    const mark = newId("auditLog");
    const row = (companyId: string, summary: string) => ({
      id: newId("auditLog"), actorName: "Zed Tester", actorRole: "admin" as const, companyId, action: "company.profile-updated", targetType: "company" as const, targetId: companyId, summary,
    });
    await prisma.auditLog.createMany({ data: [row("co-1", `Raised the bonus by 100% ${mark}`), row("co-2", `Other company ${mark}`)] });

    expect((await get(`/api/audit?q=${mark.toUpperCase()}`, neha)).body.map((e: { companyId: string }) => e.companyId)).toEqual(["co-1"]);
    expect((await get(`/api/audit?q=${mark}`, rhea)).body.length).toBe(2);
    expect((await get("/api/audit?q=zed%20tester", neha)).body.length).toBe(1);
    expect((await get("/api/audit?q=PROFILE-UPDATED", neha)).body.length).toBeGreaterThan(0);
    // "%" and "_" are searched for as characters, not as wildcards.
    expect((await get("/api/audit?q=100%25", neha)).body.length).toBe(1);
    expect((await get("/api/audit?q=1_0%25", neha)).body).toEqual([]);
    expect((await get(`/api/audit?q=${"x".repeat(101)}`, neha)).status).toBe(400);
  }, T);

  test("at most 200 rows, the newest", async () => {
    const { company, admin } = await mkActiveCompany();
    await prisma.user.update({ where: { id: admin.id }, data: { status: "active" } });
    await prisma.auditLog.createMany({
      data: Array.from({ length: 205 }, (_, i) => ({
        id: newId("auditLog"), actorName: "Bulk", actorRole: "admin" as const, companyId: company.id, action: "recruiter.updated", targetType: "user" as const, targetId: admin.id, summary: `Row ${i}`, createdAt: past((205 - i) * 60_000),
      })),
    });
    const res = await get("/api/audit", await sessionCookieOf(admin.id));
    expect(res.body.length).toBe(200);
    expect(res.body[0].summary).toBe("Row 204");
    expect(res.body.at(-1).summary).toBe("Row 5");
  }, T);
});

// ---------------------------------------------------------- notifications ---

describe("notifications", () => {
  /** A fresh user with `count` notices, the first the oldest. */
  async function userWithNotices(count: number, over: { read?: boolean } = {}) {
    const user = await mkLoginUser();
    const rows = Array.from({ length: count }, (_, i) => ({
      id: newId("notification"), userId: user.id, kind: "account" as const, message: `Notice ${i}`, href: "/app", read: over.read ?? false, createdAt: past((count - i) * 60_000),
    }));
    await prisma.notification.createMany({ data: rows });
    return { user, cookie: await sessionCookieOf(user.id), ids: rows.map((r) => r.id) };
  }
  const unreadOf = (userId: string) => prisma.notification.count({ where: { userId, read: false } });

  test("no session → 401 on every route", async () => {
    const routes: [Method, string][] = [
      ["get", "/api/notifications"],
      ["patch", "/api/notifications/n-1/read"],
      ["post", "/api/notifications/unread"],
      ["post", "/api/notifications/read-all"],
    ];
    for (const [method, path] of routes) {
      expect(`${method} ${path} ${(await call(method, path, undefined, { ids: [] })).status}`).toBe(`${method} ${path} 401`);
    }
  }, T);

  test("every role reads its own notices, newest first — never anyone else's", async () => {
    const a = await userWithNotices(3);
    const b = await userWithNotices(2);
    const mine = await get("/api/notifications", a.cookie);
    expect(mine.status).toBe(200);
    expectNoSecrets(mine.body);
    expect(ids(mine)).toEqual([...a.ids].reverse());
    expect(mine.body[0]).toMatchObject({ userId: a.user.id, kind: "account", message: "Notice 2", read: false, href: "/app" });
    expect(ids(await get("/api/notifications", b.cookie))).toEqual([...b.ids].reverse());
    // The seeded demo notices reach the right people, whatever their role.
    for (const [cookie, userId] of [[neha, "u-admin-1"], [amit, "u-rec-1"], [priya, "u-cand-1"], [rhea, "u-super-1"]] as const) {
      const res = await get("/api/notifications", cookie);
      expect(res.status).toBe(200);
      expect(res.body.every((n: { userId: string }) => n.userId === userId)).toBe(true);
    }
  }, T);

  test("marking one read is saved: loading the list again still shows it read", async () => {
    const a = await userWithNotices(2);
    expect((await call("patch", `/api/notifications/${a.ids[0]}/read`, a.cookie)).status).toBe(204);
    const again = await get("/api/notifications", a.cookie);
    expect(again.body.find((n: { id: string }) => n.id === a.ids[0]).read).toBe(true);
    expect(again.body.find((n: { id: string }) => n.id === a.ids[1]).read).toBe(false);
    // Marking it twice is fine.
    expect((await call("patch", `/api/notifications/${a.ids[0]}/read`, a.cookie)).status).toBe(204);
  }, T);

  test("somebody else's notification is the same 404 as a missing one — and stays untouched", async () => {
    const a = await userWithNotices(1);
    const b = await userWithNotices(1, { read: true });
    const missing = await call("patch", "/api/notifications/n-nope/read", a.cookie);
    expect(missing.status).toBe(404);
    for (const cookie of [b.cookie, rhea, neha]) {
      const res = await call("patch", `/api/notifications/${a.ids[0]}/read`, cookie);
      expect(res.status).toBe(404);
      expect(res.body).toEqual(missing.body);
    }
    expect(await unreadOf(a.user.id)).toBe(1);
    // "Mark unread" with somebody else's id changes only your own rows.
    expect((await call("post", "/api/notifications/unread", a.cookie, { ids: [...b.ids, ...a.ids] })).status).toBe(204);
    expect(await unreadOf(b.user.id)).toBe(0);
    expect((await call("post", "/api/notifications/unread", a.cookie, { ids: "all" })).status).toBe(400);
  }, T);

  test("the list shows the newest 100; 'mark all read' marks those, and Undo brings them back", async () => {
    const a = await userWithNotices(105);
    const b = await userWithNotices(1);
    const list = await get("/api/notifications", a.cookie);
    expect(list.body.length).toBe(100);
    expect(list.body[0].message).toBe("Notice 104");

    expect((await call("post", "/api/notifications/read-all", a.cookie)).status).toBe(204);
    const stillUnread = await prisma.notification.findMany({ where: { userId: a.user.id, read: false }, select: { id: true } });
    expect(stillUnread.map((n) => n.id).sort()).toEqual(a.ids.slice(0, 5).sort()); // the 5 oldest, never shown
    expect((await get("/api/notifications", a.cookie)).body.every((n: { read: boolean }) => n.read)).toBe(true);
    expect(await unreadOf(b.user.id)).toBe(1); // nobody else's

    expect((await call("post", "/api/notifications/unread", a.cookie, { ids: ids(list) })).status).toBe(204);
    expect(await unreadOf(a.user.id)).toBe(105);
  }, T);

  test("a company that is enabled again: its admin finds a notice", async () => {
    const { company, admin } = await mkActiveCompany();
    const status = (body: object) => call("patch", `/api/super/companies/${company.id}/status`, rhea, body);
    expect((await status({ status: "disabled", reason: "Checking the registration papers." })).status).toBe(200);
    expect(await prisma.notification.count({ where: { userId: admin.id } })).toBe(0);
    expect((await status({ status: "active" })).status).toBe(200);
    const notices = await prisma.notification.findMany({ where: { userId: admin.id } });
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ kind: "account", href: "/admin", read: false });
    expect(notices[0]!.message).toContain("active on HireLens again");
  }, T);

  test("the daily sweep deletes read notices older than 90 days — never an unread one", async () => {
    const user = await mkLoginUser();
    const old = past((NOTIFICATION_KEEP_DAYS + 1) * DAY);
    const row = (read: boolean, createdAt: Date) => ({ id: newId("notification"), userId: user.id, kind: "account" as const, message: "x", read, createdAt });
    const [oldRead, oldUnread, newRead] = [row(true, old), row(false, old), row(true, past(DAY))];
    await prisma.notification.createMany({ data: [oldRead, oldUnread, newRead] });

    const res = await request(app).get("/api/internal/sweep").set("Authorization", `Bearer ${TEST_CRON_SECRET}`);
    expect(res.status).toBe(200);
    expect(res.body.notifications).toBeGreaterThanOrEqual(1);
    const left = await prisma.notification.findMany({ where: { userId: user.id }, select: { id: true } });
    expect(left.map((n) => n.id).sort()).toEqual([oldUnread.id, newRead.id].sort());
  }, T);
});
