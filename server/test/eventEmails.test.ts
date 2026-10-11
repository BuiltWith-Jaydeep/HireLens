// B15 — the emails that go with a hiring event, the "email me about updates"
// switch, the sending pool and its daily tiers, the web copy of an email, and
// the layout every email shares.
//
// What must never go wrong here: an email reaching the wrong person or another
// company, a score or a candidate's name where it doesn't belong, a link that
// leads nowhere, and a send that fails taking the in-app notice with it.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { buildPipeline, FINAL_STAGE_ID } from "@shared/pipeline.js";
import type { Application, Job } from "@shared/types/index.js";
import { createApp } from "../src/app.js";
import { DAILY_EVENT_BUDGET, emailsSettled, setEmailTransport } from "../src/lib/email.js";
import { LOOKS, renderEmailHtml, renderEmailText } from "../src/lib/email/layout.js";
import { EMAIL_VIEW_HOURS, readEmailView, webViewUrl } from "../src/lib/emailView.js";
import { SAMPLES } from "../scripts/emailSamples.js";
import { clearRateLimits, loginAs, mkLoginUser, sessionCookieOf } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { mkResume, newId } from "./helpers/factory.js";
import { mustFixture, useFakeStorage, type FakeStorage } from "./helpers/fakeStorage.js";

const app = createApp();
const T = DB_TIMEOUT;
const NEHA = "neha@hirelens.com"; // admin of co-1
const RITU = "ritu@threadline.in"; // admin of co-2
const AMIT = "amit@hirelens.com"; // recruiter of co-1, owns the jobs made here
const SARA = "sara@hirelens.com"; // recruiter of co-1, a colleague
let fake: FakeStorage;
let neha: string;
let amit: string;

beforeAll(async () => {
  await resetAndSeed();
  await clearRateLimits();
  fake = useFakeStorage();
  neha = await loginAs(app, NEHA);
  amit = await loginAs(app, AMIT);
}, T);

beforeEach(clearRateLimits);
afterEach(() => setEmailTransport(null));

type Method = "get" | "post" | "patch";
const call = (method: Method, url: string, cookie?: string, body: object = {}) => {
  const req = request(app)[method](url).set("Cookie", cookie ?? "");
  return method === "get" ? req : req.send(body);
};

async function createJob(title: string, vacancies = 2): Promise<Job> {
  const res = await call("post", "/api/jobs", amit, {
    title,
    description: "A role described in more than forty characters, for the tests.",
    responsibilities: [],
    requirements: ["TypeScript"],
    location: "Remote (India)",
    type: "full-time",
    salaryMin: null,
    salaryMax: null,
    vacancies,
    pipeline: buildPipeline(["Applied", "Interview", "Selected"]),
    status: "published",
  });
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as Job;
}

