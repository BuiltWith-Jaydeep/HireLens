// B15b — sending accounts that take turns, emails that are tried again, the
// super-admin's email screen, the health check and the AI keys added from the app.
//
// What must never go wrong here: an email sent twice, a code sent late, a
// recipient or a key shown to the super-admin, a report email nobody needs.
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import type { AiUsage, EmailUsage, HealthStatus } from "@shared/types/index.js";
import { createApp } from "../src/app.js";
import { askAi, setAiTransport } from "../src/lib/ai.js";
import { fingerprint, forgetAiPool } from "../src/lib/aiKeys.js";
import { uniqueSenders } from "../src/config.js";
import {
  assertCodeBudget,
  DAILY_CODE_BUDGET,
  DAILY_EVENT_BUDGET,
  EMAIL_MAX_TRIES,
  emailsSettled,
  NO_LONGER_WANTED,
  retryEmails,
  sendEmail,
  setEmailTransport,
  withEmailOutbox,
  type OutgoingEmail,
} from "../src/lib/email.js";
import { newId } from "../src/lib/ids.js";
import { mkLoginUser } from "./helpers/auth.js";
import { seal } from "../src/lib/secretBox.js";
import { runHealthCheck, setHealthProbes, sweepHealth, type Probe } from "../src/services/health.js";
import { answer, useFakeAi } from "./helpers/ai.js";
import { clearRateLimits, loginAs, sessionCookieOf } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";

const app = createApp();
const T = DB_TIMEOUT;
const SUPER = "u-super-1";
let rhea: string;
let neha: string; // a company admin: never allowed in here

beforeAll(async () => {
  await resetAndSeed();
  rhea = await sessionCookieOf(SUPER);
  neha = await loginAs(app, "neha@hirelens.com");
}, T);

beforeEach(async () => {
  await clearRateLimits();
  await prisma.emailLog.deleteMany({});
  await prisma.notification.deleteMany({ where: { userId: SUPER } });
  await prisma.aiKey.deleteMany({});
  await prisma.platformSetting.deleteMany({ where: { key: { in: ["mailPaused", "mailUpdatesOff", "healthReport", "healthAutoAt"] } } });
  forgetAiPool();
});
afterEach(() => {
  setEmailTransport(null);
  setHealthProbes(null);
  useFakeAi();
});

const READER = "priya.reader@example.com";
const notice = (over: Partial<OutgoingEmail> = {}): OutgoingEmail => ({
  to: READER,
  kind: "request-received",
  audience: "admin",
  subject: "We received your request",
  text: "Thank you. We will review it soon.",
  ...over,
});
const send = async (mail: OutgoingEmail) => {
  await withEmailOutbox(() => sendEmail(prisma, mail));
  await emailsSettled();
};
const rows = () => prisma.emailLog.findMany({ where: { to: READER }, orderBy: { createdAt: "asc" } });
const notices = () => prisma.notification.findMany({ where: { userId: SUPER }, orderBy: { createdAt: "asc" } });
const as = (cookie: string) => ({
  get: (url: string) => request(app).get(url).set("Cookie", cookie),
  post: (url: string, body: object = {}) => request(app).post(url).set("Cookie", cookie).send(body),
  patch: (url: string, body: object) => request(app).patch(url).set("Cookie", cookie).send(body),
  delete: (url: string) => request(app).delete(url).set("Cookie", cookie),
});

describe("the sending accounts take turns", () => {
  test("the least-used account goes next; a paused one sends nothing", async () => {
    const used: number[] = [];
    setEmailTransport(async (_mail, _html, sender) => void used.push(sender), 3);
    for (let i = 0; i < 4; i++) await send(notice());
    expect(used).toEqual([0, 1, 2, 0]);
    expect((await rows()).map((r) => r.sender)).toEqual(["sender-1@test.example", "sender-2@test.example", "sender-3@test.example", "sender-1@test.example"]);

    const paused = await as(rhea).patch("/api/super/email/accounts", { address: "sender-2@test.example", paused: true });
    expect(paused.status).toBe(200);
    used.length = 0;
    for (let i = 0; i < 3; i++) await send(notice());
    expect(used).toEqual([2, 0, 2]);
    expect((await as(rhea).patch("/api/super/email/accounts", { address: "nobody@test.example", paused: true })).status).toBe(404);
  }, T);
});

