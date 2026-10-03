// An invited recruiter's first login: POST /api/auth/setup and /setup/resend
// (signup-and-approval-flow.md §5 and §7; pulled into B5 by the owner).
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../src/app.js";
import {
  clearRateLimits,
  cookieOf,
  DEMO_PASSWORD,
  expectNoSecrets,
  latestCode,
  mkLoginUser,
  postLogin,
  sessionSetCookie,
  TEST_PASSWORD,
} from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { past } from "./helpers/factory.js";

const app = createApp();
const T = 60_000;
const NEW_PASSWORD = "Mine#2026";

beforeAll(resetAndSeed, DB_TIMEOUT);
beforeEach(clearRateLimits);

const setup = (body: object) => request(app).post("/api/auth/setup").send(body);
const resend = (ticket: unknown) => request(app).post("/api/auth/setup/resend").send({ ticket });

/** An invited recruiter of HireLens Labs whose temporary password is TEST_PASSWORD. */
const invite = () => mkLoginUser({ role: "recruiter", status: "invited", companyId: "co-1", emailVerifiedAt: null, name: "Raj Patel" });

/** Log in with the temporary password → the setup ticket. */
async function ticketFor(email: string, password = TEST_PASSWORD): Promise<string> {
  const res = await postLogin(app, email, password);
  if (res.body.error?.code !== "setup-account") throw new Error(`expected setup-account, got ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.error.data.ticket as string;
}

/** Make the user's active code look as if it was sent `seconds` ago. */
async function ageCode(userId: string, seconds: number) {
  const code = await prisma.verificationCode.findFirstOrThrow({ where: { userId, usedAt: null } });
  await prisma.verificationCode.update({ where: { id: code.id }, data: { sentAt: new Date(code.sentAt.getTime() - seconds * 1000) } });
}

describe("the whole first login", () => {
  test("temporary password → code + own password → active, verified, signed in", async () => {
    const user = await invite();
    const ticket = await ticketFor(user.email);
    const code = await latestCode(user.email);

    const res = await setup({ ticket, code, password: NEW_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: user.id, status: "active", role: "recruiter", companyId: "co-1", company: "HireLens Labs" });
    expect(res.body.user.emailVerifiedAt).toBeTruthy();
    expect(res.body.company.id).toBe("co-1");
    expectNoSecrets(res.body);

    // Signed in: the cookie works at once.
    const me = await request(app).get("/api/auth/me").set("Cookie", cookieOf(res));
    expect(me.status).toBe(200);
    expect(me.body.user.id).toBe(user.id);

    // One transaction: status, verified date, password, tokenVersion, tickets, audit row.
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.status).toBe("active");
    expect(row.emailVerifiedAt).not.toBeNull();
    expect(row.tokenVersion).toBe(user.tokenVersion + 1);
    expect(await bcrypt.compare(NEW_PASSWORD, row.passwordHash!)).toBe(true);
    expect(row.passwordHash).toMatch(/^\$2[aby]\$12\$/); // stored as bcrypt cost 12, never plain
    expect(await prisma.setupTicket.count({ where: { userId: user.id } })).toBe(0);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { targetId: user.id, action: "user.setup-completed" } });
    expect(audit).toMatchObject({ actorId: user.id, actorRole: "recruiter", companyId: "co-1", targetType: "user" });
    expect(audit.summary).toBe(`Raj Patel verified ${user.email} and set their own password.`);

    // The temporary password is dead; their own password logs in.
    expect((await postLogin(app, user.email, TEST_PASSWORD)).status).toBe(401);
    const own = await postLogin(app, user.email, NEW_PASSWORD);
    expect(own.status).toBe(200);
    expect(own.body.user.status).toBe("active");

    // Neither the ticket nor the code can be used a second time.
    const again = await setup({ ticket, code, password: "Another#2026" });
    expect(again.status).toBe(400);
    expect(again.body.error.message).toBe("This setup link has expired.");
  }, T);

  test("the seeded invited recruiter (Rajesh) can finish with the demo password as his temporary one", async () => {
    const ticket = await ticketFor("rajesh@hirelens.com", DEMO_PASSWORD);
    const res = await setup({ ticket, code: await latestCode("rajesh@hirelens.com"), password: NEW_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: "u-rec-3", status: "active" });
    expect((await postLogin(app, "rajesh@hirelens.com", NEW_PASSWORD)).status).toBe(200);
  }, T);

  test("the email and the code are recorded in EmailLog; the code is stored only as a hash", async () => {
    const user = await invite();
    await ticketFor(user.email);
    const code = await latestCode(user.email);
    const mail = await prisma.emailLog.findFirstOrThrow({ where: { to: user.email } });
    expect(mail).toMatchObject({ kind: "account-setup-code", status: "logged", subject: `Finish setting up your HireLens account: ${code}` });
    expect(mail.text).toContain("It expires in 10 minutes.");

    const row = await prisma.verificationCode.findFirstOrThrow({ where: { userId: user.id } });
    expect(row.purpose).toBe("account_setup");
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.codeHash).not.toContain(code);
    expect(Math.round((row.expiresAt.getTime() - row.sentAt.getTime()) / 60_000)).toBe(10);
  }, T);
});

describe("the password", () => {
  test("a weak password is refused and says what is missing — without using up a try", async () => {
    const user = await invite();
    const ticket = await ticketFor(user.email);
    const code = await latestCode(user.email);
    const cases: [string, string][] = [
      ["short1!", "That password is too weak. Use at least 8 characters."],
      ["nonumber!!", "That password is too weak. Add at least one number."],
      ["nosymbol123", "That password is too weak. Add at least one symbol."],
    ];
    for (const [password, message] of cases) {
      const res = await setup({ ticket, code, password });
      expect(res.status).toBe(400);
      expect(res.body.error).toEqual({ message, action: "Choose a stronger password." });
    }
    expect((await prisma.verificationCode.findFirstOrThrow({ where: { userId: user.id } })).attempts).toBe(0);
    expect((await setup({ ticket, code, password: NEW_PASSWORD })).status).toBe(200);
  }, T);

  test("the temporary password can't be kept as the new one", async () => {
    const user = await invite();
    const ticket = await ticketFor(user.email);
    const res = await setup({ ticket, code: await latestCode(user.email), password: TEST_PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ message: "Choose a new password — not the temporary one.", action: "Pick something only you know." });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).status).toBe("invited");
  }, T);
});

describe("the code", () => {
  test("wrong codes count down: 4 tries left … then the code is dead, even for the right digits", async () => {
    const user = await invite();
    const ticket = await ticketFor(user.email);
    const code = await latestCode(user.email);
    const wrong = code === "000000" ? "111111" : "000000";

    for (const left of [4, 3, 2, 1]) {
      const res = await setup({ ticket, code: wrong, password: NEW_PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body.error).toEqual({
        message: "That code isn't right.",
        action: `Check the latest email and try again (${left} ${left === 1 ? "try" : "tries"} left).`,
      });
    }
    const fifth = await setup({ ticket, code: wrong, password: NEW_PASSWORD });
    expect(fifth.body.error).toEqual({ message: "That code isn't right.", action: "Ask for a new code." });

    const right = await setup({ ticket, code, password: NEW_PASSWORD });
    expect(right.status).toBe(429);
    expect(right.body.error).toEqual({ message: "Too many wrong tries for this code.", action: "Ask for a new code." });
    expect(sessionSetCookie(right)).toBeUndefined();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).status).toBe("invited");

    // A new code (after the resend wait) works again.
    await ageCode(user.id, 61);
    expect((await resend(ticket)).status).toBe(200);
    expect((await setup({ ticket, code: await latestCode(user.email), password: NEW_PASSWORD })).status).toBe(200);
  }, T);

  test("an expired code is refused", async () => {
    const user = await invite();
    const ticket = await ticketFor(user.email);
    const code = await latestCode(user.email);
    const row = await prisma.verificationCode.findFirstOrThrow({ where: { userId: user.id } });
    await prisma.verificationCode.update({ where: { id: row.id }, data: { sentAt: past(20 * 60_000), expiresAt: past(10 * 60_000) } });

    const res = await setup({ ticket, code, password: NEW_PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({
      message: "This code has expired.",
      action: "Ask for a new code — each code works for a few minutes.",
    });
  }, T);

  test("a code that isn't 6 digits is refused before anything is checked", async () => {
    const user = await invite();
    const ticket = await ticketFor(user.email);
    for (const code of ["12345", "1234567", "12a456", "", 123456, null, ["123456"]]) {
      const res = await setup({ ticket, code, password: NEW_PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body.error.message).toBe("Enter the 6-digit code.");
    }
    expect((await prisma.verificationCode.findFirstOrThrow({ where: { userId: user.id } })).attempts).toBe(0);
  }, T);

  test("one person's code doesn't work on another person's ticket", async () => {
    const a = await invite();
    const b = await invite();
    const ticketA = await ticketFor(a.email);
    await ticketFor(b.email);
    const codeB = await latestCode(b.email);
    const codeA = await latestCode(a.email);
    if (codeA !== codeB) {
      const res = await setup({ ticket: ticketA, code: codeB, password: NEW_PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body.error.message).toBe("That code isn't right.");
    }
    // An email or user id in the body can't redirect the setup to someone else.
    const res = await setup({ ticket: ticketA, code: codeA, password: NEW_PASSWORD, email: b.email, userId: b.id, role: "admin", status: "active" });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: a.id, role: "recruiter" });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("invited");
  }, T);
});

describe("resend", () => {
  test("refused inside the 60-second wait; afterwards a new code replaces the old one", async () => {
    const user = await invite();
    const ticket = await ticketFor(user.email);
    const first = await latestCode(user.email);

    const tooSoon = await resend(ticket);
    expect(tooSoon.status).toBe(429);
    expect(tooSoon.body.error.message).toMatch(/^A code was just sent\. You can ask for a new one in \d+ seconds?\.$/);
    expect(tooSoon.body.error.action).toBe("Check your inbox (and spam folder) for the last code.");
    expect(await prisma.emailLog.count({ where: { to: user.email } })).toBe(1);

    await ageCode(user.id, 61);
    const ok = await resend(ticket);
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ resendIn: 60 });
    expect(await prisma.emailLog.count({ where: { to: user.email } })).toBe(2);
    // One active code per user and purpose.
    expect(await prisma.verificationCode.count({ where: { userId: user.id, usedAt: null } })).toBe(1);

    const second = await latestCode(user.email);
    if (second !== first) {
      const old = await setup({ ticket, code: first, password: NEW_PASSWORD });
      expect(old.body.error.message).toBe("That code isn't right.");
    }
    expect((await setup({ ticket, code: second, password: NEW_PASSWORD })).status).toBe(200);
  }, T);

  test("logging in again inside the wait gives a new ticket but doesn't send another email", async () => {
    const user = await invite();
    const first = await ticketFor(user.email);
    const second = await ticketFor(user.email);
    expect(second).not.toBe(first);
    expect(await prisma.emailLog.count({ where: { to: user.email } })).toBe(1);
    // Both tickets are good until they expire.
    expect((await setup({ ticket: first, code: await latestCode(user.email), password: NEW_PASSWORD })).status).toBe(200);
  }, T);

  test("two resends at the same moment send one code", async () => {
    const user = await invite();
    const ticket = await ticketFor(user.email);
    await ageCode(user.id, 61);
    const results = await Promise.all([resend(ticket), resend(ticket), resend(ticket)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 429, 429]);
    expect(await prisma.verificationCode.count({ where: { userId: user.id, usedAt: null } })).toBe(1);
  }, T);
});

describe("the ticket", () => {
  const EXPIRED = {
    error: { message: "This setup link has expired.", action: "Log in again with your temporary password to get a new code." },
  };

  test("an unknown, malformed or missing ticket is refused the same way", async () => {
    for (const ticket of ["f".repeat(64), "not-a-ticket", "../../etc/passwd", "' OR '1'='1"]) {
      expect((await setup({ ticket, code: "123456", password: NEW_PASSWORD })).body).toEqual(EXPIRED);
      expect((await resend(ticket)).body).toEqual(EXPIRED);
    }
    for (const ticket of [undefined, null, 12345, ["x"], "", "x".repeat(500)]) {
      const res = await resend(ticket);
      expect(res.status).toBe(400);
      expect(res.body.error.message).toBe("This setup link has expired.");
    }
  }, T);

  test("a ticket older than 30 minutes is refused", async () => {
    const user = await invite();
    const ticket = await ticketFor(user.email);
    await prisma.setupTicket.updateMany({ where: { userId: user.id }, data: { createdAt: past(31 * 60_000), expiresAt: past(60_000) } });
    const res = await setup({ ticket, code: await latestCode(user.email), password: NEW_PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body).toEqual(EXPIRED);
    expect((await resend(ticket)).body).toEqual(EXPIRED);
  }, T);

  test("a ticket stops working when the account is no longer invited: disabled, deleted", async () => {
    for (const change of [{ status: "disabled" as const }, { deletedAt: new Date() }]) {
      const user = await invite();
      const ticket = await ticketFor(user.email);
      const code = await latestCode(user.email);
      await prisma.user.update({ where: { id: user.id }, data: change });
      const res = await setup({ ticket, code, password: NEW_PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body).toEqual(EXPIRED);
      expect(sessionSetCookie(res)).toBeUndefined();
    }
  }, T);

  test("two finishes at the same moment: exactly one succeeds, and the account is set up once", async () => {
    const user = await invite();
    const ticket = await ticketFor(user.email);
    const code = await latestCode(user.email);
    const results = await Promise.all([
      setup({ ticket, code, password: NEW_PASSWORD }),
      setup({ ticket, code, password: "Other#2026" }),
      setup({ ticket, code, password: "Third#2026" }),
    ]);
    expect(results.filter((r) => r.status === 200).length).toBe(1);
    expect(results.filter((r) => r.status === 400).length).toBe(2);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.status).toBe("active");
    expect(row.tokenVersion).toBe(user.tokenVersion + 1);
    expect(await prisma.auditLog.count({ where: { targetId: user.id, action: "user.setup-completed" } })).toBe(1);
  }, T);

  test("an active account never gets a ticket: only an invited login does", async () => {
    const res = await postLogin(app, "amit@hirelens.com", DEMO_PASSWORD);
    expect(res.status).toBe(200);
    expect(await prisma.setupTicket.count({ where: { userId: "u-rec-1" } })).toBe(0);
  }, T);
});