interface Person {
  id: string;
  name: string;
  email: string;
  cookie: string;
}
async function mkCandidate(name: string): Promise<Person> {
  const user = await mkLoginUser({ name });
  const resume = await mkResume(user.id);
  fake.browserPut(resume.key, mustFixture("resume", "A01_standard_one_page.pdf"), "application/pdf");
  await prisma.candidateProfile.create({ data: { userId: user.id, resumeId: resume.id, headline: "Developer", skills: ["TypeScript"] } });
  return { id: user.id, name, email: user.email, cookie: await sessionCookieOf(user.id) };
}
async function apply(job: Job, who: Person): Promise<Application> {
  const res = await call("post", "/api/applications", who.cookie, { jobId: job.id });
  if (res.status !== 201) throw new Error(`apply failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as Application;
}
const move = (id: string, stageId: string, extra: object = {}) => call("patch", `/api/applications/${id}/stage`, amit, { stageId, ...extra });
const stage = (job: Job, name: string) => job.pipeline.find((s) => s.name === name)!.id;

const mails = (to: string, since: Date) => prisma.emailLog.findMany({ where: { to, createdAt: { gte: since } }, orderBy: { createdAt: "asc" } });
const kinds = async (to: string, since: Date) => (await mails(to, since)).map((m) => m.kind);
const notices = (userId: string, jobId: string) => prisma.notification.findMany({ where: { userId, jobId } });

/** Words that would mean a score, the AI's view or an evaluation got into an email. */
const PRIVATE = /match ?score|resume score|\bscore\b|strengths|gaps|evaluation|rating|\b\d{1,3} ?%/i;

describe("who is emailed", () => {
  test("applying: the candidate gets one receipt; the recruiter and the admin get no email", async () => {
    const since = new Date();
    const job = await createJob("Receipt Role");
    const priya = await mkCandidate("Priya Receipt");
    const applied = await apply(job, priya);

    const [mail, ...rest] = await mails(priya.email, since);
    expect(rest).toHaveLength(0);
    expect(mail).toMatchObject({ kind: "application-received", status: "logged" });
    expect(mail!.subject).toBe("We received your application for Receipt Role");
    expect(mail!.text).toContain(`/#/app/applications/${applied.id}`);
    expect(mail!.text).toContain("> 1. Applied");
    expect(mail!.text).not.toMatch(PRIVATE);
    expect(await notices(priya.id, job.id)).toHaveLength(1);

    expect(await kinds(AMIT, since)).toEqual([]);
    expect(await kinds(NEHA, since)).toEqual([]);
  }, T);

  test("moves: only the final stage emails the candidate — not a middle stage, not a rejection", async () => {
    const job = await createJob("Moves Role", 5);
    const kept = await mkCandidate("Kept Person");
    const dropped = await mkCandidate("Dropped Person");
    const keptApp = await apply(job, kept);
    const droppedApp = await apply(job, dropped);
    const since = new Date();

    expect((await move(keptApp.id, stage(job, "Interview"))).status).toBe(200);
    expect((await move(droppedApp.id, "rejected", { reason: "Not this time." })).status).toBe(200);
    expect(await kinds(kept.email, since)).toEqual([]);
    expect(await kinds(dropped.email, since)).toEqual([]);

    expect((await move(keptApp.id, FINAL_STAGE_ID)).status).toBe(200);
    const [mail, ...rest] = await mails(kept.email, since);
    expect(rest).toHaveLength(0);
    expect(mail!.kind).toBe("application-selected");
    expect(mail!.text).toContain("selected you for Moves Role");
    expect(mail!.text).not.toMatch(PRIVATE);
    // The admin hears of a selection in the app only.
    expect(await kinds(NEHA, since)).toEqual([]);
    expect(await kinds(dropped.email, since)).toEqual([]);
  }, T);

  test("close requested and capacity reached: only this company's admin", async () => {
    const job = await createJob("Capacity Role", 1);
    const one = await mkCandidate("Seat One");
    const first = await apply(job, one);
    await move(first.id, stage(job, "Interview"));
    const since = new Date();

    expect((await move(first.id, FINAL_STAGE_ID)).status).toBe(200);
    expect(await kinds(NEHA, since)).toEqual(["capacity-reached"]);
    expect(await kinds(AMIT, since)).toEqual([]);

    expect((await call("patch", `/api/jobs/${job.id}/close-request`, amit)).status).toBe(200);
    expect(await kinds(NEHA, since)).toEqual(["capacity-reached", "close-requested"]);
    const request_ = (await mails(NEHA, since))[1]!;
    expect(request_.subject).toContain('asked to close "Capacity Role"');
    expect(request_.text).toContain(`/#/admin/jobs/${job.id}`);
    expect(request_.text).toContain("Seats filled: 1 of 1");

    for (const other of [RITU, SARA, AMIT, "rhea@hirelens.app"]) expect(await kinds(other, since)).toEqual([]);
  }, T);

  test("final close: the report goes to the admin and the owner — counts only; rejected candidates get no email", async () => {
    const job = await createJob("Report Role", 1);
    const winner = await mkCandidate("Winner Person");
    const waiting = await mkCandidate("Waiting Person");
    const gone = await mkCandidate("Gone Person");
    const won = await apply(job, winner);
    await apply(job, waiting);
    const left = await apply(job, gone);
    await move(won.id, stage(job, "Interview"));
    await move(won.id, FINAL_STAGE_ID);
    await move(left.id, "rejected");
    const since = new Date();

    expect((await call("patch", `/api/admin/jobs/${job.id}/close`, neha, {})).status).toBe(200);

    const [toAdmin] = await mails(NEHA, since);
    const [toOwner] = await mails(AMIT, since);
    expect(toAdmin).toMatchObject({ kind: "job-closed", subject: 'Closing report: "Report Role"' });
    expect(toOwner!.kind).toBe("job-closed");
    expect(toOwner!.subject).toContain('closed "Report Role"');
    for (const mail of [toAdmin!, toOwner!]) {
      expect(mail.text).toContain("Applications: 3");
      expect(mail.text).toContain("Selected: 1");
      expect(mail.text).toContain("Told at the close: 1");
      expect(mail.text).toContain("Rejected earlier: 1");
      expect(mail.text).toContain("Seats filled: 1 of 1");
      for (const person of [winner, waiting, gone]) {
        expect(mail.text).not.toContain(person.name);
        expect(mail.text).not.toContain(person.email);
      }
      expect(mail.text).not.toMatch(PRIVATE);
    }
    expect(toAdmin!.text).toContain(`/#/admin/jobs/${job.id}`);
    expect(toOwner!.text).toContain(`/#/recruiter/jobs/${job.id}/board`);

    // The candidates read about the close in the app.
    for (const person of [winner, waiting, gone]) expect(await kinds(person.email, since)).toEqual([]);
    expect((await notices(waiting.id, job.id)).some((n) => n.message.includes("has been closed"))).toBe(true);
    expect(await kinds(RITU, since)).toEqual([]);
    expect(await kinds(SARA, since)).toEqual([]);
  }, T);
});