describe("a failed email is tried again", () => {
  test("it is sent once by a later try, and the super-admin's notice never names the reader", async () => {
    let up = false;
    const delivered: string[] = [];
    setEmailTransport(async (mail) => {
      if (!up) throw new Error(`550 mailbox <${mail.to}> unavailable`);
      delivered.push(mail.to);
    });
    await send(notice());
    const [failed] = await rows();
    expect(failed).toMatchObject({ status: "failed", tries: 1, sentAt: null });
    expect(failed!.error).toBe("550 mailbox <address> unavailable");
    expect(failed!.payload).not.toBeNull();
    const [told] = await notices();
    expect(told).toMatchObject({ kind: "platform", href: "/super/email" });
    expect(told!.message).toContain("It will be tried again");
    expect(told!.message).not.toContain(READER);

    // Too soon for the automatic retry; the button (force) tries at once.
    expect(await retryEmails(10)).toEqual({ tried: 0, sent: 0 });
    up = true;
    expect(await retryEmails(10, true)).toEqual({ tried: 1, sent: 1 });
    expect(await retryEmails(10, true)).toEqual({ tried: 0, sent: 0 });
    expect(delivered).toEqual([READER]);
    const [sent] = await rows();
    expect(sent).toMatchObject({ status: "sent", tries: 2, error: null, payload: null });
    expect(await notices()).toHaveLength(1);
  }, T);

  test("it is given up after the last try; a code and an old email are never sent again", async () => {
    setEmailTransport(async () => {
      throw new Error("SMTP is down");
    });
    await send(notice());
    for (let i = 1; i < EMAIL_MAX_TRIES; i++) expect((await retryEmails(10, true)).tried).toBe(1);
    expect(await retryEmails(10, true)).toEqual({ tried: 0, sent: 0 });
    expect((await rows())[0]).toMatchObject({ status: "failed", tries: EMAIL_MAX_TRIES });
    const told = await notices();
    expect(told).toHaveLength(2);
    expect(told[1]!.message).toContain(`given up after ${EMAIL_MAX_TRIES} tries`);

    await prisma.emailLog.deleteMany({});
    await send(notice({ kind: "verification-code", subject: "Your HireLens code: 123456", text: "Your code is 123456.", code: "123456" }));
    await send(notice());
    const [code, old] = await rows();
    expect(code).toMatchObject({ status: "failed", payload: null });
    await prisma.emailLog.update({ where: { id: old!.id }, data: { createdAt: new Date(Date.now() - 25 * 3_600_000) } });
    expect(await retryEmails(10, true)).toEqual({ tried: 0, sent: 0 });
  }, T);
});

