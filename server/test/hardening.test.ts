// Phase B18 — hardening: the "not a robot" check on login and the gate,
// "Remember me", the per-address limits, the logo's cache header, and the
// whole route table without a session.
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { Router } from "express";
import request from "supertest";
import { createApp } from "../src/app.js";
import {
  CODE_IP_RULE,
  LOGIN_IP_RULE,
  PUBLIC_WRITE_RULE,
  SIGNUP_IP_RULE,
  limitKey,
} from "../src/lib/rateLimit.js";
import { setHumanChecker } from "../src/lib/turnstile.js";
import { API_MOUNTS } from "../src/routes/index.js";
import { clearRateLimits, cookieOf, DEMO_PASSWORD, loginAs, postLogin, sessionCookieOf, sessionSetCookie } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { TEST_GATE_PASSPHRASE } from "./helpers/env.js";
import { FAKE_HOST, mustFixture, useFakeStorage, type FakeStorage } from "./helpers/fakeStorage.js";

const app = createApp();
const T = 60_000;
const GOOD_TOKEN = "a-real-person";

let fake: FakeStorage;

beforeAll(async () => {
  await resetAndSeed();
  fake = useFakeStorage();
}, DB_TIMEOUT);
beforeEach(clearRateLimits);
afterEach(() => setHumanChecker(undefined));

/** From here on only GOOD_TOKEN is "a person" — as Cloudflare would decide. */
const checkHumans = () => setHumanChecker(async (token) => token === GOOD_TOKEN);

const login = (body: object) => request(app).post("/api/auth/login").send(body);
const wrong = (email: string) => login({ email, password: "Wrong#Password1", turnstileToken: GOOD_TOKEN });

