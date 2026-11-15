// Sessions, RBAC and company scope (phases.md B5): GET /api/auth/me,
// POST /api/auth/logout, GET /api/me/account-status, the guards and the
// same-origin check.
//
// The guards are proven here on probe routes mounted for this file only; every
// real company-owned route repeats the "wrong role / wrong company / no
// session" tests in its own file, and idor.test.ts covers every id route.
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import jwt from "jsonwebtoken";
import type { Request, Response } from "express";
import request from "supertest";
import { createApp } from "../src/app.js";
import { config } from "../src/config.js";
import { signSession } from "../src/lib/session.js";
import {
  actorOf,
  assertSameCompany,
  requireAuth,
  requireCompanyAdmin,
  requireCompanyMember,
  requireRole,
  requireSuperAdmin,
} from "../src/middleware/requireAuth.js";
import {
  clearRateLimits,
  cookieFor,
  cookieOf,
  DEMO_PASSWORD,
  expectNoSecrets,
  loginAs,
  mkLoginUser,
  postLogin,
  sessionSetCookie,
  TEST_PASSWORD,
  tokenOf,
} from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { mkActiveCompany } from "./helpers/factory.js";
import { TEST_GATE_PASSPHRASE } from "./helpers/env.js";

const app = createApp({
  extendApi(api) {
    api.get("/_probe/any", requireAuth, (_req, res) => void res.json({ id: actorOf(res).id }));
    api.get("/_probe/candidate", requireRole("candidate"), (_req: Request, res: Response) => void res.json({ ok: true }));
    api.get("/_probe/member", requireCompanyMember, (_req: Request, res: Response) => void res.json({ ok: true }));
    api.get("/_probe/admin", requireCompanyAdmin, (_req: Request, res: Response) => void res.json({ ok: true }));
    api.get("/_probe/super", requireSuperAdmin, (_req: Request, res: Response) => void res.json({ ok: true }));
    // A company-owned resource by id, the way every later route reads one:
    // load the row, then check it belongs to the ACTOR's company.
    for (const method of ["get", "put", "patch", "delete"] as const) {
      api[method]("/_probe/jobs/:id", requireCompanyMember, async (req: Request, res: Response) => {
        const job = await prisma.job.findUnique({ where: { id: String(req.params.id) } });
        assertSameCompany(actorOf(res), job?.companyId);
        res.json({ id: job!.id, companyId: job!.companyId });
      });
    }
    // What a route sees as "who is asking" — whatever the request claims.
    api.post("/_probe/whoami", requireAuth, (_req, res) => {
      const actor = actorOf(res);
      res.json({ id: actor.id, role: actor.role, companyId: actor.companyId });
    });
    // A route whose author forgot the guard: actorOf must still refuse.
    api.get("/_probe/forgot-guard", (_req, res) => void res.json({ id: actorOf(res).id }));
  },
});
const T = 60_000;

const SIGNED_OUT = { error: { message: "Please sign in to continue.", action: "Sign in and try again." } };
const FORBIDDEN = { error: { message: "You don't have access to this.", action: "Go back to your dashboard." } };
const NOT_FOUND = { error: { message: "We couldn't find what you were looking for." } };

const get = (path: string, cookie?: string) => {
  const req = request(app).get(path);
  return cookie ? req.set("Cookie", cookie) : req;
};

/** One session per role, plus an admin and a recruiter of ANOTHER company. */
const session = {} as Record<"candidate" | "recruiter" | "admin" | "otherAdmin" | "otherRecruiter" | "superadmin", string>;

beforeAll(async () => {
  await resetAndSeed();
  session.candidate = await loginAs(app, "priya@example.com");
  session.recruiter = await loginAs(app, "amit@hirelens.com"); // co-1
  session.admin = await loginAs(app, "neha@hirelens.com"); // co-1
  session.otherAdmin = await loginAs(app, "ritu@threadline.in"); // co-2
  session.otherRecruiter = await loginAs(app, "sanjay@threadline.in"); // co-2
  const gate = await request(app).post("/api/auth/superadmin").send({ passphrase: TEST_GATE_PASSPHRASE });
  session.superadmin = cookieOf(gate);
  await clearRateLimits();
}, DB_TIMEOUT);
beforeEach(clearRateLimits);