describe("the day's budget (audit GD-001..GD-004, GD-012)", () => {
  const A = "sender-1@test.example";
  const B = "sender-2@test.example";
  const fill = (sender: string, count: number) =>
    prisma.emailLog.createMany({
      data: Array.from({ length: count }, () => ({
        id: newId("emailLog"),
        to: "filler@example.com",
        kind: "request-received",
        subject: "x",
        text: "x",
        status: "sent" as const,
        sentAt: new Date(),
        sender,
      })),
    });
  const pause = async (...addresses: string[]) => {
    await prisma.platformSetting.upsert({
      where: { key: "mailPaused" },
      create: { key: "mailPaused", value: addresses },
      update: { value: addresses },
    });
  };
  /** The error a promise ends with, or null (bun's `.rejects` stalls on a database promise here). */
  const refusal = (work: Promise<unknown>) => work.then(() => null, (err: unknown) => err);
  const eventMail = (to: string): OutgoingEmail => notice({ to, kind: "application-received", audience: "candidate", subject: "We received your application" });

  test("a paused account's old sends don't use up the open ones' day (GD-001)", async () => {
    const used: number[] = [];
    setEmailTransport(async (_m, _h, sender) => void used.push(sender), 2);
    await fill(B, DAILY_EVENT_BUDGET);
    await pause(B);
    const user = await mkLoginUser();
    await send(eventMail(user.email));
    expect(used).toEqual([0]);
    expect((await prisma.emailLog.findFirstOrThrow({ where: { to: user.email } })).status).toBe("sent");
  }, T);

  test("the code guard counts only open accounts (GD-002)", async () => {
    setEmailTransport(async () => undefined, 2);
    await fill(A, DAILY_CODE_BUDGET);
    // B is paused: the day's room is ONE account's 480, and A has used it. (Old: 480 < 480 x 2 let a code be issued.)
    await pause(B);
    expect(await refusal(assertCodeBudget())).toMatchObject({ status: 503 });
    // B open and unused: there is room for codes.
    await pause();
    await assertCodeBudget();
  }, T);

  test("the code guard refuses when every account is paused (GD-002)", async () => {
    setEmailTransport(async () => undefined, 2);
    await assertCodeBudget();
    await pause(A, B);
    expect(await refusal(assertCodeBudget())).toMatchObject({ status: 503 });
  }, T);

  test("a budget skip waits: no try is spent, one notice per 20 emails, and it goes out when room is back (GD-003)", async () => {
    const delivered: string[] = [];
    setEmailTransport(async (mail) => void delivered.push(mail.to));
    await fill(A, DAILY_EVENT_BUDGET);
    const user = await mkLoginUser();
    for (let i = 0; i < 19; i++) await send(eventMail(user.email));
    expect(await notices()).toHaveLength(0);
    const waiting = await prisma.emailLog.findMany({ where: { to: user.email } });
    expect(waiting).toHaveLength(19);
    expect(waiting.every((r) => r.status === "failed" && r.tries === 0 && r.payload !== null)).toBe(true);

    await send(eventMail(user.email));
    const told = await notices();
    expect(told).toHaveLength(1);
    expect(told[0]!.message).toContain("20 emails are waiting");

    // Retried while the budget is still used up: still waiting, still no try spent, no second notice.
    await retryEmails(30, true);
    expect((await prisma.emailLog.findMany({ where: { to: user.email, tries: { gt: 0 } } })).length).toBe(0);
    expect(await notices()).toHaveLength(1);

    await prisma.emailLog.deleteMany({ where: { to: "filler@example.com" } });
    expect((await retryEmails(30, true)).sent).toBe(20);
    expect(delivered).toHaveLength(20);
  }, T);

  test("an update email waiting for a retry is dropped if the reader switched updates off or was disabled (GD-004)", async () => {
    let up = false;
    const delivered: string[] = [];
    setEmailTransport(async (mail) => {
      if (!up) throw new Error("SMTP is down");
      delivered.push(mail.to);
    });
    const off = await mkLoginUser();
    const disabled = await mkLoginUser();
    const kept = await mkLoginUser();
    for (const u of [off, disabled, kept]) await send(eventMail(u.email));
    await prisma.user.update({ where: { id: off.id }, data: { eventEmails: false } });
    await prisma.user.update({ where: { id: disabled.id }, data: { status: "disabled" } });

    up = true;
    expect((await retryEmails(10, true)).sent).toBe(1);
    expect(delivered).toEqual([kept.email]);
    for (const u of [off, disabled]) {
      expect(await prisma.emailLog.findFirstOrThrow({ where: { to: u.email } })).toMatchObject({ status: "logged", error: NO_LONGER_WANTED, payload: null });
    }
  }, T);

  test("one sending account per address: a repeated one is not a second account (GD-012)", () => {
    const list = [
      { user: "a@gmail.com", pass: "1" },
      { user: "B@gmail.com", pass: "2" },
      { user: "A@Gmail.com ", pass: "3" },
      { user: "b@gmail.com", pass: "4" },
      { user: "", pass: "5" },
    ];
    expect(uniqueSenders(list).map((s) => s.pass)).toEqual(["1", "2"]);
  });
});