describe("the switch, and people who can't be written to", () => {
  test("only the caller's own switch; the super-admin and a guest have none", async () => {
    const person = await mkCandidate("Switch Person");
    expect((await call("get", "/api/me/email-updates", person.cookie)).body).toEqual({ enabled: true, paused: false });
    expect((await call("patch", "/api/me/email-updates", person.cookie, { enabled: "no" })).status).toBe(400);
    expect((await call("patch", "/api/me/email-updates", person.cookie, { enabled: false, userId: "u-rec-1" })).status).toBe(400);
    expect((await call("patch", "/api/me/email-updates", person.cookie, { enabled: false })).body).toEqual({ enabled: false, paused: false });
    expect((await call("get", "/api/me/email-updates", person.cookie)).body).toEqual({ enabled: false, paused: false });
    // Nobody else's switch moved.
    expect((await call("get", "/api/me/email-updates", amit)).body).toEqual({ enabled: true, paused: false });

    expect((await call("get", "/api/me/email-updates")).status).toBe(401);
    const superadmin = await prisma.user.findFirstOrThrow({ where: { role: "superadmin" } });
    expect((await call("get", "/api/me/email-updates", await sessionCookieOf(superadmin.id))).status).toBe(403);
  }, T);

  test("switched off: the notice is written, the email isn't", async () => {
    const job = await createJob("Quiet Role");
    const quiet = await mkCandidate("Quiet Person");
    await call("patch", "/api/me/email-updates", quiet.cookie, { enabled: false });
    const since = new Date();
    const applied = await apply(job, quiet);
    expect(await kinds(quiet.email, since)).toEqual([]);
    expect(await notices(quiet.id, job.id)).toHaveLength(1);

    // The admin's own switch stops the admin's event emails, not the owner's.
    await call("patch", "/api/me/email-updates", neha, { enabled: false });
    await move(applied.id, stage(job, "Interview"));
    expect((await call("patch", `/api/jobs/${job.id}/close-request`, amit)).status).toBe(200);
    expect((await call("patch", `/api/admin/jobs/${job.id}/close`, neha, {})).status).toBe(200);
    expect(await kinds(NEHA, since)).toEqual([]);
    expect(await kinds(AMIT, since)).toEqual(["job-closed"]);
    await call("patch", "/api/me/email-updates", neha, { enabled: true });
  }, T);

  test("a disabled account is not written to", async () => {
    const job = await createJob("Disabled Role");
    const person = await mkCandidate("Disabled Person");
    const applied = await apply(job, person);
    await move(applied.id, stage(job, "Interview"));
    await prisma.user.update({ where: { id: person.id }, data: { status: "disabled" } });
    const since = new Date();
    expect((await move(applied.id, FINAL_STAGE_ID)).status).toBe(200);
    expect(await kinds(person.email, since)).toEqual([]);
    expect((await notices(person.id, job.id)).length).toBeGreaterThan(1);
  }, T);
});