describe("GET /api/auth/me", () => {
  test("no cookie → 401", async () => {
    const res = await get("/api/auth/me");
    expect(res.status).toBe(401);
    expect(res.body).toEqual(SIGNED_OUT);
  }, T);

  test("a session answers its own user and company — nothing secret", async () => {
    const res = await get("/api/auth/me", session.recruiter);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: "u-rec-1", role: "recruiter", companyId: "co-1", company: "HireLens Labs" });
    expect(res.body.company).toMatchObject({ id: "co-1", name: "HireLens Labs", status: "active" });
    expectNoSecrets(res.body);

    const candidate = await get("/api/auth/me", session.candidate);
    expect(candidate.body).toMatchObject({ user: { id: "u-cand-1", companyId: null }, company: null });

    const superadmin = await get("/api/auth/me", session.superadmin);
    expect(superadmin.body).toMatchObject({ user: { role: "superadmin", companyId: null }, company: null });
    expectNoSecrets(superadmin.body);
  }, T);
});

describe("forged, damaged and stale tokens are refused (always 401, never 200 or 500)", () => {
  const claims = { role: "admin", companyId: "co-1", tv: 0 };
  const good = { algorithm: "HS256" as const, subject: "u-admin-1", issuer: "hirelens", audience: "hirelens-web", expiresIn: 3600 };
  const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

  test("the reference token works (so the refusals below mean something)", async () => {
    expect((await get("/api/auth/me", cookieFor(jwt.sign(claims, config.jwtSecret, good)))).status).toBe(200);
  }, T);

  test("alg none, wrong secret, wrong algorithm, expired, wrong issuer/audience, tampered payload", async () => {
    const now = Math.floor(Date.now() / 1000);
    const real = tokenOf(session.recruiter);
    const [header, payload, signature] = real.split(".") as [string, string, string];
    const asAdmin = b64({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), sub: "u-admin-1", role: "admin" });

    const forged: Record<string, string> = {
      "alg none": `${b64({ alg: "none", typ: "JWT" })}.${b64({ ...claims, sub: "u-admin-1", iss: "hirelens", aud: "hirelens-web", exp: now + 3600 })}.`,
      "wrong secret": jwt.sign(claims, "another-secret-that-is-long-enough-000000", good),
      "HS512 instead of HS256": jwt.sign(claims, config.jwtSecret, { ...good, algorithm: "HS512" }),
      expired: jwt.sign(claims, config.jwtSecret, { ...good, expiresIn: -10 }),
      "no expiry at all is still bound to issuer/audience": jwt.sign(claims, config.jwtSecret, { algorithm: "HS256", subject: "u-admin-1" }),
      "wrong issuer": jwt.sign(claims, config.jwtSecret, { ...good, issuer: "someone-else" }),
      "wrong audience": jwt.sign(claims, config.jwtSecret, { ...good, audience: "another-app" }),
      "payload swapped to another user": `${header}.${asAdmin}.${signature}`,
      "signature cut": `${header}.${payload}.${signature.slice(0, -4)}`,
      "no subject": jwt.sign(claims, config.jwtSecret, { algorithm: "HS256", issuer: "hirelens", audience: "hirelens-web", expiresIn: 3600 }),
      "not a number tv": jwt.sign({ ...claims, tv: "0" }, config.jwtSecret, good),
    };
    for (const [name, token] of Object.entries(forged)) {
      const res = await get("/api/auth/me", cookieFor(token));
      expect(`${name}: ${res.status}`).toBe(`${name}: 401`);
      expect(res.body).toEqual(SIGNED_OUT);
    }
  }, T);

  test("malformed cookies", async () => {
    for (const value of ["", "null", "undefined", "....", "a.b.c", "x".repeat(5000), "Bearer abc"]) {
      const res = await get("/api/auth/me", cookieFor(value));
      expect(res.status).toBe(401);
    }
    // A header some APIs accept is not a session here.
    const bearer = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${tokenOf(session.admin)}`);
    expect(bearer.status).toBe(401);
  }, T);

  test("a token for a user that doesn't exist", async () => {
    const res = await get("/api/auth/me", cookieFor(signSession({ sub: "u-nobody", role: "admin", companyId: "co-1", tv: 0 })));
    expect(res.status).toBe(401);
  }, T);

  test("the role and company in the token are NOT trusted — the database decides", async () => {
    // A genuinely signed token that lies about role and company.
    const priya = await prisma.user.findUniqueOrThrow({ where: { id: "u-cand-1" } });
    const lying = cookieFor(signSession({ sub: "u-cand-1", role: "superadmin", companyId: "co-1", tv: priya.tokenVersion }));
    const who = await request(app).post("/api/_probe/whoami").set("Cookie", lying).send({});
    expect(who.body).toEqual({ id: "u-cand-1", role: "candidate", companyId: null });
    expect((await get("/api/_probe/super", lying)).status).toBe(403);
    expect((await get("/api/_probe/admin", lying)).status).toBe(403);
  }, T);
});

describe("a session ends the moment the account changes", () => {
  test("a tokenVersion bump refuses the old cookie; a new login works", async () => {
    const user = await mkLoginUser();
    const cookie = await loginAs(app, user.email, TEST_PASSWORD);
    expect((await get("/api/auth/me", cookie)).status).toBe(200);

    await prisma.user.update({ where: { id: user.id }, data: { tokenVersion: { increment: 1 } } });
    expect((await get("/api/auth/me", cookie)).status).toBe(401);
    expect((await get("/api/me/account-status", cookie)).status).toBe(401);

    const again = await loginAs(app, user.email, TEST_PASSWORD);
    expect((await get("/api/auth/me", again)).status).toBe(200);
  }, T);

  test("disabled, invited, pending, rejected and deleted mid-session: the next request is refused, and account-status says why", async () => {
    for (const status of ["disabled", "invited", "pending", "rejected"] as const) {
      const user = await mkLoginUser();
      const cookie = await loginAs(app, user.email, TEST_PASSWORD);
      await prisma.user.update({ where: { id: user.id }, data: { status } });
      expect((await get("/api/auth/me", cookie)).status).toBe(401);
      expect((await get("/api/_probe/any", cookie)).status).toBe(401);
      expect((await get("/api/me/account-status", cookie)).body).toEqual({ status });
    }
    const user = await mkLoginUser();
    const cookie = await loginAs(app, user.email, TEST_PASSWORD);
    await prisma.user.update({ where: { id: user.id }, data: { deletedAt: new Date() } });
    expect((await get("/api/auth/me", cookie)).status).toBe(401);
    expect((await get("/api/me/account-status", cookie)).body).toEqual({ status: "deleted" });
  }, T);

  test("a company disabled mid-session locks out its admin and recruiter; candidates are untouched", async () => {
    const { company, admin, recruiter } = await mkActiveCompany();
    const hash = (await mkLoginUser()).passwordHash;
    await prisma.user.updateMany({ where: { id: { in: [admin.id, recruiter.id] } }, data: { status: "active", passwordHash: hash, emailVerifiedAt: new Date() } });
    const cookies = [await loginAs(app, admin.email, TEST_PASSWORD), await loginAs(app, recruiter.email, TEST_PASSWORD)];
    for (const cookie of cookies) expect((await get("/api/_probe/member", cookie)).status).toBe(200);

    await prisma.company.update({ where: { id: company.id }, data: { status: "disabled", disabledAt: new Date() } });
    for (const cookie of cookies) {
      expect((await get("/api/auth/me", cookie)).status).toBe(401);
      expect((await get("/api/_probe/member", cookie)).status).toBe(401);
      expect((await get("/api/me/account-status", cookie)).body).toEqual({ status: "company-disabled" });
    }
    expect((await get("/api/auth/me", session.candidate)).status).toBe(200);
  }, T);
});

describe("GET /api/me/account-status", () => {
  test("active → { status: 'active' }; no cookie or a forged one → 401", async () => {
    for (const cookie of Object.values(session)) {
      expect((await get("/api/me/account-status", cookie)).body).toEqual({ status: "active" });
    }
    expect((await get("/api/me/account-status")).status).toBe(401);
    expect((await get("/api/me/account-status", cookieFor("a.b.c"))).status).toBe(401);
  }, T);

  test("it describes only the caller — an id in the query or body changes nothing", async () => {
    const res = await get("/api/me/account-status?userId=u-rec-4&id=u-rec-4", session.candidate); // Farhan is disabled
    expect(res.body).toEqual({ status: "active" });
  }, T);

  test("a signed cookie whose user row is gone → 'missing'", async () => {
    const res = await get("/api/me/account-status", cookieFor(signSession({ sub: "u-gone", role: "candidate", companyId: null, tv: 0 })));
    expect(res.body).toEqual({ status: "missing" });
  }, T);
});

describe("POST /api/auth/logout", () => {
  test("clears the cookie with the attributes it was set with, and the old token is dead on the server", async () => {
    const user = await mkLoginUser();
    const cookie = await loginAs(app, user.email, TEST_PASSWORD);
    const other = await loginAs(app, user.email, TEST_PASSWORD); // a second device

    const res = await request(app).post("/api/auth/logout").set("Cookie", cookie);
    expect(res.status).toBe(204);
    const line = sessionSetCookie(res)!;
    expect(line).toMatch(/^hl_session=;/);
    expect(line).toContain("Path=/");
    expect(line).toContain("HttpOnly");
    expect(line).toContain("SameSite=Lax");
    // BUG-005: the readable "signed in" flag goes away with the session, and is not HttpOnly.
    const lines = ([] as string[]).concat(res.headers["set-cookie"] as unknown as string[]);
    const hint = lines.find((l) => l.startsWith("hl_in=;"));
    expect(hint).toBeDefined();
    expect(hint).not.toContain("HttpOnly");
    expect(line).toContain("Expires=Thu, 01 Jan 1970");

    // A copy of the cookie kept by someone else no longer works — on any device.
    expect((await get("/api/auth/me", cookie)).status).toBe(401);
    expect((await get("/api/auth/me", other)).status).toBe(401);
    expect((await postLogin(app, user.email, TEST_PASSWORD)).status).toBe(200);
  }, T);

  test("idempotent: no cookie, a dead cookie and a forged cookie all answer 204 and change nothing", async () => {
    expect((await request(app).post("/api/auth/logout")).status).toBe(204);

    const user = await mkLoginUser();
    const cookie = await loginAs(app, user.email, TEST_PASSWORD);
    await request(app).post("/api/auth/logout").set("Cookie", cookie);
    const fresh = await loginAs(app, user.email, TEST_PASSWORD);
    // Replaying the logged-out cookie must not sign the new session out.
    expect((await request(app).post("/api/auth/logout").set("Cookie", cookie)).status).toBe(204);
    expect((await get("/api/auth/me", fresh)).status).toBe(200);

    const forged = cookieFor(jwt.sign({ role: "candidate", companyId: null, tv: 1 }, "x".repeat(40), { subject: user.id }));
    expect((await request(app).post("/api/auth/logout").set("Cookie", forged)).status).toBe(204);
    expect((await get("/api/auth/me", fresh)).status).toBe(200);
  }, T);

  test("logout is not reachable with GET (no state change by a link or an <img>)", async () => {
    const res = await get("/api/auth/logout", session.candidate);
    expect(res.status).toBe(404);
    expect((await get("/api/auth/me", session.candidate)).status).toBe(200);
  }, T);
});

describe("RBAC matrix: every guard × every role", () => {
  //                         none  candidate recruiter admin  super
  const matrix: Record<string, [number, number, number, number, number]> = {
    "/api/auth/me":          [401, 200, 200, 200, 200],
    "/api/_probe/any":       [401, 200, 200, 200, 200],
    "/api/_probe/candidate": [401, 200, 403, 403, 403],
    "/api/_probe/member":    [401, 403, 200, 200, 403],
    "/api/_probe/admin":     [401, 403, 403, 200, 403],
    "/api/_probe/super":     [401, 403, 403, 403, 200],
    "/api/_probe/forgot-guard": [401, 401, 401, 401, 401],
  };
  const roles = [undefined, "candidate", "recruiter", "admin", "superadmin"] as const;

  for (const [path, expected] of Object.entries(matrix)) {
    test(path, async () => {
      for (const [i, role] of roles.entries()) {
        const res = await get(path, role ? session[role] : undefined);
        expect(`${role ?? "no session"} → ${res.status}`).toBe(`${role ?? "no session"} → ${expected[i]}`);
        if (res.status === 401) expect(res.body).toEqual(SIGNED_OUT);
        if (res.status === 403) expect(res.body).toEqual(FORBIDDEN);
      }
    }, T);
  }

  test("a member of a company that isn't active (pending) can't use company routes", async () => {
    const { company, admin, recruiter } = await mkActiveCompany();
    const hash = (await mkLoginUser()).passwordHash;
    await prisma.user.updateMany({ where: { id: { in: [admin.id, recruiter.id] } }, data: { status: "active", passwordHash: hash, emailVerifiedAt: new Date() } });
    const cookie = await loginAs(app, admin.email, TEST_PASSWORD);
    expect((await get("/api/_probe/admin", cookie)).status).toBe(200);
    await prisma.company.update({ where: { id: company.id }, data: { status: "pending", approvedAt: null } });
    expect((await get("/api/_probe/admin", cookie)).status).toBe(403);
    expect((await get("/api/_probe/any", cookie)).status).toBe(200);
  }, T);
});

describe("company scope (IDOR): another company's id answers the same 404 as a missing one", () => {
  // job-1 belongs to co-1 (HireLens Labs).
  test("own company → 200; another company's admin and recruiter → 404, on every verb", async () => {
    for (const method of ["get", "put", "patch", "delete"] as const) {
      expect((await request(app)[method]("/api/_probe/jobs/job-1").set("Cookie", session.admin)).status).toBe(200);
      expect((await request(app)[method]("/api/_probe/jobs/job-1").set("Cookie", session.recruiter)).status).toBe(200);
      for (const cookie of [session.otherAdmin, session.otherRecruiter]) {
        const foreign = await request(app)[method]("/api/_probe/jobs/job-1").set("Cookie", cookie);
        const missing = await request(app)[method]("/api/_probe/jobs/job-does-not-exist").set("Cookie", cookie);
        expect(foreign.status).toBe(404);
        expect(foreign.body).toEqual(NOT_FOUND);
        // Indistinguishable: the answer never confirms the row exists.
        expect(foreign.body).toEqual(missing.body);
        expect(foreign.status).toBe(missing.status);
      }
    }
  }, T);

  test("candidates, the super-admin and signed-out callers never reach a company's row", async () => {
    expect((await get("/api/_probe/jobs/job-1", session.candidate)).status).toBe(403);
    // Governs companies, never reads inside them.
    expect((await get("/api/_probe/jobs/job-1", session.superadmin)).status).toBe(403);
    expect((await get("/api/_probe/jobs/job-1")).status).toBe(401);
  }, T);

  test("a companyId, role or user id in the body, query or headers changes nothing — the actor is the cookie", async () => {
    const res = await request(app)
      .post("/api/_probe/whoami?companyId=co-1&role=admin&userId=u-admin-1")
      .set("Cookie", session.otherRecruiter)
      .set("X-Company-Id", "co-1")
      .set("X-User-Id", "u-admin-1")
      .send({ companyId: "co-1", role: "admin", id: "u-admin-1", userId: "u-admin-1" });
    expect(res.body).toEqual({ id: "u-rec-5", role: "recruiter", companyId: "co-2" });

    const job = await request(app)
      .get("/api/_probe/jobs/job-1?companyId=co-1")
      .set("Cookie", session.otherAdmin)
      .set("X-Company-Id", "co-1");
    expect(job.status).toBe(404);
  }, T);

  test("hostile ids: traversal, encodings and SQL fragments are just ids that don't exist", async () => {
    for (const id of ["..%2F..%2F.env", "%2e%2e%2fjob-1", "job-1'%20OR%20'1'='1", "job-1%00", "*", "{{7*7}}"]) {
      const res = await get(`/api/_probe/jobs/${id}`, session.otherAdmin);
      expect(`${id} → ${[400, 404].includes(res.status) ? "refused" : res.status}`).toBe(`${id} → refused`);
      expect(res.text).not.toContain("prisma");
      expect(res.text).not.toMatch(/\n\s+at /);
    }
  }, T);
});

describe("same-origin check (CSRF)", () => {
  const login = () => request(app).post("/api/auth/login");
  const body = { email: "priya@example.com", password: DEMO_PASSWORD };

  test("a request from another site is refused, whatever it carries", async () => {
    for (const origin of ["https://evil.example.com", "http://localhost:5173.evil.com", "https://localhost", "null"]) {
      const res = await login().set("Origin", origin).send(body);
      expect(res.status).toBe(403);
      expect(res.body.error.message).toBe("This request didn't come from HireLens.");
    }
    const fetchSite = await login().set("Sec-Fetch-Site", "cross-site").send(body);
    expect(fetchSite.status).toBe(403);

    // A cross-site logout with the victim's cookie does nothing.
    const cookie = await loginAs(app, "meera@example.com");
    const logout = await request(app).post("/api/auth/logout").set("Cookie", cookie).set("Origin", "https://evil.example.com");
    expect(logout.status).toBe(403);
    expect((await get("/api/auth/me", cookie)).status).toBe(200);
  }, T);

  test("the site's own origin, and callers with no origin, pass", async () => {
    expect((await login().set("Origin", config.clientUrl).send(body)).status).toBe(200);
    expect((await login().set("Sec-Fetch-Site", "same-origin").send(body)).status).toBe(200);
    expect((await login().send(body)).status).toBe(200);
  }, T);

  test("a body that isn't JSON is refused — a plain HTML form can't post here", async () => {
    for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x"]) {
      const res = await login().set("Content-Type", type).send(JSON.stringify(body));
      expect(res.status).toBe(415);
    }
  }, T);

  test("reads are not restricted by origin", async () => {
    const res = await request(app).get("/api/health").set("Origin", "https://evil.example.com");
    expect(res.status).toBe(200);
    // …and no CORS header invites another site to read the answer.
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    const pre = await request(app).options("/api/auth/login").set("Origin", "https://evil.example.com").set("Access-Control-Request-Method", "POST");
    expect(pre.headers["access-control-allow-origin"]).toBeUndefined();
  }, T);
});

describe("nothing leaks and nothing fails open", () => {
  test("the usual suspects don't exist, and unknown routes answer the plain 404", async () => {
    for (const path of ["/metrics", "/debug", "/graphql", "/.env", "/.git/config", "/api/docs", "/api/users", "/api/logs"]) {
      const res = await get(path, session.superadmin);
      expect(res.status).toBe(404);
      expect(res.body).toEqual(NOT_FOUND);
    }
  }, T);

  // B8: /api/admin and /api/super are real prefixes now, each behind ONE guard
  // for everything under it — so a route added later can't be left open. There
  // is still no index: the right role gets the plain 404, anyone else is
  // refused before the path is even looked at.
  test("the guarded prefixes have no index, and refuse the wrong role on any path", async () => {
    for (const [path, owner, other] of [
      ["/api/admin", session.admin, session.superadmin],
      ["/api/super", session.superadmin, session.admin],
    ] as const) {
      for (const suffix of ["", "/nope"]) {
        const mine = await get(path + suffix, owner);
        expect(mine.status).toBe(404);
        expect(mine.body).toEqual(NOT_FOUND);
        expect((await get(path + suffix, other)).status).toBe(403);
        expect((await get(path + suffix, session.candidate)).status).toBe(403);
        expect((await get(path + suffix)).status).toBe(401);
      }
    }
  }, T);

  test("health says nothing beyond up/down", async () => {
    const res = await get("/api/health");
    expect(Object.keys(res.body).sort()).toEqual(["db", "ok", "time"]);
    expect(res.headers["x-powered-by"]).toBeUndefined();
  }, T);
});