describe("update emails switched off for everyone", () => {
  const candidateMail = (over: Partial<OutgoingEmail> = {}) => notice({ kind: "application-received", audience: "candidate", subject: "We received your application", ...over });
  const companyMail = () => notice({ kind: "job-closed", audience: "admin", subject: "Closing report" });
  const flip = (group: string, on: boolean) => as(rhea).patch("/api/super/email/updates", { group, on });

  test("only that group stops: codes, account emails and the other group still go; nothing is sent later", async () => {
    const delivered: string[] = [];
    setEmailTransport(async (mail) => void delivered.push(mail.kind));

    expect((await as(neha).patch("/api/super/email/updates", { group: "candidate", on: false })).status).toBe(403);
    expect((await flip("everything", false)).status).toBe(400);
    const off = await flip("candidate", false);
    expect(off.status).toBe(200);
    expect((off.body as EmailUsage).updates).toEqual({ candidate: false, company: true });

    await send(candidateMail());
    await send(candidateMail({ kind: "application-selected" }));
    await send(companyMail());
    await send(notice());
    await send(notice({ kind: "welcome", audience: "candidate" }));
    await send(notice({ kind: "verification-code", subject: "Your HireLens code: 123456", text: "Your code is 123456.", code: "123456" }));
    expect(delivered).toEqual(["job-closed", "request-received", "welcome", "verification-code"]);
    const dropped = (await rows()).filter((r) => r.status === "logged");
    expect(dropped.map((r) => r.kind)).toEqual(["application-received", "application-selected"]);
    for (const row of dropped) expect(row).toMatchObject({ payload: null, tries: 0, sentAt: null, error: expect.stringContaining("switched off") });
    expect(await notices()).toHaveLength(0);

    const usage = (await as(rhea).get("/api/super/email")).body as EmailUsage;
    expect(usage.day).toMatchObject({ switchedOff: 2, sent: 4, failed: 0, waiting: 0 });
    expect(((await as(rhea).get("/api/super/overview")).body as { emailUpdatesOff: string[] }).emailUpdatesOff).toEqual(["candidate"]);

    // The same click twice changes and logs nothing.
    await flip("candidate", false);
    expect(await prisma.auditLog.count({ where: { action: "email.updates-switched" } })).toBe(1);

    // On again: new emails go; what was dropped stays dropped.
    expect(((await flip("candidate", true)).body as EmailUsage).updates).toEqual({ candidate: true, company: true });
    expect(await retryEmails(50, true)).toEqual({ tried: 0, sent: 0 });
    await send(candidateMail());
    expect(delivered).toHaveLength(5);
    expect(delivered[4]).toBe("application-received");
    expect(await prisma.platformSetting.findUnique({ where: { key: "mailUpdatesOff" } })).toMatchObject({ value: [] });
  }, T);

  test("race (audit GD-015): both switches flipped at the same moment — both changes are kept", async () => {
    const logged = () => prisma.auditLog.count({ where: { action: "email.updates-switched" } });
    const before = await logged();
    await Promise.all([flip("candidate", false), flip("company", false)]);
    const row = await prisma.platformSetting.findUniqueOrThrow({ where: { key: "mailUpdatesOff" } });
    expect([...(row.value as string[])].sort()).toEqual(["candidate", "company"]);
    expect((await logged()) - before).toBe(2);
    await Promise.all([flip("candidate", true), flip("company", true)]);
    expect((await prisma.platformSetting.findUniqueOrThrow({ where: { key: "mailUpdatesOff" } })).value).toEqual([]);
  }, T);

  test("an email already waiting for another try is dropped with the switch; the other group's keeps waiting", async () => {
    let up = false;
    const delivered: string[] = [];
    setEmailTransport(async (mail) => {
      if (!up) throw new Error("SMTP is down");
      delivered.push(mail.kind);
    });
    // A retried update email goes only to a real, active reader (audit GD-004).
    await mkLoginUser({ email: READER });
    await send(candidateMail());
    await send(companyMail());
    expect((await rows()).map((r) => r.status)).toEqual(["failed", "failed"]);

    await flip("candidate", false);
    up = true;
    expect(await retryEmails(50, true)).toEqual({ tried: 1, sent: 1 });
    expect(delivered).toEqual(["job-closed"]);
    const [candidate] = await rows();
    expect(candidate).toMatchObject({ status: "logged", payload: null });
    expect(candidate!.error).toContain("switched off");
  }, T);

  test("a person's own switch says it is paused — for their group only — and keeps their choice", async () => {
    const someone = await prisma.user.findFirstOrThrow({ where: { role: "candidate", status: "active", deletedAt: null } });
    const priya = await sessionCookieOf(someone.id);
    expect((await as(priya).get("/api/me/email-updates")).body).toEqual({ enabled: true, paused: false });
    await flip("candidate", false);
    expect((await as(priya).get("/api/me/email-updates")).body).toEqual({ enabled: true, paused: true });
    expect((await as(neha).get("/api/me/email-updates")).body).toEqual({ enabled: true, paused: false });
    expect((await as(priya).patch("/api/me/email-updates", { enabled: false })).body).toEqual({ enabled: false, paused: true });
    await as(priya).patch("/api/me/email-updates", { enabled: true });

    await flip("company", false);
    expect((await as(neha).get("/api/me/email-updates")).body).toEqual({ enabled: true, paused: true });
    await flip("candidate", true);
    expect((await as(priya).get("/api/me/email-updates")).body).toEqual({ enabled: true, paused: false });
  }, T);
});

