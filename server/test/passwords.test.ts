// A person's own password (phases.md B17): POST /api/auth/forgot-password,
// POST /api/auth/reset-password and POST /api/me/password.
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../src/app.js";
import { getSettings } from "../src/lib/settings.js";
import { setHumanChecker } from "../src/lib/turnstile.js";
import {
  clearRateLimits,
  cookieOf,
  expectNoSecrets,
  latestCode,
  loginAs,
  mkLoginUser,
  postLogin,
  sessionCookieOf,
  TEST_PASSWORD,
} from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";

const app = createApp();
const T = 60_000;
const NEW_PASSWORD = "Fresh#2026";

beforeAll(resetAndSeed, DB_TIMEOUT);
beforeEach(clearRateLimits);
afterEach(() => setHumanChecker(undefined));

const forgot = (email: unknown) => request(app).post("/api/auth/forgot-password").send({ email });
const reset = (body: object) => request(app).post("/api/auth/reset-password").send(body);
const change = (cookie: string, body: object) => request(app).post("/api/me/password").set("Cookie", cookie).send(body);

const mailsTo = (to: string) => prisma.emailLog.count({ where: { to, kind: "password-reset-code" } });
const row = (id: string) => prisma.user.findUniqueOrThrow({ where: { id } });

/** Make the user's active reset code look older, so a new one may be sent or it has expired. */
async function ageCode(userId: string, ms: number) {
  const code = await prisma.verificationCode.findFirstOrThrow({ where: { userId, purpose: "password_reset", usedAt: null } });
  await prisma.verificationCode.update({
    where: { id: code.id },
    data: { sentAt: new Date(code.sentAt.getTime() - ms), expiresAt: new Date(code.expiresAt.getTime() - ms) },
  });
}

