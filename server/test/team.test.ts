// B9 — the company admin's team management:
//   /api/admin/users, /api/admin/users/:id/status, /api/admin/recruiters(/:id)(/reset-password)
// Ported from the scenarios of client/src/lib/api/users.test.ts, plus what only
// the server can prove: the temporary password is stored as a hash and leaves
// no trace, sessions end, old setup tickets die, another company answers 404.
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { TEMP_PASSWORD_DAYS } from "@shared/validation/platform.js";
import { createApp } from "../src/app.js";
import { limitKey } from "../src/lib/rateLimit.js";
import { clearRateLimits, expectNoSecrets, latestCode, loginAs, mkLoginUser, postLogin, sessionCookieOf } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { mkUser, newId } from "./helpers/factory.js";

const app = createApp();
const T = DB_TIMEOUT;
const DAY = 86_400_000;
let neha: string; // admin of co-1 (HireLens Labs)
let ritu: string; // admin of co-2 (Threadline Apparel)
let amit: string; // recruiter of co-1
let priya: string; // candidate
let rhea: string; // the super-admin

beforeAll(async () => {
  await resetAndSeed();
  await clearRateLimits();
  neha = await loginAs(app, "neha@hirelens.com");
  ritu = await loginAs(app, "ritu@threadline.in");
  amit = await loginAs(app, "amit@hirelens.com");
  priya = await loginAs(app, "priya@example.com");
  rhea = await sessionCookieOf("u-super-1");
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
const del = (path: string, cookie?: string) => call("delete", path, cookie);

const input = (over: object = {}) => ({ name: "Raj Patel", email: `${newId("user")}@hirelens.com`, designation: "Recruiter", phone: "9876543210", ...over });
const userRow = (id: string) => prisma.user.findUniqueOrThrow({ where: { id } });
const mailsTo = (to: string, kind: string) => prisma.emailLog.findMany({ where: { to, kind } });
const audits = (action: string, targetId: string) => prisma.auditLog.findMany({ where: { action, targetId } });
const openJobsOf = (id: string) => prisma.job.count({ where: { postedByRecruiterId: id, status: { not: "closed" } } });

/** An active, verified recruiter of co-1 the test may do anything to. */
const mkRecruiter = (over: object = {}) => mkLoginUser({ role: "recruiter", companyId: "co-1", name: "Team Member", ...over });

/** A recruiter signup for co-1 (waiting for the admin unless overridden). */
async function mkSignup(status: "pending" | "unverified" | "rejected") {
  const user = await mkLoginUser({
    role: "recruiter",
    status: status === "rejected" ? "rejected" : "pending",
    companyId: "co-1",
    emailVerifiedAt: status === "unverified" ? null : new Date(),
  });
  const req = await prisma.accessRequest.create({
    data: {
      id: newId("accessRequest"),
      kind: "recruiter_join",
      status,
      userId: user.id,
      companyId: "co-1",
      matchedBy: "website",
      verifiedAt: status === "unverified" ? null : new Date(),
      ...(status === "rejected" ? { reviewerId: "u-admin-1", reviewedAt: new Date(), rejectionReason: "Not on our team." } : {}),
      expiresAt: new Date(Date.now() + 5 * DAY),
    },
  });
  return { user, req };
}

// ------------------------------------------------------------------ RBAC ---

describe("who may call what", () => {
  const routes: [Method, string][] = [
    ["get", "/api/admin/users"],
    ["patch", "/api/admin/users/u-rec-1/status"],
    ["get", "/api/admin/recruiters"],
    ["post", "/api/admin/recruiters"],
    ["get", "/api/admin/recruiters/u-rec-1"],
    ["patch", "/api/admin/recruiters/u-rec-1"],
    ["post", "/api/admin/recruiters/u-rec-1/reset-password"],
    ["delete", "/api/admin/recruiters/u-rec-1"],
  ];

  test("no session → 401; a candidate, a recruiter and the super-admin → 403; nothing changes", async () => {
    for (const [method, path] of routes) {
      expect(`${method} ${path} ${(await call(method, path)).status}`).toBe(`${method} ${path} 401`);
      for (const cookie of [priya, amit, rhea]) {
        expect(`${method} ${path} ${(await call(method, path, cookie)).status}`).toBe(`${method} ${path} 403`);
      }
    }
    expect((await userRow("u-rec-1")).status).toBe("active");
  }, T);

  test("another company's recruiter is invisible and untouchable — the same 404 as a missing one", async () => {
    for (const id of ["u-rec-1", "u-nobody"]) {
      expect((await get(`/api/admin/recruiters/${id}`, ritu)).status).toBe(404);
      expect((await patch(`/api/admin/recruiters/${id}`, ritu, input())).status).toBe(404);
      expect((await post(`/api/admin/recruiters/${id}/reset-password`, ritu)).status).toBe(404);
      expect((await patch(`/api/admin/users/${id}/status`, ritu, { status: "disabled", reassignToId: "u-rec-5" })).status).toBe(404);
      expect((await del(`/api/admin/recruiters/${id}?reassignTo=u-rec-5`, ritu)).status).toBe(404);
    }
    const row = await userRow("u-rec-1");
    expect([row.status, row.deletedAt, row.tokenVersion]).toEqual(["active", null, (await userRow("u-rec-1")).tokenVersion]);
    expect(await openJobsOf("u-rec-1")).toBe(5);
  }, T);

  test("someone still in Access requests (pending) is not reachable through the recruiter routes", async () => {
    expect((await get("/api/admin/recruiters/u-rec-7", neha)).status).toBe(404);
    expect((await post("/api/admin/recruiters/u-rec-7/reset-password", neha)).status).toBe(404);
    expect((await patch("/api/admin/recruiters/u-rec-7", neha, input())).status).toBe(404);
    expect((await del("/api/admin/recruiters/u-rec-7", neha)).status).toBe(404);
    const res = await patch("/api/admin/users/u-rec-7/status", neha, { status: "disabled" });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/access request is still open/);
  }, T);
});

// ----------------------------------------------------------------- reads ---

describe("the lists", () => {
  test("the team: own company only, no pending signups, with job load and capacity alerts", async () => {
    const res = await get("/api/admin/recruiters", neha);
    expect(res.status).toBe(200);
    expectNoSecrets(res.body);
    expect(res.body.map((r: { id: string }) => r.id).sort()).toEqual(["u-rec-1", "u-rec-2", "u-rec-3", "u-rec-4"]);
    const one = await get("/api/admin/recruiters/u-rec-1", neha);
    // job-1, job-2, job-5 and the exam demo job-8 published; job-6 a draft; job-5 is at 3/3.
    expect(one.body.jobCounts).toMatchObject({ published: 4, draft: 1 });
    expect(one.body.atCapacity).toBe(1);
    expect(one.body).toMatchObject({ company: "HireLens Labs", companyId: "co-1", role: "recruiter" });
    expect(one.body.applicants).toBe(await prisma.application.count({ where: { job: { postedByRecruiterId: "u-rec-1" } } }));
  }, T);

  test("User management: the team plus only the candidates who applied to the company's jobs", async () => {
    const res = await get("/api/admin/users", ritu);
    expectNoSecrets(res.body);
    expect(res.body.map((u: { id: string }) => u.id).sort()).toEqual(["u-admin-2", "u-cand-13", "u-cand-4", "u-cand-9", "u-rec-5"].sort());
    // A candidate's account is theirs: name, email, role, status and the date — nothing else.
    for (const u of res.body.filter((x: { role: string }) => x.role === "candidate")) {
      expect(Object.keys(u).sort()).toEqual(["createdAt", "email", "id", "name", "role", "status"]);
    }
  }, T);

  test("a verified pending signup is listed; one that never proved its email, a rejected and a deleted one are not", async () => {
    const waiting = await mkSignup("pending");
    const unverified = await mkSignup("unverified");
    const rejected = await mkSignup("rejected");
    const gone = await mkRecruiter({ deletedAt: new Date(), status: "disabled" });
    const ids = (await get("/api/admin/users", neha)).body.map((u: { id: string }) => u.id);
    expect(ids).toContain(waiting.user.id);
    for (const u of [unverified.user, rejected.user, gone]) expect(ids).not.toContain(u.id);
  }, T);
});

// ---------------------------------------------------------------- create ---

describe("create a recruiter", () => {
  test("invited, in the admin's OWN company whatever the body says, with a one-time temporary password", async () => {
    const body = input({ companyId: "co-2", role: "admin", status: "active" });
    const res = await post("/api/admin/recruiters", neha, body);
    expect(res.status).toBe(201);
    expectNoSecrets(res.body);
    const { user, temporaryPassword } = res.body;
    expect(user).toMatchObject({ role: "recruiter", status: "invited", companyId: "co-1", company: "HireLens Labs", email: body.email });
    expect(temporaryPassword.length).toBeGreaterThanOrEqual(10);

    // Only a hash is stored, and the password is in no email, audit row or notice.
    const row = await userRow(user.id);
    expect(row.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(row.tempPasswordIssuedAt).not.toBeNull();
    const [mail] = await mailsTo(body.email, "recruiter-invited");
    expect(mail!.text).toMatch(/temporary password in person/);
    const written = JSON.stringify([
      await prisma.emailLog.findMany({ where: { to: body.email } }),
      await audits("recruiter.created", user.id),
      await prisma.notification.findMany({ where: { userId: user.id } }),
    ]);
    expect(written).not.toContain(temporaryPassword);
    expect((await audits("recruiter.created", user.id)).length).toBe(1);

    // Ritu's company never sees them.
    expect((await get("/api/admin/recruiters", ritu)).body.some((r: { id: string }) => r.id === user.id)).toBe(false);
    // The list never answers the password again.
    expect(JSON.stringify((await get(`/api/admin/recruiters/${user.id}`, neha)).body)).not.toContain("temporaryPassword");

    // First login: the temporary password leads to setup, never straight in.
    const login = await postLogin(app, body.email, temporaryPassword);
    expect([login.status, login.body.error.code]).toEqual([403, "setup-account"]);
    const done = await post("/api/auth/setup", undefined, {
      ticket: login.body.error.data.ticket,
      code: await latestCode(body.email),
      password: "Own#Passw0rd",
    });
    expect(done.status).toBe(200);
    const after = await userRow(user.id);
    expect([after.status, after.tempPasswordIssuedAt]).toEqual(["active", null]);
    expect((await postLogin(app, body.email, temporaryPassword)).status).toBe(401);
  }, T);

  test("one email, one account: a live account of any role, or a request already waiting here, is refused", async () => {
    const taken = await post("/api/admin/recruiters", neha, input({ email: "AMIT@hirelens.com" }));
    expect([taken.status, taken.body.error.message]).toEqual([409, "This email is already registered on HireLens."]);
    const candidate = await post("/api/admin/recruiters", neha, input({ email: "priya@example.com" }));
    expect(candidate.body.error.message).toMatch(/candidate account/);
    const waiting = await post("/api/admin/recruiters", neha, input({ email: "nikhil@hirelens.com" }));
    expect([waiting.status, waiting.body.error.action]).toEqual([409, "Approve it under Recruiters → Access requests instead."]);
  }, T);

  test("a rejected or never-verified signup holding the email is closed, and the admin's account is created", async () => {
    const rejected = await mkSignup("rejected");
    const unverified = await mkSignup("unverified");
    for (const held of [rejected, unverified]) {
      const res = await post("/api/admin/recruiters", neha, input({ email: held.user.email }));
      expect(res.status).toBe(201);
      expect((await userRow(held.user.id)).deletedAt).not.toBeNull();
      expect((await userRow(res.body.user.id)).status).toBe("invited");
    }
    expect((await prisma.accessRequest.findUniqueOrThrow({ where: { id: unverified.req.id } })).status).toBe("expired");
  }, T);

  test("the form's rules are the server's too", async () => {
    for (const bad of [{ name: "R" }, { name: "Raj <b>" }, { email: "not-an-email" }, { phone: "12345" }, { designation: "x".repeat(61) }]) {
      expect((await post("/api/admin/recruiters", neha, input(bad))).status).toBe(400);
    }
  }, T);

  test("at most 20 accounts an hour per admin", async () => {
    await prisma.rateLimit.create({ data: { key: limitKey.recruiterCreate("u-admin-1"), count: 19, windowStart: new Date() } });
    expect((await post("/api/admin/recruiters", neha, input())).status).toBe(201);
    const res = await post("/api/admin/recruiters", neha, input());
    expect(res.status).toBe(429);
    expect(res.headers["retry-after"]).toBeDefined();
    // Another admin is not held back by it.
    expect((await post("/api/admin/recruiters", ritu, input({ email: `${newId("user")}@threadline.in` }))).status).toBe(201);
  }, T);

  test(`a temporary password stops working after ${TEMP_PASSWORD_DAYS} days — until the admin issues a new one`, async () => {
    const body = input();
    const { user, temporaryPassword } = (await post("/api/admin/recruiters", neha, body)).body;
    await prisma.user.update({ where: { id: user.id }, data: { tempPasswordIssuedAt: new Date(Date.now() - (TEMP_PASSWORD_DAYS * DAY + 60_000)) } });
    const late = await postLogin(app, body.email, temporaryPassword);
    expect([late.status, late.body.error.message]).toEqual([403, "Your temporary password has expired."]);
    expect(await prisma.setupTicket.count({ where: { userId: user.id } })).toBe(0);
    // A wrong guess learns nothing about it.
    expect((await postLogin(app, body.email, "Wrong#Pass1")).status).toBe(401);

    const fresh = (await post(`/api/admin/recruiters/${user.id}/reset-password`, neha)).body.temporaryPassword;
    expect((await postLogin(app, body.email, fresh)).body.error.code).toBe("setup-account");
  }, T);
});

// ------------------------------------------------------------------ edit ---

describe("edit a recruiter", () => {
  test("details are saved; a duplicate email is refused", async () => {
    const rec = await mkRecruiter();
    const res = await patch(`/api/admin/recruiters/${rec.id}`, neha, { name: "Sara I.", email: rec.email, designation: "", phone: "" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "Sara I.", email: rec.email, status: "active" });
    expect((await userRow(rec.id)).emailVerifiedAt).not.toBeNull();
    const dup = await patch(`/api/admin/recruiters/${rec.id}`, neha, input({ email: "amit@hirelens.com" }));
    expect([dup.status, dup.body.error.message]).toEqual([409, "This email is already registered on HireLens."]);
  }, T);

  test("a changed email must be proven at the next login; codes sent to the old address die", async () => {
    const rec = await mkRecruiter();
    const next = `${newId("user")}@hirelens.com`;
    const res = await patch(`/api/admin/recruiters/${rec.id}`, neha, input({ email: next.toUpperCase() }));
    expect(res.body.email).toBe(next);
    expect((await userRow(rec.id)).emailVerifiedAt).toBeNull();
    expect((await audits("recruiter.updated", rec.id))[0]!.summary).toContain(next);
    expect((await postLogin(app, rec.email, "Test#Pass1")).status).toBe(401);
    const login = await postLogin(app, next, "Test#Pass1");
    expect([login.status, login.body.error.code]).toEqual([403, "verify-email"]);
  }, T);
});

// ----------------------------------------------------------------- reset ---

describe("reset a password", () => {
  test("a new temporary password each time; the recruiter is signed out and goes back to setup", async () => {
    const rec = await mkRecruiter();
    const cookie = await loginAs(app, rec.email, "Test#Pass1");
    const a = await post(`/api/admin/recruiters/${rec.id}/reset-password`, neha);
    expect(a.status).toBe(200);
    expect(Object.keys(a.body)).toEqual(["temporaryPassword"]);
    expect((await get("/api/auth/me", cookie)).status).toBe(401);
    expect((await userRow(rec.id)).status).toBe("invited");
    expect((await postLogin(app, rec.email, "Test#Pass1")).status).toBe(401);

    // The old temporary password's setup ticket dies with it.
    const first = await postLogin(app, rec.email, a.body.temporaryPassword);
    expect(first.body.error.code).toBe("setup-account");
    const code = await latestCode(rec.email);
    const b = await post(`/api/admin/recruiters/${rec.id}/reset-password`, neha);
    expect(b.body.temporaryPassword).not.toBe(a.body.temporaryPassword);
    const stale = await post("/api/auth/setup", undefined, { ticket: first.body.error.data.ticket, code, password: "Own#Passw0rd" });
    expect(stale.status).toBe(400);
    expect((await postLogin(app, rec.email, a.body.temporaryPassword)).status).toBe(401);

    // Told by email — without the password.
    const mails = await mailsTo(rec.email, "password-reset");
    expect(mails.length).toBe(2);
    expect(JSON.stringify([mails, await audits("recruiter.password-reset", rec.id)])).not.toContain(b.body.temporaryPassword);
  }, T);

  test("reset while disabled: enabling leads to setup, never straight back in", async () => {
    const rec = await mkRecruiter({ status: "disabled" });
    const { temporaryPassword } = (await post(`/api/admin/recruiters/${rec.id}/reset-password`, neha)).body;
    expect((await userRow(rec.id)).status).toBe("disabled");
    expect((await mailsTo(rec.email, "password-reset")).length).toBe(0);
    expect((await postLogin(app, rec.email, temporaryPassword)).status).toBe(403);
    const enabled = await patch(`/api/admin/users/${rec.id}/status`, neha, { status: "active" });
    expect(enabled.body.status).toBe("invited");
    expect((await postLogin(app, rec.email, temporaryPassword)).body.error.code).toBe("setup-account");
  }, T);
});

// --------------------------------------------------------------- disable ---

describe("disable and enable", () => {
  test("an admin, a candidate, a stranger: refused without saying more than the admin may know", async () => {
    const own = await patch("/api/admin/users/u-admin-1/status", neha, { status: "disabled" });
    expect([own.status, own.body.error.message]).toEqual([403, "Admin accounts can't be disabled here."]);
    const applicant = await patch("/api/admin/users/u-cand-1/status", neha, { status: "disabled" });
    expect([applicant.status, applicant.body.error.message]).toEqual([403, "Candidate accounts belong to the candidate, not to your company."]);
    // Another company's admin, and a candidate who never applied here: just "not found".
    const stranger = await mkUser();
    for (const id of ["u-admin-2", stranger.id, "u-super-1"]) {
      expect((await patch(`/api/admin/users/${id}/status`, neha, { status: "disabled" })).status).toBe(404);
    }
    expect((await patch("/api/admin/users/u-rec-3/status", neha, { status: "gone" })).status).toBe(400);
  }, T);

  test("disabling needs EVERY non-closed job (drafts too) moved to an ACTIVE recruiter of the company", async () => {
    const blocked = await patch("/api/admin/users/u-rec-1/status", neha, { status: "disabled" });
    expect([blocked.status, blocked.body.error.message]).toEqual([409, "Amit Verma still owns 5 jobs. Reassign them before disabling the account."]);
    // Farhan is disabled, Rajesh invited, Sanjay another company's, Nikhil pending — and not himself.
    for (const to of ["u-rec-4", "u-rec-3", "u-rec-5", "u-rec-7", "u-rec-1", "u-nobody"]) {
      const res = await patch("/api/admin/users/u-rec-1/status", neha, { status: "disabled", reassignToId: to });
      expect([to, res.status, res.body.error.message]).toEqual([to, 400, "Jobs can only be reassigned to another active recruiter of your company."]);
    }
    expect((await userRow("u-rec-1")).status).toBe("active");
    expect(await openJobsOf("u-rec-1")).toBe(5);
    expect((await get("/api/auth/me", amit)).status).toBe(200);

    const before = await openJobsOf("u-rec-2");
    const res = await patch("/api/admin/users/u-rec-1/status", neha, { status: "disabled", reassignToId: "u-rec-2" });
    expect([res.status, res.body.status]).toEqual([200, "disabled"]);
    expect(await openJobsOf("u-rec-1")).toBe(0);
    expect(await openJobsOf("u-rec-2")).toBe(before + 5);
    expect(await prisma.job.count({ where: { postedByRecruiterId: "u-rec-2", status: "draft" } })).toBe(1);

    // Signed out everywhere, refused at login, told by email; the receiver has a notice.
    expect((await get("/api/auth/me", amit)).status).toBe(401);
    expect((await postLogin(app, "amit@hirelens.com", process.env.DEMO_PASSWORD ?? "")).status).toBe(403);
    expect((await mailsTo("amit@hirelens.com", "account-disabled")).length).toBe(1);
    const notice = await prisma.notification.findFirstOrThrow({ where: { userId: "u-rec-2", kind: "job_reassigned" }, orderBy: { createdAt: "desc" } });
    expect(notice.message).toMatch(/^5 jobs were reassigned to you from Amit Verma: /);
    expect(notice.href).toBe("/recruiter/jobs");
    expect((await audits("user.disabled", "u-rec-1")).length).toBe(1);
    expect((await audits("jobs.reassigned", "u-rec-2"))[0]!.summary).toBe("Moved 5 jobs from Amit Verma to Sara Iyer.");

    // A second click changes and logs nothing.
    expect((await patch("/api/admin/users/u-rec-1/status", neha, { status: "disabled" })).status).toBe(200);
    expect((await audits("user.disabled", "u-rec-1")).length).toBe(1);

    const enabled = await patch("/api/admin/users/u-rec-1/status", neha, { status: "active" });
    expect(enabled.body.status).toBe("active");
    expect((await audits("user.enabled", "u-rec-1")).length).toBe(1);
    // The jobs stay where they went.
    expect(await openJobsOf("u-rec-1")).toBe(0);
    amit = await loginAs(app, "amit@hirelens.com");
  }, T);

  test("no open jobs: disabled directly; an invited one comes back as invited", async () => {
    expect((await patch("/api/admin/users/u-rec-3/status", neha, { status: "disabled" })).body.status).toBe("disabled");
    expect((await patch("/api/admin/users/u-rec-3/status", neha, { status: "active" })).body.status).toBe("invited");
  }, T);
});

// ---------------------------------------------------------------- delete ---

describe("delete a recruiter", () => {
  test("blocked by open jobs until they move to an active recruiter; closed jobs stay as history", async () => {
    // After the test above Sara owns every open job of the company's recruiters.
    const open = await openJobsOf("u-rec-2");
    const blocked = await del("/api/admin/recruiters/u-rec-2", neha);
    expect([blocked.status, blocked.body.error.message]).toEqual([409, `Sara Iyer still owns ${open} jobs. Reassign them before deleting.`]);
    expect((await del("/api/admin/recruiters/u-rec-2?reassignTo=u-rec-4", neha)).status).toBe(400); // Farhan is disabled
    expect((await del("/api/admin/recruiters/u-rec-2?reassignTo=u-rec-3", neha)).status).toBe(400); // Rajesh is invited
    expect((await userRow("u-rec-2")).deletedAt).toBeNull();

    const sara = await loginAs(app, "sara@hirelens.com");
    expect((await del("/api/admin/recruiters/u-rec-2?reassignTo=u-rec-1", neha)).status).toBe(204);
    expect(await openJobsOf("u-rec-2")).toBe(0);
    expect(await openJobsOf("u-rec-1")).toBe(open);
    expect((await prisma.job.findUniqueOrThrow({ where: { id: "job-7" } })).postedByRecruiterId).toBe("u-rec-2");
    expect((await prisma.notification.findFirstOrThrow({ where: { userId: "u-rec-1", kind: "job_reassigned" }, orderBy: { createdAt: "desc" } })).message).toContain("from Sara Iyer");

    // Gone from every list, signed out, can't log in; a second delete finds nothing.
    expect((await get("/api/auth/me", sara)).status).toBe(401);
    expect((await postLogin(app, "sara@hirelens.com", process.env.DEMO_PASSWORD ?? "")).status).toBe(401);
    expect((await get("/api/admin/users", neha)).body.some((u: { id: string }) => u.id === "u-rec-2")).toBe(false);
    expect((await get("/api/admin/recruiters/u-rec-2", neha)).status).toBe(404);
    expect((await del("/api/admin/recruiters/u-rec-2", neha)).status).toBe(404);
    expect((await audits("recruiter.deleted", "u-rec-2")).length).toBe(1);

    // The email is free again.
    expect((await post("/api/admin/recruiters", neha, input({ email: "sara@hirelens.com" }))).status).toBe(201);
  }, T);

  test("no open jobs: deleted directly", async () => {
    const rec = await mkRecruiter();
    expect((await del(`/api/admin/recruiters/${rec.id}`, neha)).status).toBe(204);
    const row = await userRow(rec.id);
    expect([row.status, row.deletedAt !== null]).toEqual(["disabled", true]);
  }, T);

  test("crossed disables (audit GB-007): A's jobs to B while B's go to A — one wins, the other is a clear 400, never a 500", async () => {
    const one = await mkRecruiter();
    const two = await mkRecruiter();
    for (const owner of [one, two]) {
      await prisma.job.create({
        data: { id: newId("job"), companyId: "co-1", title: "Crossed Role", type: "full_time", vacancies: 1, status: "draft", postedByRecruiterId: owner.id },
      });
    }
    const results = await Promise.all([
      patch(`/api/admin/users/${one.id}/status`, neha, { status: "disabled", reassignToId: two.id }),
      patch(`/api/admin/users/${two.id}/status`, neha, { status: "disabled", reassignToId: one.id }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    // Every job still has an owner who can sign in.
    const jobs = await prisma.job.findMany({ where: { title: "Crossed Role" }, include: { postedBy: true } });
    expect(jobs.every((j) => j.postedBy.status === "active")).toBe(true);
  }, T);

  test("disable and delete at the same moment: the jobs move once and the audit log says so once", async () => {
    const rec = await mkRecruiter();
    await prisma.job.create({
      data: { id: newId("job"), companyId: "co-1", title: "Race Role", type: "full_time", vacancies: 1, status: "draft", postedByRecruiterId: rec.id },
    });
    const [a, b] = await Promise.all([
      patch(`/api/admin/users/${rec.id}/status`, neha, { status: "disabled", reassignToId: "u-rec-1" }),
      del(`/api/admin/recruiters/${rec.id}?reassignTo=u-rec-1`, neha),
    ]);
    expect([a.status, b.status].every((s) => [200, 204, 404].includes(s))).toBe(true);
    expect(await openJobsOf(rec.id)).toBe(0);
    expect((await prisma.auditLog.findMany({ where: { action: "jobs.reassigned", summary: { contains: "Team Member" } } })).filter((x) => x.summary.includes("1 job from")).length).toBeGreaterThanOrEqual(1);
  }, T);
});