describe("GET /api/super/email", () => {
  test("accounts, counts and reasons — never a recipient, a subject or a text; super-admin only", async () => {
    setEmailTransport(async (_mail, _html, sender) => {
      if (sender === 0) throw new Error("first account refused");
    }, 2);
    await send(notice());
    setEmailTransport(async () => {
      throw new Error("SMTP is down");
    }, 2);
    await send(notice({ kind: "welcome", audience: "candidate" }));

    const res = await as(rhea).get("/api/super/email");
    expect(res.status).toBe(200);
    const body = res.body as EmailUsage;
    expect(body.day).toMatchObject({ sent: 1, failed: 1, waiting: 1, lost: 0 });
    expect(body.accounts.map((a) => [a.address, a.sent, a.failed])).toEqual([["sender-1@test.example", 0, 0], ["sender-2@test.example", 1, 1]]);
    expect(body.failures).toHaveLength(1);
    expect(body.failures[0]).toMatchObject({ kind: "welcome", tries: 1, error: "SMTP is down", state: "waiting" });
    const text = JSON.stringify(body);
    for (const word of [READER, "priya", "We received your request", "Thank you"]) expect(text).not.toContain(word);

    for (const [cookie, status] of [["", 401], [neha, 403]] as const) {
      expect((await as(cookie).get("/api/super/email")).status).toBe(status);
      expect((await as(cookie).post("/api/super/email/retry")).status).toBe(status);
      expect((await as(cookie).get("/api/super/health")).status).toBe(status);
      expect((await as(cookie).post("/api/super/health/run")).status).toBe(status);
      expect((await as(cookie).post("/api/super/ai/keys", { provider: "gemini", key: "x".repeat(30) })).status).toBe(status);
    }
  }, T);
});