describe("sending (a fake mail server)", () => {
  test("a failed send leaves the notice in place and the application saved", async () => {
    setEmailTransport(async () => {
      throw new Error("SMTP is down");
    });
    const job = await createJob("Failing Role");
    const person = await mkCandidate("Failing Person");
    const since = new Date();
    await apply(job, person);
    await emailsSettled();
    expect((await mails(person.email, since))[0]).toMatchObject({ kind: "application-received", status: "failed", error: "SMTP is down", sentAt: null });
    expect(await notices(person.id, job.id)).toHaveLength(1);
  }, T);

  test("the pictures travel inside the email; a backup account takes over when the first one fails", async () => {
    const used: number[] = [];
    let html = "";
    setEmailTransport(async (_mail, page, sender) => {
      used.push(sender);
      if (sender === 0) throw new Error("first account refused");
      html = page;
    }, 3);
    const job = await createJob("Failover Role");
    const person = await mkCandidate("Failover Person");
    const since = new Date();
    await apply(job, person);
    await emailsSettled();
    expect(used).toEqual([0, 1]);
    expect((await mails(person.email, since))[0]).toMatchObject({ status: "sent", error: null });
    expect(html).toContain('src="cid:hl-hero"');
    expect(html).not.toMatch(/src="https?:/);
  }, T);

  test("event emails stop first: at 300 a day an event is skipped; more accounts raise the limit", async () => {
    const delivered: string[] = [];
    const filler = (count: number) =>
      prisma.emailLog.createMany({
        data: Array.from({ length: count }, () => ({ id: newId("emailLog"), to: "budget@filler.example", kind: "request-received", subject: "x", text: "x", status: "sent" as const, sentAt: new Date(), sender: "sender-1@test.example" })),
      });
    await prisma.emailLog.deleteMany({ where: { status: "sent" } });
    await filler(DAILY_EVENT_BUDGET);
    const job = await createJob("Budget Role", 9);

    setEmailTransport(async (mail) => void delivered.push(mail.kind));
    const skipped = await mkCandidate("Skipped Person");
    const since = new Date();
    await apply(job, skipped);
    await emailsSettled();
    expect(delivered).toEqual([]);
    const row = (await mails(skipped.email, since))[0]!;
    expect(row).toMatchObject({ kind: "application-received", status: "failed", sentAt: null });
    expect(row.error).toMatch(/daily email budget/);
    expect(await notices(skipped.id, job.id)).toHaveLength(1);

    setEmailTransport(async (mail) => void delivered.push(mail.kind), 2);
    const reached = await mkCandidate("Reached Person");
    await apply(job, reached);
    await emailsSettled();
    expect(delivered).toEqual(["application-received"]);
    await prisma.emailLog.deleteMany({ where: { to: "budget@filler.example" } });
  }, T);
});

describe("the web copy of an email", () => {
  const view = { kind: "job-closed" as const, title: "Report Role", meter: { label: "Seats filled", value: 1, of: 1 } };
  const tokenOf = (url: string) => url.split("/#/email/")[1]!;

  test("a signed link shows what it carries; a changed, old or made-up one shows nothing", async () => {
    const token = tokenOf(webViewUrl(view));
    const ok = await call("get", `/api/email-view/${token}`);
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual(view);

    const [body, signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ v: { ...view, title: "Another Job" }, exp: Date.now() + 60_000 })).toString("base64url");
    expect((await call("get", `/api/email-view/${forged}.${signature}`)).status).toBe(404);
    expect((await call("get", `/api/email-view/${body}.${"A".repeat(signature!.length)}`)).status).toBe(404);
    expect((await call("get", "/api/email-view/not-a-link")).status).toBe(404);

    const old = tokenOf(webViewUrl(view, Date.now() - (EMAIL_VIEW_HOURS + 1) * 3_600_000));
    expect(() => readEmailView(old)).toThrow("This link has expired.");
    // It is not a session: the token opens nothing that needs signing in.
    expect((await call("get", "/api/me/email-updates", `hl_session=${token}`)).status).toBe(401);
  }, T);

  test("the closing report's web copy holds a title and counts — no person", async () => {
    const job = await createJob("Web Copy Role", 1);
    const person = await mkCandidate("Webcopy Person");
    await apply(job, person);
    let html = "";
    setEmailTransport(async (mail, page) => {
      if (mail.kind === "job-closed" && mail.audience === "admin") html = page;
    });
    expect((await call("patch", `/api/admin/jobs/${job.id}/close`, neha, {})).status).toBe(200);
    await emailsSettled();
    const link = html.match(/href="([^"]*\/#\/email\/[^"]+)"/)![1]!;
    const shown = await call("get", `/api/email-view/${tokenOf(link)}`);
    expect(shown.status).toBe(200);
    const text = JSON.stringify(shown.body);
    expect(text).toContain("Web Copy Role");
    for (const name of [person.name, person.email, "Neha", "Amit", NEHA, AMIT]) expect(text).not.toContain(name);
  }, T);
});

