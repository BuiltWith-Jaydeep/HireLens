// POST /api/auth/login (phases.md B5; rules: signup-and-approval-flow.md §8.1).
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import {
  clearRateLimits,
  DEMO_PASSWORD,
  expectNoSecrets,
  mkLoginUser,
  postLogin,
  sessionSetCookie,
  TEST_PASSWORD,
} from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { future, mkActiveCompany, mkCompany, newId, past } from "./helpers/factory.js";

const app = createApp();
const T = 60_000;

beforeAll(resetAndSeed, DB_TIMEOUT);
beforeEach(clearRateLimits);

const INVALID = {
  error: { message: "Invalid credentials.", action: "Check your email and password, then try again." },
};

describe("a successful login", () => {
  test("each password role gets a session cookie and its own user — nothing secret in the body", async () => {
    const cases = [
      ["priya@example.com", "candidate", null, undefined],
      ["amit@hirelens.com", "recruiter", "co-1", "HireLens Labs"],
      ["neha@hirelens.com", "admin", "co-1", "HireLens Labs"],
    ] as const;
    for (const [email, role, companyId, company] of cases) {
      const res = await postLogin(app, email, DEMO_PASSWORD);
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ email, role, status: "active", companyId });
      expect(res.body.user.company).toBe(company);
      expect(res.body.company?.id ?? null).toBe(companyId);
      expect(sessionSetCookie(res)).toBeTruthy();
      expectNoSecrets(res.body);
      expect(res.headers["cache-control"]).toBe("no-store");
    }
  }, T);

  test("the email is trimmed and case-insensitive", async () => {
    const res = await postLogin(app, "  AMIT@HireLens.com ", DEMO_PASSWORD);
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe("u-rec-1");
  }, T);

  test("cookie flags: HttpOnly, SameSite=Lax, Path=/, 1 day — and no Secure on plain http", async () => {
    const line = sessionSetCookie(await postLogin(app, "amit@hirelens.com", DEMO_PASSWORD))!;
    expect(line).toContain("HttpOnly");
    expect(line).toContain("SameSite=Lax");
    expect(line).toContain("Path=/");
    expect(line).toContain("Max-Age=86400");
    expect(line).not.toContain("Secure");
  }, T);

  test("the cookie is Secure in production and on every Vercel deployment", () => {
    const base = { JWT_SECRET: "x".repeat(48), DATABASE_URL: "postgresql://u:p@localhost/db", S3_ENDPOINT: "https://s3.eu-central-003.backblazeb2.com", S3_REGION: "eu-central-003", S3_BUCKET: "b", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s" };
    expect(loadConfig(base).secureCookies).toBe(false);
    expect(loadConfig({ ...base, NODE_ENV: "production" }).secureCookies).toBe(true);
    expect(loadConfig({ ...base, VERCEL: "1" }).secureCookies).toBe(true);
    expect(loadConfig({ ...base, VERCEL: "1" }).trustProxy).toBe(true);
    expect(loadConfig(base).trustProxy).toBe(false);
  });

  test("fields the form never sends are ignored — a body can't pick a role or company", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "priya@example.com", password: DEMO_PASSWORD, role: "admin", companyId: "co-1", status: "active" });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ role: "candidate", companyId: null });
  }, T);
});