describe("login asks for the robot check after three wrong tries", () => {
  test("the first two wrong tries are plain; the third tells the form to show the check", async () => {
    checkHumans();
    const first = await login({ email: "amit@hirelens.com", password: "Wrong#Password1" });
    const second = await login({ email: "amit@hirelens.com", password: "Wrong#Password1" });
    const third = await login({ email: "amit@hirelens.com", password: "Wrong#Password1" });
    expect([first.status, second.status, third.status]).toEqual([401, 401, 401]);
    expect(first.body.error.code).toBeUndefined();
    expect(second.body.error.code).toBeUndefined();
    expect(third.body.error).toMatchObject({ message: "Invalid credentials.", code: "human-check" });
  }, T);

  test("after that a try without a valid token is refused before the password is looked at — and isn't counted", async () => {
    checkHumans();
    for (let i = 0; i < 3; i++) await wrong("amit@hirelens.com");
    for (const turnstileToken of [undefined, "", "a-bot"]) {
      // The right password: the answer must not say so.
      const res = await login({ email: "amit@hirelens.com", password: DEMO_PASSWORD, turnstileToken });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatchObject({ message: "Confirm you're not a robot to log in.", code: "human-check" });
      expect(sessionSetCookie(res)).toBeUndefined();
    }
    const row = await prisma.rateLimit.findUniqueOrThrow({ where: { key: limitKey.loginEmail("amit@hirelens.com") } });
    expect(row.count).toBe(3);
    expect(row.lockedUntil).toBeNull();
  }, T);

  test("a try without a token that would have been the last allowed one does not lock the email", async () => {
    checkHumans();
    for (let i = 0; i < 4; i++) await wrong("amit@hirelens.com");
    const res = await login({ email: "amit@hirelens.com", password: DEMO_PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("human-check");
    const row = await prisma.rateLimit.findUniqueOrThrow({ where: { key: limitKey.loginEmail("amit@hirelens.com") } });
    expect(row.count).toBe(4);
    expect(row.lockedUntil).toBeNull();
    expect((await login({ email: "amit@hirelens.com", password: DEMO_PASSWORD, turnstileToken: GOOD_TOKEN })).status).toBe(200);
  }, T);

  test("with a valid token the right password logs in, and a wrong one is counted as before", async () => {
    checkHumans();
    for (let i = 0; i < 3; i++) await wrong("amit@hirelens.com");
    const fourth = await wrong("amit@hirelens.com");
    expect(fourth.status).toBe(401);
    expect(fourth.body.error.code).toBe("human-check");
    const ok = await login({ email: "amit@hirelens.com", password: DEMO_PASSWORD, turnstileToken: GOOD_TOKEN });
    expect(ok.status).toBe(200);
    expect(ok.body.user.id).toBe("u-rec-1");
  }, T);

  test("an email nobody has is asked the same way — the check never shows which emails exist", async () => {
    checkHumans();
    for (let i = 0; i < 3; i++) await wrong("nobody.at.all@hirelens.com");
    const res = await login({ email: "nobody.at.all@hirelens.com", password: DEMO_PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("human-check");
  }, T);

  test("three wrong tries from one address ask everyone on it, whatever the email", async () => {
    checkHumans();
    for (let i = 0; i < 3; i++) await wrong(`someone${i}@hirelens.com`);
    const other = await login({ email: "neha@hirelens.com", password: DEMO_PASSWORD });
    expect(other.status).toBe(400);
    expect(other.body.error.code).toBe("human-check");
    expect((await login({ email: "neha@hirelens.com", password: DEMO_PASSWORD, turnstileToken: GOOD_TOKEN })).status).toBe(200);
  }, T);

  test("wrong tries older than 15 minutes no longer ask for the check", async () => {
    checkHumans();
    for (let i = 0; i < 3; i++) await wrong("sara@hirelens.com");
    await prisma.rateLimit.updateMany({ data: { windowStart: new Date(Date.now() - 16 * 60_000) } });
    expect((await login({ email: "sara@hirelens.com", password: DEMO_PASSWORD })).status).toBe(200);
  }, T);

  test("tries sent at the same instant can't outrun the count: only three are ever checked without a token", async () => {
    checkHumans();
    const burst = await Promise.all(
      Array.from({ length: 12 }, (_, i) => login({ email: "burst@hirelens.com", password: `Wrong#Guess${i}` }))
    );
    const checked = burst.filter((r) => r.status === 401).length;
    expect(checked).toBeLessThanOrEqual(3);
    expect(burst.every((r) => [400, 401, 429].includes(r.status))).toBe(true);
  }, T);

  test("with a token each time, a burst still stops at the lock: five checked, the rest refused", async () => {
    checkHumans();
    const burst = await Promise.all(Array.from({ length: 12 }, () => wrong("burst2@hirelens.com")));
    expect(burst.filter((r) => r.status === 401).length).toBe(5);
    expect(burst.filter((r) => r.status === 429).length).toBe(7);
    // …and the right password is refused too until the lock ends.
    expect((await login({ email: "burst2@hirelens.com", password: DEMO_PASSWORD, turnstileToken: GOOD_TOKEN })).status).toBe(429);
  }, T);

  test("a right password as the fifth try logs in and leaves no lock behind", async () => {
    checkHumans();
    for (let i = 0; i < 4; i++) await wrong("sara@hirelens.com");
    expect((await login({ email: "sara@hirelens.com", password: DEMO_PASSWORD, turnstileToken: GOOD_TOKEN })).status).toBe(200);
    const row = await prisma.rateLimit.findUniqueOrThrow({ where: { key: limitKey.loginEmail("sara@hirelens.com") } });
    expect([row.count, row.lockedUntil]).toEqual([0, null]);
    expect((await login({ email: "sara@hirelens.com", password: DEMO_PASSWORD, turnstileToken: GOOD_TOKEN })).status).toBe(200);
  }, T);

  test("a normal login never needs a token", async () => {
    checkHumans();
    expect((await postLogin(app, "priya@example.com", DEMO_PASSWORD)).status).toBe(200);
  }, T);
});

describe("the hidden gate checks for a person first", () => {
  const gate = (body: object) => request(app).post("/api/auth/superadmin").send(body);
  const NOPE = { error: { message: "Not available." } };
  const gateRow = () => prisma.superadminGate.findUniqueOrThrow({ where: { id: 1 } });

  beforeEach(async () => {
    await prisma.superadminGate.update({ where: { id: 1 }, data: { failures: 0, lockedUntil: null } });
  });

  test("no token or a bad one: the gate's one silent answer, and nothing is counted or logged", async () => {
    checkHumans();
    const before = await prisma.auditLog.count({ where: { action: "superadmin.login-failed" } });
    for (const body of [{ passphrase: TEST_GATE_PASSPHRASE }, { passphrase: "wrong", turnstileToken: "a-bot" }, {}]) {
      for (let i = 0; i < 4; i++) {
        const res = await gate(body);
        expect(res.status).toBe(401);
        expect(res.body).toEqual(NOPE);
        expect(sessionSetCookie(res)).toBeUndefined();
      }
    }
    // Twelve tries without a person: the gate is still open for its owner.
    expect((await gateRow()).failures).toBe(0);
    expect((await gateRow()).lockedUntil).toBeNull();
    expect(await prisma.auditLog.count({ where: { action: "superadmin.login-failed" } })).toBe(before);
    expect(await prisma.rateLimit.count({ where: { key: { startsWith: "gate:ip:" } } })).toBe(0);
    const ok = await gate({ passphrase: TEST_GATE_PASSPHRASE, turnstileToken: GOOD_TOKEN });
    expect(ok.status).toBe(200);
    expect(ok.body.user.role).toBe("superadmin");
  }, T);

  test("a person with the wrong passphrase is counted as before", async () => {
    checkHumans();
    expect((await gate({ passphrase: "wrong", turnstileToken: GOOD_TOKEN })).body).toEqual(NOPE);
    expect((await gateRow()).failures).toBe(1);
  }, T);
});

describe("Remember me", () => {
  test("unticked: the cookie has no lifetime of its own, and the session works", async () => {
    const res = await login({ email: "priya@example.com", password: DEMO_PASSWORD, remember: false });
    expect(res.status).toBe(200);
    const line = sessionSetCookie(res)!;
    expect(line).toContain("HttpOnly");
    expect(line).not.toContain("Max-Age");
    expect(line).not.toContain("Expires");
    const me = await request(app).get("/api/auth/me").set("Cookie", cookieOf(res));
    expect(me.body.user.email).toBe("priya@example.com");
  }, T);

  test("ticked, or not said: the cookie lasts the day", async () => {
    for (const body of [{ remember: true }, {}]) {
      const res = await login({ email: "priya@example.com", password: DEMO_PASSWORD, ...body });
      expect(sessionSetCookie(res)).toContain("Max-Age=86400");
    }
  }, T);

  test("anything but true or false is refused", async () => {
    const res = await login({ email: "priya@example.com", password: DEMO_PASSWORD, remember: "yes" });
    expect(res.status).toBe(400);
  }, T);

  test("changing the password keeps the choice: an unremembered browser stays unremembered", async () => {
    const NEW_PASSWORD = "Brand#New2026";
    const session = await login({ email: "karan@example.com", password: DEMO_PASSWORD, remember: false });
    try {
      const changed = await request(app)
        .post("/api/me/password")
        .set("Cookie", cookieOf(session))
        .send({ currentPassword: DEMO_PASSWORD, newPassword: NEW_PASSWORD });
      expect(changed.status).toBe(200);
      expect(sessionSetCookie(changed)).not.toContain("Max-Age");
    } finally {
      const { hashPassword } = await import("../src/lib/password.js");
      await prisma.user.updateMany({ where: { email: "karan@example.com" }, data: { passwordHash: await hashPassword(DEMO_PASSWORD) } });
    }
  }, T);
});

describe("per-address limits", () => {
  test("the numbers a shared network gets (owner, 2026-10-08)", () => {
    expect(SIGNUP_IP_RULE.limit).toBe(50);
    expect(CODE_IP_RULE.limit).toBe(100);
    expect(LOGIN_IP_RULE.limit).toBe(60);
    expect(PUBLIC_WRITE_RULE.limit).toBe(300);
  });

  const calls: [name: string, send: () => request.Test][] = [
    ["verify-email", () => request(app).post("/api/auth/verify-email").send({ email: "nobody@hirelens.com", code: "123456", password: "Some#Pass1" })],
    ["reset-password", () => request(app).post("/api/auth/reset-password").send({ email: "nobody@hirelens.com", code: "123456", password: "Some#Pass1" })],
    ["setup", () => request(app).post("/api/auth/setup").send({ ticket: "nope", code: "123456", password: "Some#Pass1" })],
    ["setup/resend", () => request(app).post("/api/auth/setup/resend").send({ ticket: "nope" })],
    ["uploads/confirm", () => request(app).post("/api/uploads/confirm").send({ key: "tmp/nope" })],
    ["uploads/discard", () => request(app).post("/api/uploads/discard").send({ key: "tmp/nope" })],
  ];

  test("every public write without a rule of its own is counted, and refused once the address has had its share", async () => {
    for (const [name, send] of calls) {
      await clearRateLimits();
      expect((await send()).status, name).not.toBe(429);
      const key = limitKey.publicWrite("::ffff:127.0.0.1");
      const row = await prisma.rateLimit.findFirst({ where: { key: { startsWith: "public:ip:" } } });
      expect(row?.count, `${name} (${key})`).toBe(1);
      // One short of the limit: the next is the last one let through.
      await prisma.rateLimit.update({ where: { key: row!.key }, data: { count: PUBLIC_WRITE_RULE.limit - 1 } });
      expect((await send()).status, name).not.toBe(429);
      const refused = await send();
      expect(refused.status, name).toBe(429);
      expect(refused.body.error.message).toBe("Too many requests from this network.");
      expect(Number(refused.headers["retry-after"])).toBeGreaterThan(0);
    }
  }, T);

  test("signing out is never refused", async () => {
    // One row: "::ffff:127.0.0.1" and "127.0.0.1" are the same network key (GE-004).
    expect(limitKey.publicWrite("::ffff:127.0.0.1")).toBe(limitKey.publicWrite("127.0.0.1"));
    await prisma.rateLimit.create({
      data: { key: limitKey.publicWrite("127.0.0.1"), count: 0, windowStart: new Date(), lockedUntil: new Date(Date.now() + 60_000) },
    });
    expect((await request(app).post("/api/auth/logout")).status).toBe(204);
  }, T);
});

describe("a logo may be kept by the browser; nothing else under /api may", () => {
  const key = "logos/co-1/b18.webp";

  test("a live company's logo: the redirect and the file may be kept for an hour, and the link outlives the cache", async () => {
    fake.browserPut(key, mustFixture("logo", "L03_webp_512.webp"), "image/webp");
    await prisma.company.update({ where: { id: "co-1" }, data: { logoKey: key } });
    try {
      const res = await request(app).get(`/api/files/${key}`);
      expect(res.status).toBe(302);
      expect(res.headers["cache-control"]).toBe("private, max-age=3600");
      const link = new URL(res.headers.location!);
      expect(link.origin).toBe(FAKE_HOST);
      expect(link.searchParams.get("cache")).toBe("private, max-age=3600, immutable");
      expect(Number(link.searchParams.get("expires"))).toBeGreaterThan(3600);

      // Asked for as JSON (the app opening a file itself): never kept.
      const json = await request(app).get(`/api/files/${key}?as=json`);
      expect(json.headers["cache-control"]).toBe("no-store");

      // A company that isn't live: only the super-admin sees it, and it is never kept.
      await prisma.company.update({ where: { id: "co-1" }, data: { status: "disabled", disabledAt: new Date() } });
      const guest = await request(app).get(`/api/files/${key}`);
      expect([guest.status, guest.headers["cache-control"]]).toEqual([404, "no-store"]);
      const superadmin = await request(app).get(`/api/files/${key}`).set("Cookie", await sessionCookieOf("u-super-1"));
      expect([superadmin.status, superadmin.headers["cache-control"]]).toEqual([302, "no-store"]);
      expect(new URL(superadmin.headers.location!).searchParams.get("cache")).toBeNull();
    } finally {
      await prisma.company.update({ where: { id: "co-1" }, data: { status: "active", disabledAt: null, logoKey: null } });
    }
  }, T);

  test("a resume's answer is never kept", async () => {
    const priya = await loginAs(app, "priya@example.com");
    const resume = await prisma.resume.findFirstOrThrow({ where: { candidateId: "u-cand-1" } });
    fake.browserPut(resume.key, new Uint8Array([37, 80, 68, 70]), "application/pdf");
    for (const suffix of ["", "?as=json", "?download=1"]) {
      const res = await request(app).get(`/api/files/${resume.key}${suffix}`).set("Cookie", priya);
      expect([200, 302], suffix).toContain(res.status);
      expect(res.headers["cache-control"], suffix).toBe("no-store");
    }
  }, T);
});

// ------------------------------------------------------- the route table ---

interface RouteLine {
  method: string;
  path: string;
}

/** Every route of every mounted router, with a made-up value for each parameter. */
function routeTable(): RouteLine[] {
  const lines: RouteLine[] = [];
  for (const [mount, router] of API_MOUNTS) {
    const stack = (router as Router & { stack: { route?: { path: string; methods: Record<string, boolean> } }[] }).stack;
    for (const layer of stack) {
      if (!layer.route) continue;
      const path = `/api${mount}${layer.route.path === "/" ? "" : layer.route.path}`
        .replace(/\/\*\w+/g, "/a/b.pdf")
        .replace(/:\w+/g, "x1");
      for (const method of Object.keys(layer.route.methods)) lines.push({ method: method.toUpperCase(), path });
    }
  }
  return lines;
}

/** The routes a guest may call. Anything not listed here must answer 401 without a session. */
const PUBLIC = new Set([
  "GET /api/health",
  "POST /api/auth/login",
  "POST /api/auth/logout",
  "POST /api/auth/setup/resend",
  "POST /api/auth/setup",
  "POST /api/auth/signup",
  "POST /api/auth/company-signup",
  "POST /api/auth/recruiter-requests",
  "POST /api/auth/verify-email/send",
  "POST /api/auth/verify-email",
  "POST /api/auth/forgot-password",
  "POST /api/auth/reset-password",
  // BUG-007: a waiting signup polls its approval status with a one-time ticket (rate-limited, no session).
  "POST /api/auth/request-status",
  "POST /api/auth/superadmin",
  // Phase 9: the public contact form (robot check + its own limits, no session).
  "POST /api/contact",
  "GET /api/lookups/signup",
  // Not public: their own secret (CRON_SECRET), and a 404 without it.
  "GET /api/internal/sweep",
  "POST /api/internal/sweep",
  // Guests upload a resume or a logo during a signup.
  "POST /api/uploads/presign",
  "POST /api/uploads/confirm",
  "POST /api/uploads/discard",
  "GET /api/files/logos/a/b.pdf",
  // The job board.
  "GET /api/jobs",
  "GET /api/jobs/locations",
  "GET /api/jobs/x1/similar",
  "GET /api/jobs/x1",
]);

describe("the whole route table without a session", () => {
  const table = routeTable();

  test("the table was really read (a change in Express would otherwise pass silently)", () => {
    expect(table.length).toBeGreaterThan(110);
    for (const line of PUBLIC) expect(table.some((r) => `${r.method} ${r.path}` === line), line).toBe(true);
  });

  test("every route that isn't on the public list answers 401 — before it reads the body or the database", async () => {
    const open: string[] = [];
    for (const { method, path } of table) {
      const name = `${method} ${path}`;
      if (PUBLIC.has(name)) continue;
      const res = await request(app)[method.toLowerCase() as "get" | "post" | "put" | "patch" | "delete"](path);
      if (res.status !== 401) open.push(`${name} → ${res.status}`);
      else expect(res.body.error.message, name).toBe("Please sign in to continue.");
    }
    expect(open).toEqual([]);
  }, 120_000);

  test("a forged or tampered cookie is no session either", async () => {
    for (const cookie of ["hl_session=not-a-token", "hl_session=eyJhbGciOiJub25lIn0.eyJzdWIiOiJ1LXN1cGVyLTEiLCJ0diI6MH0."]) {
      for (const path of ["/api/super/overview", "/api/admin/users", "/api/me/profile", "/api/notifications"]) {
        expect((await request(app).get(path).set("Cookie", cookie)).status, path).toBe(401);
      }
    }
  }, T);
});

describe("answers never carry a stack trace or the server's name", () => {
  test("a crash, a bad body and an unknown address are the plain error shape", async () => {
    const crashing = createApp({
      extendApi: (api) => {
        api.get("/boom", () => {
          throw new Error("secret detail at /srv/app/src/x.ts:1:1");
        });
      },
    });
    const crash = await request(crashing).get("/api/boom");
    expect(crash.status).toBe(500);
    expect(crash.body).toEqual({ error: { message: "Something went wrong on our side — please try again." } });
    expect(JSON.stringify(crash.body)).not.toContain("secret detail");

    const bad = await request(app).post("/api/auth/login").set("Content-Type", "application/json").send("{not json");
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).not.toMatch(/SyntaxError|at JSON|node_modules/);

    const big = await request(app).post("/api/auth/login").send({ email: "a@b.co", password: "x".repeat(1_100_000) });
    expect(big.status).toBe(413);

    const missing = await request(app).get("/api/no-such-thing");
    expect(missing.status).toBe(404);
    for (const res of [crash, bad, big, missing]) {
      expect(res.headers["x-powered-by"]).toBeUndefined();
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
    }
  }, T);
});