describe("forgot password → code → new password", () => {
  test(
    "the whole way: the new password works, the old one and the old session don't",
    async () => {
      const user = await mkLoginUser();

      const asked = await forgot(user.email);
      expect(asked.status).toBe(200);
      expect(asked.body).toEqual({ resendIn: 60 });
      const code = await latestCode(user.email);

      const done = await reset({ email: user.email, code, password: NEW_PASSWORD });
      expect(done.status).toBe(200);
      expect(done.body).toEqual({ reset: true });
      // Nobody is signed in by a reset.
      expect(done.headers["set-cookie"]).toBeUndefined();

      const after = await row(user.id);
      expect(await bcrypt.compare(NEW_PASSWORD, after.passwordHash!)).toBe(true);
      expect(after.tokenVersion).toBe(user.tokenVersion + 1);
      // The stored email never keeps the code once emails are really sent; here it is the log's subject only.
      expect(await mailsTo(user.email)).toBe(1);
    },
    T
  );

  test(
    "old sessions are logged out, the old password is refused, the new one logs in",
    async () => {
      const user = await mkLoginUser();
      const oldSession = await loginAs(app, user.email, TEST_PASSWORD);
      await forgot(user.email);
      await reset({ email: user.email, code: await latestCode(user.email), password: NEW_PASSWORD });

      expect((await request(app).get("/api/auth/me").set("Cookie", oldSession)).status).toBe(401);
      expect((await postLogin(app, user.email, TEST_PASSWORD)).status).toBe(401);
      const fresh = await postLogin(app, user.email, NEW_PASSWORD);
      expect(fresh.status).toBe(200);
      expectNoSecrets(fresh.body);
    },
    T
  );

  test(
    "a code works once",
    async () => {
      const user = await mkLoginUser();
      await forgot(user.email);
      const code = await latestCode(user.email);
      expect((await reset({ email: user.email, code, password: NEW_PASSWORD })).status).toBe(200);
      const again = await reset({ email: user.email, code, password: "Other#2026" });
      expect(again.status).toBe(400);
      expect(again.body.error.message).toBe("That code isn't right, or it has expired.");
      expect((await postLogin(app, user.email, NEW_PASSWORD)).status).toBe(200);
    },
    T
  );

  test(
    "an expired code is refused with the same answer as a wrong one",
    async () => {
      const user = await mkLoginUser();
      await forgot(user.email);
      const code = await latestCode(user.email);
      await ageCode(user.id, 11 * 60_000);
      const res = await reset({ email: user.email, code, password: NEW_PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body.error.message).toBe("That code isn't right, or it has expired.");
      expect((await postLogin(app, user.email, TEST_PASSWORD)).status).toBe(200);
    },
    T
  );

  test(
    "a weak password and the current password are refused; the code is still good afterwards",
    async () => {
      const user = await mkLoginUser();
      await forgot(user.email);
      const code = await latestCode(user.email);
      const weak = await reset({ email: user.email, code, password: "short" });
      expect(weak.status).toBe(400);
      expect(weak.body.error.message).toContain("too weak");
      const same = await reset({ email: user.email, code, password: TEST_PASSWORD });
      expect(same.status).toBe(400);
      expect(same.body.error.message).toBe("That is your current password.");
      expect((await reset({ email: user.email, code, password: NEW_PASSWORD })).status).toBe(200);
    },
    T
  );

  test(
    "a reset lifts the login lock the forgotten password caused",
    async () => {
      const user = await mkLoginUser();
      for (let i = 0; i < 5; i++) await postLogin(app, user.email, "Wrong#111");
      expect((await postLogin(app, user.email, TEST_PASSWORD)).status).toBe(429);
      await forgot(user.email);
      await reset({ email: user.email, code: await latestCode(user.email), password: NEW_PASSWORD });
      // The address's own counter is another key; only the email's lock is lifted.
      await prisma.rateLimit.deleteMany({ where: { key: { startsWith: "login:ip:" } } });
      expect((await postLogin(app, user.email, NEW_PASSWORD)).status).toBe(200);
    },
    T
  );

  test(
    "a recruiter's reset leaves an audit row; a candidate's leaves none",
    async () => {
      const recruiter = await mkLoginUser({ role: "recruiter", companyId: "co-1", name: "Reset Recruiter" });
      await forgot(recruiter.email);
      await reset({ email: recruiter.email, code: await latestCode(recruiter.email), password: NEW_PASSWORD });
      const rows = await prisma.auditLog.findMany({ where: { targetId: recruiter.id, action: "user.password-reset" } });
      expect(rows).toHaveLength(1);
      expect(rows[0]!.companyId).toBe("co-1");
      expect(JSON.stringify(rows)).not.toContain(NEW_PASSWORD);

      const candidate = await mkLoginUser();
      await forgot(candidate.email);
      await reset({ email: candidate.email, code: await latestCode(candidate.email), password: NEW_PASSWORD });
      expect(await prisma.auditLog.count({ where: { targetId: candidate.id } })).toBe(0);
    },
    T
  );
});

describe("nothing tells an account from thin air", () => {
  test(
    "an unknown email gets the same answer and no email",
    async () => {
      const res = await forgot("nobody-here@test.example");
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ resendIn: 60 });
      expect(await mailsTo("nobody-here@test.example")).toBe(0);
      // A malformed address too.
      expect((await forgot("not-an-email")).body).toEqual({ resendIn: 60 });
    },
    T
  );

  test(
    "accounts that can't log in get the same answer and no email",
    async () => {
      const cases = [
        await mkLoginUser({ status: "disabled" }),
        await mkLoginUser({ role: "recruiter", companyId: "co-1", status: "pending" }),
        await mkLoginUser({ role: "recruiter", companyId: "co-1", status: "invited" }),
        await mkLoginUser({ role: "recruiter", companyId: "co-1", status: "rejected" }),
        await mkLoginUser({ emailVerifiedAt: null }),
      ];
      for (const user of cases) {
        const res = await forgot(user.email);
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ resendIn: 60 });
        expect(await mailsTo(user.email)).toBe(0);
      }
      // The super-admin has no password at all.
      const rhea = await row("u-super-1");
      expect((await forgot(rhea.email)).body).toEqual({ resendIn: 60 });
      expect(await mailsTo(rhea.email)).toBe(0);
    },
    T
  );

  test(
    "a second request inside the resend wait answers the same and sends nothing new",
    async () => {
      const user = await mkLoginUser();
      await forgot(user.email);
      const again = await forgot(user.email);
      expect(again.status).toBe(200);
      expect(await mailsTo(user.email)).toBe(1);
    },
    T
  );

  test(
    "wrong codes: one answer for a real and an unknown email, however many — never a lock keyed to the email",
    async () => {
      const user = await mkLoginUser();
      await forgot(user.email);
      const real = await latestCode(user.email);
      const wrong = real === "000000" ? "000001" : "000000";

      for (const email of [user.email, "ghost@test.example"]) {
        for (let i = 0; i < 8; i++) {
          const res = await reset({ email, code: wrong, password: NEW_PASSWORD });
          // Same status and words for a real account (code spent after 5) and an invented one.
          expect(res.status).toBe(400);
          expect(res.body.error.message).toBe("That code isn't right, or it has expired.");
        }
      }
      // Audit GE-002: nothing was written under the typed email, so a stranger can't lock it.
      expect(await prisma.rateLimit.count({ where: { key: { startsWith: "reset:try:" } } })).toBe(0);
      // The wrong guesses spent THIS code, so the owner asks for a new one (after the resend wait) and it works.
      expect((await reset({ email: user.email, code: real, password: NEW_PASSWORD })).status).toBe(400);
      await ageCode(user.id, 120_000);
      await forgot(user.email);
      const fresh = await latestCode(user.email);
      expect((await reset({ email: user.email, code: fresh, password: NEW_PASSWORD })).status).toBe(200);
      expect((await postLogin(app, user.email, NEW_PASSWORD)).status).toBe(200);
    },
    T
  );

  test(
    "guesses sent at the same instant: only the code's own tries are ever compared (audit GE-003 c)",
    async () => {
      const user = await mkLoginUser();
      await forgot(user.email);
      const real = await latestCode(user.email);
      const wrong = real === "000000" ? "000001" : "000000";
      const results = await Promise.all(Array.from({ length: 12 }, () => reset({ email: user.email, code: wrong, password: NEW_PASSWORD })));
      expect(results.every((r) => r.status === 400)).toBe(true);
      const code = await prisma.verificationCode.findFirstOrThrow({ where: { userId: user.id, purpose: "password_reset", usedAt: null } });
      // Exactly the code's own allowance was compared — 12 simultaneous guesses did not get 12 looks.
      expect(code.attempts).toBe((await getSettings()).otpMaxAttempts);
    },
    T
  );

  test(
    "the code step needs the robot check: a refused token changes nothing and spends no try",
    async () => {
      const user = await mkLoginUser();
      await forgot(user.email);
      const real = await latestCode(user.email);
      setHumanChecker(async (token) => token === "good");

      const refused = await reset({ email: user.email, code: real, password: NEW_PASSWORD });
      expect(refused.status).toBe(400);
      expect(refused.body.error.message).toBe("We couldn't confirm you're not a robot.");
      const stillThere = await prisma.verificationCode.findFirstOrThrow({ where: { userId: user.id, purpose: "password_reset", usedAt: null } });
      expect(stillThere.attempts).toBe(0);

      const done = await reset({ email: user.email, code: real, password: NEW_PASSWORD, turnstileToken: "good" });
      expect(done.status).toBe(200);
    },
    T
  );

  test(
    "asking again and again: after 5 asks every email — real or invented — is told the same, with Retry-After",
    async () => {
      const user = await mkLoginUser();
      for (const email of [user.email, "ghost2@test.example"]) {
        await clearRateLimits(); // the address's own 10 an hour is another rule
        for (let i = 0; i < 5; i++) expect((await forgot(email)).status).toBe(200);
        const sixth = await forgot(email);
        expect(sixth.status).toBe(429);
        expect(sixth.body.error.message).toBe("Too many codes were asked for this email address.");
        expect(Number(sixth.headers["retry-after"])).toBeGreaterThan(0);
      }
      // Someone else's inbox is not touched by it.
      expect((await forgot("another@test.example")).status).toBe(200);
    },
    T
  );

  test(
    "one address can ask 10 times an hour",
    async () => {
      for (let i = 0; i < 10; i++) expect((await forgot(`flood-${i}@test.example`)).status).toBe(200);
      const res = await forgot("flood-10@test.example");
      expect(res.status).toBe(429);
      expect(res.headers["retry-after"]).toBeDefined();
    },
    T
  );

  test("a malformed body is a 400", async () => {
    expect((await forgot(undefined)).status).toBe(400);
    expect((await reset({ email: "a@b.co", code: "12345", password: NEW_PASSWORD })).status).toBe(400);
    expect((await reset({ email: "a@b.co", code: "123456" })).status).toBe(400);
  });
});