describe("wrong credentials never reveal anything", () => {
  test("unknown email, wrong password, the super-admin and a deleted account: the SAME answer", async () => {
    const superadmin = await prisma.user.findFirstOrThrow({ where: { role: "superadmin" } });
    const deleted = await mkLoginUser({ deletedAt: new Date() });
    const tries: [string, string][] = [
      ["nobody.at.all@hirelens.com", DEMO_PASSWORD],
      ["amit@hirelens.com", "Wrong#Password1"],
      [superadmin.email, DEMO_PASSWORD],
      [deleted.email, TEST_PASSWORD],
      ["not-an-email", DEMO_PASSWORD],
    ];
    for (const [email, password] of tries) {
      // From the third wrong try on the answer also asks for the robot check (B18).
      await clearRateLimits();
      const res = await postLogin(app, email, password);
      expect(res.status).toBe(401);
      expect(res.body).toEqual(INVALID);
      expect(sessionSetCookie(res)).toBeUndefined();
    }
  }, T);

  test("a wrong password never reveals the account's state", async () => {
    // Seeded: Rajesh is invited, Farhan disabled, Mohan pending.
    for (const email of ["rajesh@hirelens.com", "farhan@hirelens.com", "mohan@greenleaf.co.in"]) {
      await clearRateLimits(); // the third wrong try from one address also asks for the robot check (B18)
      const res = await postLogin(app, email, "Wrong#Password1");
      expect(res.status).toBe(401);
      expect(res.body).toEqual(INVALID);
    }
  }, T);

  test("an unknown email takes about as long as a wrong password (no timing probe)", async () => {
    const time = async (email: string) => {
      const started = performance.now();
      await postLogin(app, email, "Wrong#Password1");
      return performance.now() - started;
    };
    await time("warm.up@hirelens.com"); // builds the throw-away hash once
    await clearRateLimits();
    const known = await time("amit@hirelens.com");
    const unknown = await time("nobody.at.all@hirelens.com");
    // Both do one bcrypt comparison at the same cost. Without it the unknown
    // email would return in a fraction of the time.
    expect(unknown).toBeGreaterThan(known * 0.4);
  }, T);

  test("wrong JSON types are refused with a 400, never coerced and never a 500", async () => {
    const bodies = [
      { email: ["amit@hirelens.com"], password: DEMO_PASSWORD },
      { email: { $ne: null }, password: DEMO_PASSWORD },
      { email: 123, password: DEMO_PASSWORD },
      { email: null, password: DEMO_PASSWORD },
      { email: "amit@hirelens.com", password: ["x"] },
      { email: "amit@hirelens.com" },
      { email: "amit@hirelens.com\u0000", password: DEMO_PASSWORD },
      { email: "a".repeat(300) + "@x.co", password: DEMO_PASSWORD },
      { email: "amit@hirelens.com", password: "p".repeat(5000) },
      {},
    ];
    for (const body of bodies) {
      const res = await request(app).post("/api/auth/login").send(body);
      expect(res.status).toBe(400);
      expect(typeof res.body.error.message).toBe("string");
    }
  }, T);

  test("hostile strings in the email are just an unknown email", async () => {
    for (const email of ["' OR '1'='1", "admin'--", "{{7*7}}", "<script>alert(1)</script>@x.co", "../../etc/passwd"]) {
      const res = await postLogin(app, email, DEMO_PASSWORD);
      expect(res.status).toBe(401);
      expect(res.body).toEqual(INVALID);
      await clearRateLimits();
    }
  }, T);
});