describe("the health check", () => {
  /** Nine Gemini keys in the app's own table; `states[i]` is what key i answers. */
  async function pool(states: Probe["state"][]): Promise<void> {
    await prisma.aiKey.deleteMany({});
    const keys = states.map((_, i) => `TESTKEY-health-${i}-000000000000000`);
    await prisma.aiKey.createMany({
      data: keys.map((key, i) => ({ fingerprint: fingerprint(key), provider: "gemini", secret: seal(key), last4: key.slice(-4), createdAt: new Date(Date.now() - (20 - i) * 1000) })),
    });
    forgetAiPool();
    setHealthProbes({ ai: async (_provider, key) => ({ state: states[keys.indexOf(key)]!, detail: "test" }) });
  }
  const many = (working: number, usedUp: number, broken: number): Probe["state"][] => [
    ...Array<Probe["state"]>(working).fill("working"),
    ...Array<Probe["state"]>(usedUp).fill("used-up"),
    ...Array<Probe["state"]>(broken).fill("broken"),
  ];
  const reports = () => prisma.emailLog.findMany({ where: { kind: "health-report" } });

  test("an email only from the weekly run and only on a shortage; a notice every time", async () => {
    // 9 keys, one broken, 8 working: nothing to email about.
    await pool(many(8, 0, 1));
    let report = await runHealthCheck("auto");
    expect([report.shortage.ai, report.emailed]).toEqual([false, false]);
    expect(await reports()).toHaveLength(0);
    expect(await notices()).toHaveLength(1);

    // 4 broken, 5 working: still more than half.
    await pool(many(5, 0, 4));
    expect((await runHealthCheck("auto")).emailed).toBe(false);

    // 5 used up + 1 broken, 3 working: a shortage — but the button never emails.
    await pool(many(3, 5, 1));
    report = await runHealthCheck("manual");
    expect([report.shortage.ai, report.emailed]).toEqual([true, false]);
    expect(await reports()).toHaveLength(0);

    // The same from the weekly run: one email to the super-admin, without a key in it.
    report = await runHealthCheck("auto");
    expect(report.emailed).toBe(true);
    const [mail, ...rest] = await reports();
    expect(rest).toHaveLength(0);
    expect(mail!.to).toBe((await prisma.user.findUniqueOrThrow({ where: { id: SUPER } })).email);
    expect(mail!.subject).toBe("HireLens check: 3 of 9 Gemini keys are working");
    expect(mail!.text).not.toContain("TESTKEY");
    expect(mail!.text).toContain("/super/health");
    const told = await notices();
    expect(told).toHaveLength(4);
    expect(told.at(-1)!.message).toBe("Weekly check: 3 of 9 Gemini keys and 1 of 1 mail accounts are working. Too few are working.");
  }, T);

  test("edges: no key at all, a key switched off, half the mail accounts down, the week between runs", async () => {
    // No key at all is a shortage.
    await pool([]);
    expect((await runHealthCheck("auto")).shortage.ai).toBe(true);

    // A key that is switched off is not counted: 1 working of 1 counted.
    await pool(many(1, 0, 1));
    const offId = fingerprint("TESTKEY-health-1-000000000000000");
    expect((await as(rhea).patch(`/api/super/ai/keys/${offId}`, { disabled: true })).status).toBe(200);
    let report = await runHealthCheck("auto");
    expect(report.ai.map((k) => k.state)).toEqual(["working", "off"]);
    expect([report.shortage.ai, report.emailed]).toEqual([false, false]);

    // 4 mail accounts: one down is fine, two down is a shortage.
    setEmailTransport(async () => undefined, 4);
    await pool(many(1, 0, 0));
    setHealthProbes({ mail: async (index) => ({ ok: index !== 0, detail: "test" }) });
    expect((await runHealthCheck("auto")).shortage.mail).toBe(false);
    setHealthProbes({ mail: async (index) => ({ ok: index > 1, detail: "test" }) });
    report = await runHealthCheck("auto");
    expect([report.shortage.mail, report.emailed]).toEqual([true, true]);
    await emailsSettled();

    // The sweep runs it once a week, not on every daily run.
    expect(await sweepHealth(new Date())).toBe(false);
    expect(await sweepHealth(new Date(Date.now() + 7 * 86_400_000))).toBe(true);
  }, T);

  test("the button: the result is stored and shown, and a second press within a minute waits", async () => {
    await pool(many(2, 0, 0));
    const run = await as(rhea).post("/api/super/health/run");
    expect(run.status).toBe(200);
    const body = run.body as HealthStatus;
    expect(body.report).toMatchObject({ by: "manual", emailed: false });
    expect(body.report!.ai.map((k) => [k.provider, k.source, k.state])).toEqual([["gemini", "app", "working"], ["gemini", "app", "working"]]);
    expect(JSON.stringify(body)).not.toContain("TESTKEY");
    expect((await as(rhea).post("/api/super/health/run")).status).toBe(429);
    expect(((await as(rhea).get("/api/super/health")).body as HealthStatus).report!.ranAt).toBe(body.report!.ranAt);
  }, T);
});