describe("change password", () => {
  test(
    "the current password and a new one: this session stays, the others end",
    async () => {
      const user = await mkLoginUser();
      const here = await loginAs(app, user.email, TEST_PASSWORD);
      const elsewhere = await sessionCookieOf(user.id);

      const res = await change(here, { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });
      expect(res.status).toBe(200);
      expect(res.body.user.id).toBe(user.id);
      expectNoSecrets(res.body);

      const fresh = cookieOf(res);
      expect((await request(app).get("/api/auth/me").set("Cookie", fresh)).status).toBe(200);
      expect((await request(app).get("/api/auth/me").set("Cookie", here)).status).toBe(401);
      expect((await request(app).get("/api/auth/me").set("Cookie", elsewhere)).status).toBe(401);
      expect((await postLogin(app, user.email, TEST_PASSWORD)).status).toBe(401);
      expect((await postLogin(app, user.email, NEW_PASSWORD)).status).toBe(200);
    },
    T
  );

  test(
    "a wrong current password changes nothing; five of them lock the form",
    async () => {
      const user = await mkLoginUser();
      const cookie = await sessionCookieOf(user.id);
      for (let i = 0; i < 5; i++) {
        const res = await change(cookie, { currentPassword: "Wrong#111", newPassword: NEW_PASSWORD });
        expect(res.status).toBe(400);
        expect(res.body.error.message).toBe("Your current password isn't right.");
      }
      expect((await change(cookie, { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD })).status).toBe(429);
      expect((await row(user.id)).tokenVersion).toBe(user.tokenVersion);
      // Still signed in: a wrong guess never ends the session.
      expect((await request(app).get("/api/auth/me").set("Cookie", cookie)).status).toBe(200);
    },
    T
  );

  test(
    "a weak password and the same password are refused",
    async () => {
      const user = await mkLoginUser();
      const cookie = await sessionCookieOf(user.id);
      const weak = await change(cookie, { currentPassword: TEST_PASSWORD, newPassword: "abcdefgh" });
      expect(weak.status).toBe(400);
      expect(weak.body.error.message).toContain("too weak");
      const same = await change(cookie, { currentPassword: TEST_PASSWORD, newPassword: TEST_PASSWORD });
      expect(same.status).toBe(400);
      expect(same.body.error.message).toBe("That is your current password.");
    },
    T
  );

  test(
    "a reset code asked for earlier stops working once the password was changed",
    async () => {
      const user = await mkLoginUser();
      await forgot(user.email);
      const code = await latestCode(user.email);
      const cookie = await sessionCookieOf(user.id);
      expect((await change(cookie, { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD })).status).toBe(200);
      expect((await reset({ email: user.email, code, password: "Third#2026" })).status).toBe(400);
    },
    T
  );

  test(
    "who may call it: no session 401, the super-admin 403",
    async () => {
      const body = { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD };
      expect((await request(app).post("/api/me/password").send(body)).status).toBe(401);
      expect((await change(await sessionCookieOf("u-super-1"), body)).status).toBe(403);
    },
    T
  );

  test(
    "an admin's change leaves an audit row in their company; a candidate's leaves none",
    async () => {
      const recruiter = await mkLoginUser({ role: "recruiter", companyId: "co-1", name: "Change Recruiter" });
      await change(await sessionCookieOf(recruiter.id), { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });
      const rows = await prisma.auditLog.findMany({ where: { targetId: recruiter.id, action: "user.password-changed" } });
      expect(rows).toHaveLength(1);
      expect(rows[0]!.companyId).toBe("co-1");

      const candidate = await mkLoginUser();
      await change(await sessionCookieOf(candidate.id), { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });
      expect(await prisma.auditLog.count({ where: { targetId: candidate.id } })).toBe(0);
    },
    T
  );
});