describe("the layout (no database)", () => {
  const routes = [...readFileSync(path.join(import.meta.dir, "..", "..", "client", "src", "App.tsx"), "utf8").matchAll(/path="([^"]+)"/g)]
    .map((m) => m[1]!)
    .filter((p) => p !== "*")
    .map((p) => new RegExp(`^${p.replace(/:[A-Za-z]+/g, "[^/]+")}$`));

  test("every kind has a look and a sample", () => {
    const sampled = new Set(SAMPLES.map((s) => s.mail.kind));
    for (const kind of Object.keys(LOOKS)) expect(sampled.has(kind as keyof typeof LOOKS)).toBe(true);
  });

  test("every sample: under the size limit, a plain-text part, pictures inside the email, links to real pages", () => {
    for (const { mail } of SAMPLES) {
      const html = renderEmailHtml(mail);
      const text = renderEmailText(mail);
      expect(Buffer.byteLength(html)).toBeLessThan(90 * 1024);
      expect(text.length).toBeGreaterThan(40);
      if (mail.code) expect(text).toContain(mail.code);
      expect(html).not.toContain("<script");
      expect(html).not.toMatch(/src="(?!cid:hl-)/);
      expect([...html.matchAll(/<img [^>]*>/g)].every((img) => / alt="/.test(img[0]))).toBe(true);
      expect(html).toContain("prefers-reduced-motion");
      expect(html).toContain("prefers-color-scheme:dark");
      if (mail.cta) expect(html).toContain("v:roundrect");

      for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
        if (href!.startsWith("mailto:") || href === "#") continue;
        expect(href).toStartWith("http://localhost:5173/#/");
        const route = href!.slice("http://localhost:5173/#".length).split("?")[0]!;
        expect({ route, known: routes.some((r) => r.test(route)) }).toEqual({ route, known: true });
      }
    }
  });

  test("what a person typed is escaped everywhere, and a link can't leave the site", () => {
    const evil = `<img src=x onerror=alert(1)>"'`;
    const html = renderEmailHtml({
      kind: "job-closed",
      audience: "admin",
      subject: evil,
      name: evil,
      text: evil,
      quote: evil,
      facts: [{ label: evil, value: evil }],
      stats: [{ label: evil, value: evil, hint: evil }],
      meter: { label: evil, value: 1, of: 2 },
      split: { title: evil, parts: [{ label: evil, value: 3 }] },
      table: { title: evil, rows: [{ label: evil, value: evil }] },
      steps: { names: [evil], current: 0 },
      cta: { label: evil, path: "//evil.example/phish" },
      link: { label: evil, path: "https://evil.example" },
    });
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("onerror=alert(1)>");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).not.toContain("evil.example");
  });
});