describe("AI keys added from the app", () => {
  const KEY = "TESTKEY-added-from-the-app-0000000001";
  const add = (key = KEY, provider = "gemini") => as(rhea).post("/api/super/ai/keys", { provider, key });

  test("a key is checked, stored sealed, used by the AI, switched off and removed — and never sent back", async () => {
    const added = await add();
    expect(added.status).toBe(201);
    const id = fingerprint(KEY);
    const stored = await prisma.aiKey.findUniqueOrThrow({ where: { fingerprint: id } });
    expect(stored.secret).not.toContain(KEY);
    expect(stored.last4).toBe("0001");
    expect(JSON.stringify(added.body)).not.toContain(KEY);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "aikey.added" }, orderBy: { createdAt: "desc" } });
    expect(audit.summary).toBe("Added a Gemini key ending in 0001.");

    // The live pool (environment + app) now asks with it.
    const asked: string[] = [];
    setAiTransport(async (call) => {
      asked.push(call.key);
      return answer(call, { ok: true });
    }, null);
    const request_ = { feature: "general" as const, system: "s", parts: [{ text: "t" }], schema: {} };
    expect(await askAi(request_)).toEqual({ ok: true });
    expect(asked).toEqual([KEY]);
    const usage = (await as(rhea).get("/api/super/ai")).body as AiUsage;
    expect(usage.keys).toEqual([{ id, position: 1, provider: "gemini", source: "app", last4: "0001", state: "working", until: null, calls: 1, failures: 0 }]);
    expect(usage.canAddKeys).toBe(true);

    // Off: never asked. Removed: gone.
    expect((await as(rhea).patch(`/api/super/ai/keys/${id}`, { disabled: true })).status).toBe(200);
    expect(await askAi(request_)).toBeNull();
    expect(asked).toHaveLength(1);
    const removed = await as(rhea).delete(`/api/super/ai/keys/${id}`);
    expect(removed.status).toBe(200);
    expect((removed.body as AiUsage).keys).toEqual([]);
    expect(await prisma.aiKey.count()).toBe(0);
    expect((await as(rhea).delete(`/api/super/ai/keys/${id}`)).status).toBe(404);
  }, T);

  test("refused: the same key twice, a key the provider rejects, a key that isn't one", async () => {
    expect((await add()).status).toBe(201);
    expect((await add()).status).toBe(409);
    setHealthProbes({ ai: async () => ({ state: "broken", detail: "Refused (400 INVALID_ARGUMENT)." }) });
    const rejected = await add("TESTKEY-the-provider-rejects-this-01");
    expect(rejected.status).toBe(400);
    expect(rejected.body.error.message).toBe("Gemini did not accept that key. Refused (400 INVALID_ARGUMENT).");
    expect(JSON.stringify(rejected.body)).not.toContain("TESTKEY");
    for (const key of ["short", "has a space in the middle of it", ""]) expect((await add(key)).status).toBe(400);
    expect((await add(KEY, "openai")).status).toBe(400);
    expect(await prisma.aiKey.count()).toBe(1);
  }, T);
});