describe("each account state has its own answer — only after the password matched", () => {
  test("pending approval: a company admin and a recruiter are told who is reviewing", async () => {
    const admin = await postLogin(app, "mohan@greenleaf.co.in", DEMO_PASSWORD);
    expect(admin.status).toBe(403);
    expect(admin.body.error.code).toBe("pending-approval");
    expect(admin.body.error.message).toMatch(/Your company registration for .+ is waiting for HireLens review\./);

    const recruiter = await postLogin(app, "nikhil@hirelens.com", DEMO_PASSWORD);
    expect(recruiter.status).toBe(403);
    expect(recruiter.body.error.code).toBe("pending-approval");
    expect(recruiter.body.error.message).toBe("Your request to join HireLens Labs is waiting for its admin's approval.");
    expect(sessionSetCookie(recruiter)).toBeUndefined();
  }, T);

  test("pending + an unverified signup → verify-email, and a code is recorded", async () => {
    const { company, admin } = await mkCompany();
    await prisma.user.update({ where: { id: admin.id }, data: { passwordHash: (await mkLoginUser()).passwordHash } });
    await prisma.accessRequest.create({
      data: { id: newId("accessRequest"), kind: "company_registration", status: "unverified", userId: admin.id, companyId: company.id, expiresAt: future() },
    });
    const res = await postLogin(app, admin.email, TEST_PASSWORD);
    expect(res.status).toBe(403);
    expect(res.body.error).toMatchObject({ code: "verify-email", data: { email: admin.email } });
    const mail = await prisma.emailLog.findFirstOrThrow({ where: { to: admin.email } });
    expect(mail).toMatchObject({ kind: "verification-code", status: "logged" });
  }, T);

  test("rejected → the reason and when to apply again", async () => {
    const { company, admin } = await mkCompany({ status: "rejected", rejectionReason: "Not a real company." });
    await prisma.user.update({
      where: { id: admin.id },
      data: { status: "rejected", passwordHash: (await mkLoginUser()).passwordHash, emailVerifiedAt: past() },
    });
    const request_ = {
      id: newId("accessRequest"),
      kind: "company_registration" as const,
      status: "rejected" as const,
      userId: admin.id,
      companyId: company.id,
      verifiedAt: past(2 * 3_600_000),
      reviewerId: "u-super-1",
      rejectionReason: "The website does not belong to this company.",
      expiresAt: future(),
    };
    await prisma.accessRequest.create({ data: { ...request_, reviewedAt: past(3_600_000) } });

    const res = await postLogin(app, admin.email, TEST_PASSWORD);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("request-rejected");
    expect(res.body.error.message).toContain("was not approved. Reason: The website does not belong to this company.");
    expect(res.body.error.action).toMatch(/^You can apply again after .+ IST\.$/);

    // Once the cooldown is over, the answer says so.
    await prisma.accessRequest.update({ where: { id: request_.id }, data: { reviewedAt: past(48 * 3_600_000), verifiedAt: past(49 * 3_600_000), createdAt: past(50 * 3_600_000) } });
    const later = await postLogin(app, admin.email, TEST_PASSWORD);
    expect(later.body.error.action).toBe("You can sign up again now.");
  }, T);

  test("disabled: a recruiter and a candidate each get the right next step", async () => {
    const recruiter = await postLogin(app, "farhan@hirelens.com", DEMO_PASSWORD);
    expect(recruiter.status).toBe(403);
    expect(recruiter.body.error.message).toBe("This account has been disabled, so you can't log in.");
    expect(recruiter.body.error.action).toBe("Contact your company's HireLens admin to have it re-enabled.");
    expect(recruiter.body.error.code).toBeUndefined();

    const candidate = await postLogin(app, "dev@example.com", DEMO_PASSWORD);
    expect(candidate.status).toBe(403);
    expect(candidate.body.error.action).toBe("Contact HireLens support to have it re-enabled.");
  }, T);

  test("a disabled company locks out its recruiter AND its admin; enabling it lets them back in", async () => {
    const { company, admin, recruiter } = await mkActiveCompany();
    const hash = (await mkLoginUser()).passwordHash;
    await prisma.user.updateMany({
      where: { id: { in: [admin.id, recruiter.id] } },
      data: { status: "active", passwordHash: hash, emailVerifiedAt: new Date() },
    });
    expect((await postLogin(app, recruiter.email, TEST_PASSWORD)).status).toBe(200);

    await prisma.company.update({ where: { id: company.id }, data: { status: "disabled", disabledAt: new Date() } });
    for (const email of [admin.email, recruiter.email]) {
      const res = await postLogin(app, email, TEST_PASSWORD);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("company-disabled");
      expect(res.body.error.message).toBe(`${company.name}'s HireLens account is disabled, so its team can't log in.`);
      expect(sessionSetCookie(res)).toBeUndefined();
    }

    await prisma.company.update({ where: { id: company.id }, data: { status: "active", disabledAt: null } });
    expect((await postLogin(app, admin.email, TEST_PASSWORD)).status).toBe(200);
  }, T);

  test("invited → setup-account with a ticket; only the ticket's hash is stored", async () => {
    const res = await postLogin(app, "rajesh@hirelens.com", DEMO_PASSWORD);
    expect(res.status).toBe(403);
    expect(res.body.error).toMatchObject({ code: "setup-account", message: "Finish setting up your account." });
    expect(res.body.error.data.email).toBe("rajesh@hirelens.com");
    const ticket = res.body.error.data.ticket as string;
    expect(ticket).toMatch(/^[0-9a-f]{64}$/);
    expect(sessionSetCookie(res)).toBeUndefined();

    const rows = await prisma.setupTicket.findMany({ where: { userId: "u-rec-3" } });
    expect(rows.length).toBe(1);
    expect(rows[0]!.id).not.toBe(ticket);
    const minutes = (rows[0]!.expiresAt.getTime() - rows[0]!.createdAt.getTime()) / 60_000;
    expect(minutes).toBe(30);
    expect((await prisma.emailLog.findFirstOrThrow({ where: { to: "rajesh@hirelens.com" } })).kind).toBe("account-setup-code");
  }, T);

  test("active but the email was never verified → verify-email", async () => {
    const user = await mkLoginUser({ emailVerifiedAt: null });
    const res = await postLogin(app, user.email, TEST_PASSWORD);
    expect(res.status).toBe(403);
    expect(res.body.error).toMatchObject({
      code: "verify-email",
      message: "Verify your email before logging in.",
      data: { email: user.email },
    });
  }, T);

  test("a deleted account's email can belong to a new account, which logs in", async () => {
    const old = await mkLoginUser({ deletedAt: new Date() });
    const fresh = await mkLoginUser({ email: old.email });
    const res = await postLogin(app, old.email, TEST_PASSWORD);
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(fresh.id);
  }, T);
});

