// Phase B18 — "can a signed-in person reach something that is not theirs?"
// (IDOR / BOLA). Every route that takes an id is tried with every verb by
// people who must not get through: another company's recruiter and admin, a
// recruiter of the same company who doesn't own the job, another candidate,
// and the super-admin on candidate data. A status alone proves nothing, so
// the victims' rows are read before and after and must be identical.
import { beforeAll, describe, expect, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { notify } from "../src/lib/notify.js";
import { loginAs, sessionCookieOf } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { mkApplication, mkJob, mkResume, newId } from "./helpers/factory.js";
import { useFakeStorage } from "./helpers/fakeStorage.js";

const app = createApp();
const LONG = 600_000;
const VERBS = ["get", "post", "put", "patch", "delete"] as const;
type Verb = (typeof VERBS)[number];

/** One body that satisfies every write route's schema (unknown fields are
 *  stripped), so a probe gets past validation and reaches the ownership check. */
const BODY = {
  stageId: "final",
  fromStageId: "applied",
  reason: "idor probe",
  status: "disabled",
  input: { title: "IDOR probe" },
  stageMoves: {},
  score: 5,
  note: "idor probe",
  name: "IDOR probe",
  description: "",
  stages: ["Applied", "Hired"],
  active: false,
  // What a caller would like to decide for themselves.
  companyId: "co-1",
  postedByRecruiterId: "u-rec-1",
  role: "admin",
};

interface World {
  cookie: Record<"amit" | "sara" | "neha" | "ritu" | "priya" | "superadmin", string>;
  /** A DRAFT job of Threadline (co-2, Sanjay's) with one applicant. */
  jobB: string;
  appB: string;
  resumeB: string;
  templateB: string;
  noticeB: string;
  /** Amit's own job (co-1) with one applicant — Sara doesn't own it. */
  jobA: string;
  appA: string;
  /** Rohan's application and resume — Priya is another candidate. */
  appRohan: string;
  resumeRohan: string;
  noticeRohan: string;
}
let w: World;

/** Everything a probe could damage, as one comparable value. */
async function snapshot(): Promise<string> {
  const jobs = [w.jobA, w.jobB];
  const rows = {
    jobs: await prisma.job.findMany({ where: { id: { in: jobs } }, orderBy: { id: "asc" } }),
    stages: await prisma.pipelineStage.findMany({ where: { jobId: { in: jobs } }, orderBy: [{ jobId: "asc" }, { order: "asc" }] }),
    applications: await prisma.application.findMany({
      where: { id: { in: [w.appA, w.appB, w.appRohan] } },
      orderBy: { id: "asc" },
    }),
    users: await prisma.user.findMany({
      where: { id: { in: ["u-rec-1", "u-rec-2", "u-rec-5", "u-admin-1", "u-admin-2", "u-cand-1", "u-cand-2"] } },
      orderBy: { id: "asc" },
    }),
    companies: await prisma.company.findMany({ where: { id: { in: ["co-1", "co-2", "co-4"] } }, orderBy: { id: "asc" } }),
    requests: await prisma.accessRequest.findMany({ where: { id: { in: ["req-1", "req-3"] } }, orderBy: { id: "asc" } }),
    template: await prisma.pipelineTemplate.findUnique({ where: { id: w.templateB } }),
    notices: await prisma.notification.findMany({ where: { id: { in: [w.noticeB, w.noticeRohan] } }, orderBy: { id: "asc" } }),
    profileRohan: await prisma.candidateProfile.findUnique({ where: { userId: "u-cand-2" } }),
    evaluations: await prisma.evaluation.count({ where: { applicationId: { in: [w.appA, w.appB] } } }),
    examImports: await prisma.examImport.count({ where: { jobId: { in: jobs } } }),
    jobsOfSara: await prisma.job.count({ where: { postedByRecruiterId: "u-rec-2" } }),
    jobsOfSanjay: await prisma.job.count({ where: { postedByRecruiterId: "u-rec-5" } }),
  };
  return JSON.stringify(rows);
}

interface Outcome {
  line: string;
  status: number;
}

/** Send every verb to every path as `cookie`, a few at a time. */
async function probeAll(who: string, cookie: string, paths: string[]): Promise<Outcome[]> {
  const jobs = paths.flatMap((path) => VERBS.map((verb) => ({ path, verb })));
  const out: Outcome[] = [];
  for (let i = 0; i < jobs.length; i += 8) {
    const batch = jobs.slice(i, i + 8).map(async ({ path, verb }: { path: string; verb: Verb }) => {
      const req = request(app)[verb](path).set("Cookie", cookie);
      const res = verb === "get" ? await req : await req.send(BODY);
      return { line: `${who}: ${verb.toUpperCase()} ${path}`, status: res.status };
    });
    out.push(...(await Promise.all(batch)));
  }
  return out;
}

/** Refused means 403 or 404 (or 400: the body was refused before anything was
 *  loaded). Never a success, never a crash, never "please sign in". */
function expectAllRefused(outcomes: Outcome[]): void {
  if (process.env.IDOR_SHOW) {
    const counts: Record<number, number> = {};
    for (const o of outcomes) counts[o.status] = (counts[o.status] ?? 0) + 1;
    console.log(outcomes[0]?.line.split(":")[0], JSON.stringify(counts), outcomes.filter((o) => o.status === 400).map((o) => o.line.split(": ")[1]).join(" | "));
  }
  const wrong = outcomes.filter((o) => ![400, 403, 404].includes(o.status)).map((o) => `${o.line} → ${o.status}`);
  expect(wrong).toEqual([]);
}

/** The addresses of things that belong to Threadline (co-2). */
const threadlinePaths = () => [
  `/api/jobs/${w.jobB}`,
  `/api/jobs/${w.jobB}/similar`,
  `/api/jobs/${w.jobB}/close-request`,
  `/api/jobs/${w.jobB}/applications`,
  `/api/jobs/${w.jobB}/applications/search?q=react`,
  `/api/jobs/${w.jobB}/exam-results`,
  `/api/jobs/${w.jobB}/exam-imports`,
  `/api/jobs/${w.jobB}/stages/mid/exam-imports`,
  `/api/jobs/${w.jobB}/exam-imports/any-import`,
  `/api/applications/${w.appB}`,
  `/api/applications/${w.appB}/stage`,
  `/api/applications/${w.appB}/evaluations`,
  `/api/applications/${w.appB}/similar-resumes`,
  `/api/applications/${w.appB}/candidate`,
  `/api/applications/${w.appB}/decline`,
  `/api/applications/${w.appB}/withdraw`,
  `/api/analytics/jobs/${w.jobB}`,
  `/api/admin/jobs/${w.jobB}`,
  `/api/admin/jobs/${w.jobB}/close`,
  `/api/admin/recruiters/u-rec-5`,
  `/api/admin/recruiters/u-rec-5/reset-password`,
  `/api/admin/users/u-rec-5/status`,
  `/api/admin/users/u-admin-2/status`,
  `/api/templates/${w.templateB}`,
  `/api/notifications/${w.noticeB}/read`,
  `/api/files/${w.resumeB}`,
  `/api/files/${w.resumeB}?as=json`,
  `/api/files/exams/${w.jobB}/results.pdf`,
];

/** Only the super-admin may use these, whoever asks. */
const superPaths = [
  "/api/super/overview",
  "/api/super/requests/req-1/approve",
  "/api/super/requests/req-1/reject",
  "/api/super/companies/co-2/status",
  "/api/super/industries/any-industry",
  "/api/super/ai/keys/any-key",
  "/api/super/lookups/sharedHosts",
  "/api/super/settings",
];

beforeAll(async () => {
  await resetAndSeed();
  useFakeStorage();
  const jobB = await mkJob({ companyId: "co-2", postedByRecruiterId: "u-rec-5", status: "draft", title: "Threadline draft" });
  const b = await mkApplication(jobB.id);
  const jobA = await mkJob({ companyId: "co-1", postedByRecruiterId: "u-rec-1", title: "Amit's own" });
  const a = await mkApplication(jobA.id);
  const rohanResume = await mkResume("u-cand-2");
  const rohan = {
    resume: rohanResume,
    application: await prisma.application.create({
      data: { id: newId("application"), jobId: jobA.id, candidateId: "u-cand-2", stageId: "applied", resumeId: rohanResume.id },
    }),
  };
  const templateB = await prisma.pipelineTemplate.create({
    data: {
      id: newId("template"),
      name: "Threadline only",
      nameKey: "threadline only",
      stages: ["Applied", "Trial day", "Hired"],
      scope: "company",
      companyId: "co-2",
      createdById: "u-admin-2",
    },
  });
  await notify(prisma, "u-rec-5", "access-requested", "A notice for Sanjay only.", "/recruiter");
  await notify(prisma, "u-cand-2", "access-requested", "A notice for Rohan only.", "/app");
  const noticeB = await prisma.notification.findFirstOrThrow({ where: { userId: "u-rec-5" }, orderBy: { createdAt: "desc" } });
  const noticeRohan = await prisma.notification.findFirstOrThrow({ where: { userId: "u-cand-2" }, orderBy: { createdAt: "desc" } });
  w = {
    cookie: {
      amit: await loginAs(app, "amit@hirelens.com"),
      sara: await loginAs(app, "sara@hirelens.com"),
      neha: await loginAs(app, "neha@hirelens.com"),
      ritu: await sessionCookieOf("u-admin-2"),
      priya: await loginAs(app, "priya@example.com"),
      superadmin: await sessionCookieOf("u-super-1"),
    },
    jobB: jobB.id,
    appB: b.application.id,
    resumeB: b.resume.key,
    templateB: templateB.id,
    noticeB: noticeB.id,
    jobA: jobA.id,
    appA: a.application.id,
    appRohan: rohan.application.id,
    resumeRohan: rohan.resume.key,
    noticeRohan: noticeRohan.id,
  };
}, DB_TIMEOUT);

describe("the control: the same addresses DO open for their owners", () => {
  // Without this, a typo in a path would make every probe below "pass" with a 404.
  test("each victim's owner gets a 200 on what the attackers are refused", async () => {
    const sanjay = await sessionCookieOf("u-rec-5");
    const rohan = await sessionCookieOf("u-cand-2");
    const owned: [who: string, cookie: string, path: string][] = [
      ["Sanjay", sanjay, `/api/jobs/${w.jobB}`],
      ["Sanjay", sanjay, `/api/jobs/${w.jobB}/applications`],
      ["Sanjay", sanjay, `/api/jobs/${w.jobB}/exam-results`],
      ["Sanjay", sanjay, `/api/jobs/${w.jobB}/exam-imports`],
      ["Sanjay", sanjay, `/api/applications/${w.appB}/evaluations`],
      ["Sanjay", sanjay, `/api/applications/${w.appB}/similar-resumes`],
      ["Sanjay", sanjay, `/api/applications/${w.appB}/candidate`],
      ["Sanjay", sanjay, `/api/analytics/jobs/${w.jobB}`],
      ["Ritu", w.cookie.ritu, `/api/admin/jobs/${w.jobB}`],
      ["Ritu", w.cookie.ritu, "/api/admin/recruiters/u-rec-5"],
      ["Amit", w.cookie.amit, `/api/jobs/${w.jobA}/applications`],
      ["Amit", w.cookie.amit, `/api/applications/${w.appA}/evaluations`],
      ["Rohan", rohan, `/api/applications/${w.appRohan}`],
      ["the super-admin", w.cookie.superadmin, "/api/super/overview"],
    ];
    const wrong: string[] = [];
    for (const [who, cookie, path] of owned) {
      const res = await request(app).get(path).set("Cookie", cookie);
      if (res.status !== 200) wrong.push(`${who}: GET ${path} → ${res.status}`);
    }
    expect(wrong).toEqual([]);
    const templates = await request(app).get("/api/templates").set("Cookie", w.cookie.ritu);
    expect(JSON.stringify(templates.body)).toContain("Threadline only");
  }, LONG);
});

describe("another company's things (every id route, every verb)", () => {
  test("a recruiter of HireLens Labs gets nowhere in Threadline, and nothing there changes", async () => {
    const before = await snapshot();
    expectAllRefused(await probeAll("Amit (recruiter, co-1)", w.cookie.amit, [...threadlinePaths(), ...superPaths]));
    expect(await snapshot()).toBe(before);
  }, LONG);

  test("the ADMIN of HireLens Labs gets nowhere in Threadline either", async () => {
    const before = await snapshot();
    expectAllRefused(await probeAll("Neha (admin, co-1)", w.cookie.neha, [...threadlinePaths(), ...superPaths]));
    expect(await snapshot()).toBe(before);
  }, LONG);

  test("Threadline's admin can't decide HireLens Labs' recruiter requests, people or jobs", async () => {
    const before = await snapshot();
    const outcomes = await probeAll("Ritu (admin, co-2)", w.cookie.ritu, [
      "/api/admin/recruiter-requests/req-3/approve",
      "/api/admin/recruiter-requests/req-3/reject",
      "/api/admin/recruiters/u-rec-1",
      "/api/admin/recruiters/u-rec-1/reset-password",
      "/api/admin/users/u-rec-1/status",
      "/api/admin/users/u-admin-1/status",
      `/api/admin/jobs/${w.jobA}/close`,
      `/api/jobs/${w.jobA}/applications`,
      `/api/applications/${w.appA}/stage`,
      `/api/applications/${w.appA}/evaluations`,
    ]);
    expectAllRefused(outcomes);
    expect(await snapshot()).toBe(before);
  }, LONG);
});

describe("the same company, but not the owner", () => {
  test("another recruiter of the company can't read the board of, change, close or score Amit's job", async () => {
    const before = await snapshot();
    const outcomes = await probeAll("Sara (recruiter, co-1, not the owner)", w.cookie.sara, [
      `/api/jobs/${w.jobA}/close-request`,
      `/api/jobs/${w.jobA}/applications`,
      `/api/jobs/${w.jobA}/applications/search?q=react`,
      `/api/jobs/${w.jobA}/exam-results`,
      `/api/jobs/${w.jobA}/exam-imports`,
      `/api/jobs/${w.jobA}/stages/mid/exam-imports`,
      `/api/jobs/${w.jobA}/exam-imports/any-import`,
      `/api/applications/${w.appA}/stage`,
      `/api/applications/${w.appA}/evaluations`,
      `/api/applications/${w.appA}/similar-resumes`,
      `/api/applications/${w.appA}/candidate`,
      `/api/analytics/jobs/${w.jobA}`,
      `/api/files/${w.resumeRohan}`,
    ]);
    expectAllRefused(outcomes);
    // The job's own page is public (it is published); changing it is not hers.
    const patch = await request(app).patch(`/api/jobs/${w.jobA}`).set("Cookie", w.cookie.sara).send(BODY);
    expect([403, 404]).toContain(patch.status);
    const scored = await request(app).post("/api/evaluations").set("Cookie", w.cookie.sara).send({ applicationId: w.appA, score: 5, note: "idor" });
    expect([403, 404]).toContain(scored.status);
    expect(await snapshot()).toBe(before);
  }, LONG);
});

describe("one candidate and another candidate's things", () => {
  test("Priya can't read, withdraw or decline Rohan's application, open his resume or touch his notices", async () => {
    const before = await snapshot();
    const outcomes = await probeAll("Priya (candidate)", w.cookie.priya, [
      `/api/applications/${w.appRohan}`,
      `/api/applications/${w.appRohan}/withdraw`,
      `/api/applications/${w.appRohan}/decline`,
      `/api/applications/${w.appRohan}/stage`,
      `/api/applications/${w.appRohan}/evaluations`,
      `/api/applications/${w.appRohan}/candidate`,
      `/api/files/${w.resumeRohan}`,
      `/api/files/${w.resumeRohan}?download=1`,
      `/api/notifications/${w.noticeRohan}/read`,
      // …and nothing that belongs to staff.
      `/api/jobs/${w.jobA}/applications`,
      `/api/jobs/${w.jobA}/exam-results`,
      `/api/admin/recruiters/u-rec-1`,
      `/api/admin/jobs/${w.jobA}`,
      `/api/templates/${w.templateB}`,
      `/api/analytics/jobs/${w.jobA}`,
      ...superPaths,
    ]);
    expectAllRefused(outcomes);
    // Ids in the body: "mark these unread" works only on her own notices.
    await request(app).post("/api/notifications/unread").set("Cookie", w.cookie.priya).send({ ids: [w.noticeRohan, w.noticeB] });
    expect(await snapshot()).toBe(before);
  }, LONG);
});

describe("the super-admin governs companies and never reads candidates", () => {
  test("no board, application, evaluation, exam result, resume or company template", async () => {
    const before = await snapshot();
    const outcomes = await probeAll("the super-admin", w.cookie.superadmin, [
      `/api/jobs/${w.jobA}/applications`,
      `/api/jobs/${w.jobA}/applications/search?q=react`,
      `/api/jobs/${w.jobA}/exam-results`,
      `/api/jobs/${w.jobA}/exam-imports`,
      `/api/applications/${w.appA}`,
      `/api/applications/${w.appA}/stage`,
      `/api/applications/${w.appA}/evaluations`,
      `/api/applications/${w.appA}/similar-resumes`,
      `/api/applications/${w.appA}/candidate`,
      `/api/analytics/jobs/${w.jobA}`,
      `/api/admin/jobs/${w.jobA}`,
      `/api/admin/recruiters/u-rec-1`,
      `/api/files/${w.resumeRohan}`,
      `/api/templates/${w.templateB}`,
      `/api/notifications/${w.noticeB}/read`,
    ]);
    expectAllRefused(outcomes);
    expect(await snapshot()).toBe(before);
  }, LONG);
});

describe("ids and privileges sent in the body or the query are ignored", () => {
  test("a list can't be widened to another company or another recruiter", async () => {
    const mine = await request(app).get("/api/jobs/mine?companyId=co-2&recruiterId=u-rec-5&all=true&limit=99999").set("Cookie", w.cookie.amit);
    expect(mine.status).toBe(200);
    const mineIds = (mine.body as { id: string }[]).map((j) => j.id);
    expect(mineIds).toContain(w.jobA);
    expect(mineIds).not.toContain(w.jobB);
    const owners = await prisma.job.findMany({ where: { id: { in: mineIds } }, select: { postedByRecruiterId: true, companyId: true } });
    expect(owners.every((j) => j.postedByRecruiterId === "u-rec-1" && j.companyId === "co-1")).toBe(true);

    for (const path of ["/api/admin/jobs", "/api/admin/users", "/api/admin/recruiters", "/api/admin/recruiter-requests", "/api/audit", "/api/templates"]) {
      const res = await request(app).get(`${path}?companyId=co-2&company=co-2&all=true`).set("Cookie", w.cookie.neha);
      expect(res.status, path).toBe(200);
      const text = JSON.stringify(res.body);
      // Nothing of Threadline: not its draft, its people, its template or its id.
      for (const secret of [w.jobB, "Threadline draft", "sanjay@threadline.in", "Threadline only", '"companyId":"co-2"']) {
        expect(text.includes(secret), `${path} leaked ${secret}`).toBe(false);
      }
    }
  }, LONG);

  test("a job's owner can't move it to another company or hand it to another company's recruiter", async () => {
    const res = await request(app)
      .patch(`/api/jobs/${w.jobA}`)
      .set("Cookie", w.cookie.amit)
      .send({ input: { title: "Amit's own", companyId: "co-2", postedByRecruiterId: "u-rec-5", id: w.jobB }, stageMoves: {}, companyId: "co-2" });
    expect(res.status).not.toBe(500);
    const job = await prisma.job.findUniqueOrThrow({ where: { id: w.jobA } });
    expect([job.companyId, job.postedByRecruiterId]).toEqual(["co-1", "u-rec-1"]);
  }, LONG);

  test("a candidate can't make themselves staff through their profile", async () => {
    const current = await request(app).get("/api/me/profile").set("Cookie", w.cookie.priya);
    expect(current.status).toBe(200);
    const res = await request(app)
      .patch("/api/me/profile")
      .set("Cookie", w.cookie.priya)
      .send({ skills: ["React"], role: "admin", companyId: "co-1", status: "active", userId: "u-cand-2", emailVerifiedAt: null, tokenVersion: 0 });
    expect(res.status).not.toBe(500);
    const priya = await prisma.user.findUniqueOrThrow({ where: { id: "u-cand-1" } });
    expect([priya.role, priya.companyId, priya.status]).toEqual(["candidate", null, "active"]);
  }, LONG);

  test("an admin can't hand their recruiter's jobs to another company's recruiter", async () => {
    const before = await snapshot();
    const disable = await request(app)
      .patch("/api/admin/users/u-rec-2/status")
      .set("Cookie", w.cookie.neha)
      .send({ status: "disabled", reassignToId: "u-rec-5" });
    expect([400, 403, 404, 409]).toContain(disable.status);
    const remove = await request(app).delete("/api/admin/recruiters/u-rec-2?reassignTo=u-rec-5").set("Cookie", w.cookie.neha);
    expect([400, 403, 404, 409]).toContain(remove.status);
    expect(await snapshot()).toBe(before);
  }, LONG);

  test("an evaluation can't be written on another company's applicant by naming it in the body", async () => {
    const before = await snapshot();
    const res = await request(app).post("/api/evaluations").set("Cookie", w.cookie.amit).send({ applicationId: w.appB, score: 9, note: "idor" });
    expect([403, 404]).toContain(res.status);
    expect(await snapshot()).toBe(before);
  }, LONG);
});