describe("rate limit and lockout (counters live in Postgres)", () => {
  const wrong = (email: string, headers: Record<string, string> = {}) =>
    request(app).post("/api/auth/login").set(headers).send({ email, password: "Wrong#Password1" });

  test("5 wrong tries lock the email: the 6th gets the lockout message, and so does the right password", async () => {
    for (let i = 0; i < 5; i++) expect((await wrong("amit@hirelens.com")).status).toBe(401);

    const sixth = await wrong("amit@hirelens.com");
    expect(sixth.status).toBe(429);
    expect(sixth.body.error.message).toBe("Too many failed login attempts.");
    expect(sixth.body.error.action).toBe("Wait 15 minutes, then try again.");
    expect(Number(sixth.headers["retry-after"])).toBeGreaterThan(14 * 60);

    const right = await postLogin(app, "amit@hirelens.com", DEMO_PASSWORD);
    expect(right.status).toBe(429);
    expect(sessionSetCookie(right)).toBeUndefined();

    // The counter is a database row, not process memory: a new app instance sees it.
    expect((await postLogin(createApp(), "amit@hirelens.com", DEMO_PASSWORD)).status).toBe(429);
    const row = await prisma.rateLimit.findUniqueOrThrow({ where: { key: "login:email:amit@hirelens.com" } });
    expect(row.lockedUntil!.getTime()).toBeGreaterThan(Date.now());

    // Another account is not affected, and the lock ends by itself.
    expect((await postLogin(app, "neha@hirelens.com", DEMO_PASSWORD)).status).toBe(200);
    await prisma.rateLimit.update({ where: { key: row.key }, data: { lockedUntil: past(1000) } });
    expect((await postLogin(app, "amit@hirelens.com", DEMO_PASSWORD)).status).toBe(200);
  }, T);

  test("an unknown email is locked the same way — the lockout doesn't show which emails exist", async () => {
    for (let i = 0; i < 5; i++) expect((await wrong("ghost@hirelens.com")).status).toBe(401);
    const sixth = await wrong("ghost@hirelens.com");
    expect(sixth.status).toBe(429);
    expect(sixth.body.error.message).toBe("Too many failed login attempts.");
  }, T);

  test("a successful login forgets the earlier wrong tries", async () => {
    for (let i = 0; i < 4; i++) await wrong("neha@hirelens.com");
    expect((await postLogin(app, "neha@hirelens.com", DEMO_PASSWORD)).status).toBe(200);
    for (let i = 0; i < 4; i++) expect((await wrong("neha@hirelens.com")).status).toBe(401);
    expect((await postLogin(app, "neha@hirelens.com", DEMO_PASSWORD)).status).toBe(200);
  }, T);

  test("wrong tries older than the 15-minute window don't count", async () => {
    for (let i = 0; i < 4; i++) await wrong("sara@hirelens.com");
    await prisma.rateLimit.update({
      where: { key: "login:email:sara@hirelens.com" },
      data: { windowStart: past(16 * 60_000) },
    });
    expect((await wrong("sara@hirelens.com")).status).toBe(401);
    const row = await prisma.rateLimit.findUniqueOrThrow({ where: { key: "login:email:sara@hirelens.com" } });
    expect(row.count).toBe(1);
    expect(row.lockedUntil).toBeNull();
  }, T);

  test("rotating X-Forwarded-For doesn't reset the count", async () => {
    for (let i = 0; i < 5; i++) await wrong("priya@example.com", { "X-Forwarded-For": `10.0.0.${i}` });
    expect((await wrong("priya@example.com", { "X-Forwarded-For": "10.9.9.9" })).status).toBe(429);
    const ipRows = await prisma.rateLimit.findMany({ where: { key: { startsWith: "login:ip:" } } });
    expect(ipRows.length).toBe(1); // every try was counted against the real address
    expect(ipRows[0]!.key).not.toContain("10.0.0.");
  }, T);

  test("one address spraying many emails is locked after 60 wrong tries", async () => {
    expect((await wrong("spray0@hirelens.com")).status).toBe(401);
    // 58 more, written straight into the counter (60 real tries take a minute).
    await prisma.rateLimit.updateMany({ where: { key: { startsWith: "login:ip:" } }, data: { count: 59 } });
    expect((await wrong("spray59@hirelens.com")).status).toBe(401); // the 60th locks the address
    const next = await postLogin(app, "amit@hirelens.com", DEMO_PASSWORD);
    expect(next.status).toBe(429);
  }, T);

  test("simultaneous wrong tries are all counted (no lost updates)", async () => {
    const results = await Promise.all(Array.from({ length: 4 }, () => wrong("joseph@brewandbloom.in")));
    expect(results.every((r) => r.status === 401)).toBe(true);
    const row = await prisma.rateLimit.findUniqueOrThrow({ where: { key: "login:email:joseph@brewandbloom.in" } });
    expect(row.count).toBe(4);
    expect((await wrong("joseph@brewandbloom.in")).status).toBe(401); // the 5th locks
    expect((await wrong("joseph@brewandbloom.in")).status).toBe(429);
  }, T);
});
