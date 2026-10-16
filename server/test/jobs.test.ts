// B10 — jobs and their pipelines:
//   /api/jobs (public board, detail, mine, create, edit, close request) and
//   /api/admin/jobs (list, overview, final close).
// Ported from the scenarios of client/src/lib/api/jobs.test.ts, plus what only
// the server can prove: who may read and change a job, the company scope, the
// pages of the board, the closing lock, one close at a time, the audit rows.
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import request from "supertest";
import { buildPipeline, normalizeOrder, sorted, FINAL_STAGE_ID } from "@shared/pipeline.js";
import type { Job, PipelineStage } from "@shared/types/index.js";
import { JOBS_PAGE_SIZE } from "@shared/validation/jobs.js";
import { createApp } from "../src/app.js";
import { clearRateLimits, loginAs, sessionCookieOf } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { mkApplication, mkExamJob, mkJob } from "./helpers/factory.js";

const app = createApp();
const T = DB_TIMEOUT;
let neha: string; // admin of co-1 (HireLens Labs)
let ritu: string; // admin of co-2 (Threadline Apparel)
let amit: string; // recruiter of co-1 (u-rec-1)
let sara: string; // recruiter of co-1 (u-rec-2)
let priya: string; // candidate
let rhea: string; // the super-admin

beforeAll(async () => {
  await resetAndSeed();
  await clearRateLimits();
  neha = await loginAs(app, "neha@hirelens.com");
  ritu = await loginAs(app, "ritu@threadline.in");
  amit = await loginAs(app, "amit@hirelens.com");
  sara = await loginAs(app, "sara@hirelens.com");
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

const STAGES_B = ["Applied", "Technical Interview", "Coding Round", "HR Interview", "Selected"];
const jobBody = (title: string, stages = ["Applied", "Exam", "Selected"], over: object = {}) => ({
  title,
  company: "Somebody Else Ltd",
  description: "A role described in more than forty characters, for the tests.",
  responsibilities: [],
  requirements: ["TypeScript", "React"],
  location: "Remote (India)",
  type: "full-time",
  salaryMin: null,
  salaryMax: null,
  vacancies: 2,
  pipeline: buildPipeline(stages),
  status: "published",
  ...over,
});
async function create(title: string, stages?: string[], over: object = {}, cookie = amit): Promise<Job> {
  const res = await post("/api/jobs", cookie, jobBody(title, stages, over));
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as Job;
}
const stageId = (job: Job, name: string) => job.pipeline.find((s) => s.name === name)!.id;
const edit = (id: string, input: object, stageMoves: object = {}, cookie = amit) => patch(`/api/jobs/${id}`, cookie, { input, stageMoves });
const notesOf = (userId: string, jobId: string) =>
  prisma.notification.findMany({ where: { userId, jobId }, orderBy: { createdAt: "desc" } });
const audits = (action: string, targetId: string) => prisma.auditLog.findMany({ where: { action, targetId } });
const message = (res: request.Response) => (res.body as { error: { message: string } }).error.message;
/** Put an application straight into a stage of its job. */
const place = (appId: string, stage: string) => prisma.application.update({ where: { id: appId }, data: { stageId: stage } });

// ============================================================ public board ===
describe("GET /api/jobs — the public board", () => {
  test("normal: only published jobs of active companies, newest first, one page at a time", async () => {
    const res = await get("/api/jobs");
    expect(res.status).toBe(200);
    const body = res.body as { items: Job[]; total: number; page: number; pageSize: number; suggestion: string | null };
    expect(body.page).toBe(1);
    expect(body.pageSize).toBe(JOBS_PAGE_SIZE);
    expect(body.total).toBe(body.items.length);
    expect(body.items.every((j) => j.status === "published")).toBe(true);
    // job-6 is a draft, job-4 is closing, job-7 is closed.
    for (const hidden of ["job-4", "job-6", "job-7"]) expect(body.items.some((j) => j.id === hidden)).toBe(false);
    const times = body.items.map((j) => +new Date(j.createdAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    // A page past the end is empty, with the same total.
    const far = (await get("/api/jobs?page=9")).body as { items: Job[]; total: number };
    expect(far.items).toEqual([]);
    expect(far.total).toBe(body.total);
  }, T);

  test("normal: search, location and type filter on the server; a typo gets a suggestion", async () => {
    const react = (await get("/api/jobs?q=react")).body as { items: Job[] };
    expect(react.items.some((j) => j.id === "job-2")).toBe(true);
    const interns = (await get("/api/jobs?type=internship")).body as { items: Job[] };
    expect(interns.items.length).toBeGreaterThan(0);
    expect(interns.items.every((j) => j.type === "internship")).toBe(true);
    const there = (await get("/api/jobs?location=bengaluru")).body as { items: Job[] };
    expect(there.items.every((j) => j.location.toLowerCase().includes("bengaluru"))).toBe(true);
    const typo = (await get("/api/jobs?q=enginer")).body as { items: Job[]; suggestion: string | null };
    expect(typo.items).toEqual([]);
    expect(typo.suggestion).toBe("engineer");
    expect((await get("/api/jobs?page=0")).status).toBe(400);
  }, T);

  test("edge: a disabled company's jobs leave the board and its job pages", async () => {
    await prisma.company.update({ where: { id: "co-2" }, data: { status: "disabled", disabledAt: new Date() } });
    try {
      const body = (await get("/api/jobs")).body as { items: Job[] };
      expect(body.items.some((j) => j.companyId === "co-2")).toBe(false);
      expect((await get("/api/jobs/job-9")).status).toBe(404);
      expect((await get("/api/jobs/locations")).status).toBe(200);
    } finally {
      await prisma.company.update({ where: { id: "co-2" }, data: { status: "active", disabledAt: null } });
    }
    expect((await get("/api/jobs/job-9")).status).toBe(200);
  }, T);

  test("normal: locations are the distinct ones of the public jobs", async () => {
    const res = await get("/api/jobs/locations");
    const list = res.body as string[];
    expect(new Set(list).size).toBe(list.length);
    expect(list).toEqual([...list].sort());
  }, T);
});

// ============================================================== job detail ===
describe("GET /api/jobs/:id", () => {
  test("normal: anyone reads a published, closing or closed job", async () => {
    for (const id of ["job-1", "job-4", "job-7"]) expect((await get(`/api/jobs/${id}`)).status).toBe(200);
    expect((await get("/api/jobs/job-1", priya)).status).toBe(200);
    expect(((await get("/api/jobs/job-1")).body as Job).company).toBe("HireLens Labs");
  }, T);

  test("RBAC: a draft is for its owner and its company's admin — everyone else gets the 404 of a missing job", async () => {
    expect((await get("/api/jobs/job-6", amit)).status).toBe(200);
    expect((await get("/api/jobs/job-6", neha)).status).toBe(200);
    for (const cookie of [undefined, priya, sara, ritu, rhea]) {
      const res = await get("/api/jobs/job-6", cookie);
      expect(res.status).toBe(404);
      expect(message(res)).toBe(message(await get("/api/jobs/job-nope")));
    }
  }, T);

  test("privacy (audit GB-016): who owns a job and its internal timestamps reach only its own company", async () => {
    const hidden = ["postedByRecruiterId", "closeRequestedAt", "capacityNotifiedAt"];
    for (const cookie of [undefined, priya, ritu]) {
      const one = (await get("/api/jobs/job-1", cookie)).body as Record<string, unknown>;
      for (const key of hidden) expect(key in one).toBe(false);
    }
    for (const job of ((await get("/api/jobs")).body as { items: Record<string, unknown>[] }).items) {
      for (const key of hidden) expect(key in job).toBe(false);
    }
    expect(((await get("/api/jobs/job-1", amit)).body as Job).postedByRecruiterId).toBe("u-rec-1");
    expect(((await get("/api/jobs/job-1", neha)).body as Job).postedByRecruiterId).toBe("u-rec-1");
  }, T);

  test("normal: a recruiter's own list has every status and nobody else's jobs", async () => {
    const mine = (await get("/api/jobs/mine", amit)).body as Job[];
    expect(mine.every((j) => j.postedByRecruiterId === "u-rec-1")).toBe(true);
    expect(mine.some((j) => j.status === "draft")).toBe(true);
    expect((await get("/api/jobs/mine")).status).toBe(401);
    expect((await get("/api/jobs/mine", priya)).status).toBe(403);
  }, T);
});

// =================================================================== create ===
describe("POST /api/jobs", () => {
  test("normal: the job belongs to the recruiter's company — the form's company is ignored — and is audited", async () => {
    const job = await create("Job A");
    expect(job.companyId).toBe("co-1");
    expect(job.company).toBe("HireLens Labs");
    expect(job.postedByRecruiterId).toBe("u-rec-1");
    expect(sorted(job.pipeline).map((s) => s.name)).toEqual(["Applied", "Exam", "Selected"]);
    expect(await audits("job.published", job.id)).toHaveLength(1);
    expect(((await get("/api/jobs?q=Job A")).body as { items: Job[] }).items.some((j) => j.id === job.id)).toBe(true);
  }, T);

  test("normal: each job keeps its own pipeline", async () => {
    const a = await create("Own A");
    const b = await create("Own B", STAGES_B, { vacancies: 5 });
    const next = normalizeOrder([...sorted(a.pipeline).slice(0, 2), { id: "stg-new1", name: "Interview", order: 0 }, sorted(a.pipeline)[2]!]);
    expect((await edit(a.id, { pipeline: next })).status).toBe(200);
    expect(((await get(`/api/jobs/${a.id}`)).body as Job).pipeline.map((s) => s.name)).toEqual(["Applied", "Exam", "Interview", "Selected"]);
    expect(((await get(`/api/jobs/${b.id}`)).body as Job).pipeline).toEqual(b.pipeline);
  }, T);

  test("RBAC: only a recruiter of an active company posts a job", async () => {
    expect((await post("/api/jobs", undefined, jobBody("X job"))).status).toBe(401);
    expect((await post("/api/jobs", priya, jobBody("X job"))).status).toBe(403);
    expect((await post("/api/jobs", rhea, jobBody("X job"))).status).toBe(403);
    const admin = await post("/api/jobs", neha, jobBody("X job"));
    expect(admin.status).toBe(403);
    expect(message(admin)).toBe("Only recruiters post jobs.");
  }, T);

  test("edge: an invalid pipeline and an unfinished published job are refused with the form's message", async () => {
    const bad = await post("/api/jobs", amit, jobBody("Bad", ["Applied"]));
    expect(bad.status).toBe(400);
    expect(message(bad)).toMatch(/pipeline isn't valid/);
    const twin = buildPipeline(["Applied", "Round", "Selected"]);
    twin[1]!.id = "applied";
    expect((await post("/api/jobs", amit, jobBody("Twin ids", undefined, { pipeline: twin }))).status).toBe(400);
    const short = await post("/api/jobs", amit, jobBody("Short", undefined, { description: "Too short." }));
    expect(short.status).toBe(400);
    expect(message(short)).toBe("Describe the role in at least 40 characters.");
    expect((await post("/api/jobs", amit, jobBody("Zero", undefined, { vacancies: 0 }))).status).toBe(400);
  }, T);

  test("normal: a draft needs only a title, stays off the board, and is published by its owner later", async () => {
    const draft = await create("Draft role", undefined, { status: "draft", description: "", location: "", requirements: [] });
    expect(draft.status).toBe("draft");
    expect(await audits("job.published", draft.id)).toHaveLength(0);
    expect(((await get("/api/jobs?q=Draft role")).body as { items: Job[] }).items).toEqual([]);
    // Publishing an unfinished draft is refused, and it stays a draft.
    const early = await edit(draft.id, { status: "published" });
    expect(early.status).toBe(400);
    expect(((await get(`/api/jobs/${draft.id}`, amit)).body as Job).status).toBe("draft");
    const done = await edit(draft.id, {
      status: "published",
      description: "A role described in more than forty characters, for the tests.",
      location: "Surat",
    });
    expect(done.status).toBe(200);
    expect((done.body as Job).status).toBe("published");
    expect(await audits("job.published", draft.id)).toHaveLength(1);
    expect(((await get("/api/jobs?q=Draft role")).body as { items: Job[] }).items).toHaveLength(1);
  }, T);
});

// ===================================================================== edit ===
describe("PATCH /api/jobs/:id", () => {
  test("RBAC: only the owner recruiter edits — a colleague and the admin get 403, another company 404", async () => {
    const job = await create("Owned");
    for (const cookie of [sara, neha]) {
      const res = await edit(job.id, { title: "Hijacked" }, {}, cookie);
      expect(res.status).toBe(403);
      expect(message(res)).toBe("Only the job's owner can edit it.");
    }
    expect((await edit(job.id, { title: "Hijacked" }, {}, ritu)).status).toBe(404);
    expect((await edit(job.id, { title: "Hijacked" }, {}, priya)).status).toBe(403);
    expect((await edit(job.id, { title: "Hijacked" }, {}, "")).status).toBe(401);
    expect(((await get(`/api/jobs/${job.id}`)).body as Job).title).toBe("Owned");
  }, T);

  test("normal: rename and reorder keep every application in its stage", async () => {
    const b = await create("Reorder", STAGES_B, { vacancies: 5 });
    const { application } = await mkApplication(b.id);
    const tech = stageId(b, "Technical Interview");
    await place(application.id, tech);
    const [applied, t, coding, hr, final] = sorted(b.pipeline) as [PipelineStage, PipelineStage, PipelineStage, PipelineStage, PipelineStage];
    const next = normalizeOrder([applied, coding, { ...t, name: "Tech Round" }, hr, final]);
    const res = await edit(b.id, { pipeline: next });
    expect(res.status).toBe(200);
    expect((res.body as Job).pipeline.map((s) => s.name)).toEqual(["Applied", "Coding Round", "Tech Round", "HR Interview", "Selected"]);
    expect((await prisma.application.findUniqueOrThrow({ where: { id: application.id } })).stageId).toBe(tech);
  }, T);

  test("normal: removing an occupied stage needs a destination, then moves and notifies", async () => {
    const b = await create("Remove stage", STAGES_B, { vacancies: 5 });
    const { application, candidate } = await mkApplication(b.id);
    const tech = stageId(b, "Technical Interview");
    await place(application.id, tech);
    const next = normalizeOrder(sorted(b.pipeline).filter((s) => s.id !== tech));

    const none = await edit(b.id, { pipeline: next });
    expect(none.status).toBe(409);
    expect(message(none)).toMatch(/still has 1 candidate/);
    // The failed save changed nothing.
    expect(((await get(`/api/jobs/${b.id}`)).body as Job).pipeline).toHaveLength(5);
    // The final stage and a stage that isn't in the new pipeline are not destinations.
    expect((await edit(b.id, { pipeline: next }, { [tech]: FINAL_STAGE_ID })).status).toBe(409);
    expect((await edit(b.id, { pipeline: next }, { [tech]: tech })).status).toBe(409);

    const coding = stageId(b, "Coding Round");
    const ok = await edit(b.id, { pipeline: next }, { [tech]: coding });
    expect(ok.status).toBe(200);
    expect((ok.body as Job).pipeline).toHaveLength(4);
    expect((await prisma.application.findUniqueOrThrow({ where: { id: application.id } })).stageId).toBe(coding);
    const events = await prisma.stageEvent.findMany({ where: { applicationId: application.id } });
    expect(events.at(-1)!.label).toContain("was removed");
    const notes = await notesOf(candidate.id, b.id);
    expect(notes[0]!.message).toContain("moved to Coding Round");
    expect(notes[0]!.href).toBe(`/app/applications/${application.id}`);
  }, T);

  test("normal: removing an empty stage just works", async () => {
    const b = await create("Empty stage", STAGES_B);
    const res = await edit(b.id, { pipeline: normalizeOrder(sorted(b.pipeline).filter((s) => s.name !== "HR Interview")) });
    expect(res.status).toBe(200);
    expect((res.body as Job).pipeline).toHaveLength(4);
  }, T);

  test("edge: an exam stage with imported results can't be removed or made a normal stage", async () => {
    const { job } = await mkExamJob();
    const full = ((await get(`/api/jobs/${job.id}`)).body as Job).pipeline;
    const without = normalizeOrder(sorted(full).filter((s) => s.id !== "exam"));
    const gone = await edit(job.id, { pipeline: without });
    expect(gone.status).toBe(409);
    expect(message(gone)).toMatch(/can't be removed/);
    const normal = sorted(full).map((s) => (s.id === "exam" ? { id: s.id, name: s.name, order: s.order } : s));
    const plain = await edit(job.id, { pipeline: normal });
    expect(plain.status).toBe(409);
    expect(message(plain)).toMatch(/changed to a normal stage/);
  }, T);

  test("edge: a closed job can't be edited, and a job waiting for its close is locked until the request is withdrawn", async () => {
    const closed = await edit("job-7", { title: "Reopened?" }, {}, sara);
    expect(closed.status).toBe(409);
    expect(message(closed)).toMatch(/closed/);

    const job = await create("Lock me");
    expect((await patch(`/api/jobs/${job.id}/close-request`, amit)).status).toBe(200);
    const locked = await edit(job.id, { vacancies: 9 });
    expect(locked.status).toBe(409);
    expect(message(locked)).toMatch(/waiting for its close/);
    expect((await del(`/api/jobs/${job.id}/close-request`, amit)).status).toBe(200);
    expect((await edit(job.id, { vacancies: 9 })).status).toBe(200);
  }, T);

  test("normal: vacancies — raising above the confirmed count resets the notice, lowering below it notifies once", async () => {
    // job-5 seed: 3 of 3, already notified.
    const raised = await edit("job-5", { vacancies: 4 });
    expect(raised.status).toBe(200);
    expect((raised.body as Job).capacityNotifiedAt).toBeNull();
    expect((raised.body as Job).status).toBe("published");

    // job-2 seed: 4 confirmed for 5 vacancies.
    const lowered = await edit("job-2", { vacancies: 3 });
    expect((lowered.body as Job).status).toBe("published");
    expect((lowered.body as Job).capacityNotifiedAt).toBeTruthy();
    const owner = (await notesOf("u-rec-1", "job-2")).filter((n) => n.kind === "capacity_reached");
    expect(owner[0]!.message).toContain("4 of 3");
    expect((await notesOf("u-admin-1", "job-2")).some((n) => n.kind === "capacity_reached")).toBe(true);
    // Another company's admin never hears about it.
    expect(await notesOf("u-admin-2", "job-2")).toHaveLength(0);
    // Saving again while still over capacity sends nothing new.
    await edit("job-2", { vacancies: 2 });
    expect((await notesOf("u-rec-1", "job-2")).filter((n) => n.kind === "capacity_reached")).toHaveLength(owner.length);
  }, T);
});

// ==================================================================== close ===
describe("closing is manual and two-step", () => {
  test("normal: the owner's request hides the job and tells the company's admin; the owner can withdraw it", async () => {
    const a = await create("Close me");
    const closing = await patch(`/api/jobs/${a.id}/close-request`, amit);
    expect((closing.body as Job).status).toBe("closing");
    expect(((await get("/api/jobs?q=Close me")).body as { items: Job[] }).items).toEqual([]);
    expect((await notesOf("u-admin-1", a.id))[0]!.kind).toBe("close_requested");
    expect(await notesOf("u-admin-2", a.id)).toHaveLength(0);
    expect(await audits("job.close-requested", a.id)).toHaveLength(1);
    // Asking twice changes nothing.
    expect((await patch(`/api/jobs/${a.id}/close-request`, amit)).status).toBe(409);

    const reopened = await del(`/api/jobs/${a.id}/close-request`, amit);
    expect((reopened.body as Job).status).toBe("published");
    expect((reopened.body as Job).closeRequestedAt).toBeNull();
    expect((await notesOf("u-admin-1", a.id))[0]!.kind).toBe("close_cancelled");
    expect(await audits("job.close-withdrawn", a.id)).toHaveLength(1);
    expect((await del(`/api/jobs/${a.id}/close-request`, amit)).status).toBe(409);
  }, T);

  test("RBAC: only the owner asks for the close; only the company's own admin finalizes it", async () => {
    const a = await create("Whose close");
    const colleague = await patch(`/api/jobs/${a.id}/close-request`, sara);
    expect(colleague.status).toBe(403);
    expect(message(colleague)).toMatch(/owner/);
    expect((await patch(`/api/jobs/${a.id}/close-request`, neha)).status).toBe(403);
    expect((await patch(`/api/jobs/${a.id}/close-request`, ritu)).status).toBe(404);

    expect((await patch(`/api/admin/jobs/${a.id}/close`, amit)).status).toBe(403);
    expect((await patch(`/api/admin/jobs/${a.id}/close`, rhea)).status).toBe(403);
    const other = await patch(`/api/admin/jobs/${a.id}/close`, ritu);
    expect(other.status).toBe(404);
    expect(((await get(`/api/jobs/${a.id}`)).body as Job).status).toBe("published");
    const draft = await patch("/api/admin/jobs/job-6/close", neha);
    expect(draft.status).toBe(409);
  }, T);

  test("normal: the final close rejects open applicants, tells them and the owner, and can't happen twice", async () => {
    const a = await create("Final close"); // vacancies 2
    const x = await mkApplication(a.id);
    const y = await mkApplication(a.id);
    const z = await mkApplication(a.id);
    await place(x.application.id, FINAL_STAGE_ID);
    await patch(`/api/jobs/${a.id}/close-request`, amit);

    const closed = await patch(`/api/admin/jobs/${a.id}/close`, neha);
    expect(closed.status).toBe(200);
    expect((closed.body as Job).status).toBe("closed");
    expect((closed.body as Job).closedAt).toBeTruthy();
    expect((await prisma.application.findUniqueOrThrow({ where: { id: x.application.id } })).stageId).toBe(FINAL_STAGE_ID);
    for (const who of [y, z]) {
      const row = await prisma.application.findUniqueOrThrow({ where: { id: who.application.id } });
      expect([row.outcome, row.stageId, row.rejectionReason]).toEqual(["rejected", null, "This position has been closed."]);
      expect((await notesOf(who.candidate.id, a.id))[0]!.kind).toBe("job_closed");
    }
    expect(await notesOf(x.candidate.id, a.id)).toHaveLength(0);
    const owner = (await notesOf("u-rec-1", a.id))[0]!;
    expect(owner.kind).toBe("job_closed");
    expect(owner.message).toContain("1 confirmed, 2 applicants notified");
    // Counts only in the audit log — never a candidate's name.
    const [row] = await audits("job.closed", a.id);
    expect(row!.summary).toContain("1 confirmed, 2 applicants rejected");
    expect(row!.summary).not.toContain(x.candidate.name);

    const again = await patch(`/api/admin/jobs/${a.id}/close`, neha);
    expect(again.status).toBe(409);
    expect(await prisma.notification.count({ where: { userId: y.candidate.id, jobId: a.id } })).toBe(1);
  }, T);

  test("normal: an admin may close a published job directly, without a request", async () => {
    const a = await create("Direct close");
    const res = await patch(`/api/admin/jobs/${a.id}/close`, neha);
    expect((res.body as Job).status).toBe("closed");
  }, T);

  test("edge: over capacity the admin must choose, then exactly the vacancies are kept", async () => {
    // Seed job-4: 3 confirmed for 2 vacancies, awaiting close.
    const none = await patch("/api/admin/jobs/job-4/close", neha);
    expect(none.status).toBe(400);
    expect(message(none)).toMatch(/choose who to keep/);
    const one = await patch("/api/admin/jobs/job-4/close", neha, { choice: { mode: "select", keepIds: ["app-17"] } });
    expect(message(one)).toMatch(/exactly 2/);
    const stranger = await patch("/api/admin/jobs/job-4/close", neha, { choice: { mode: "select", keepIds: ["app-17", "app-15"] } });
    expect(stranger.status).toBe(400);
    expect(((await get("/api/jobs/job-4")).body as Job).status).toBe("closing");

    const ok = await patch("/api/admin/jobs/job-4/close", neha, { choice: { mode: "select", keepIds: ["app-17", "app-29"] } });
    expect(ok.status).toBe(200);
    const byId = async (id: string) => prisma.application.findUniqueOrThrow({ where: { id } });
    expect((await byId("app-17")).stageId).toBe(FINAL_STAGE_ID);
    expect((await byId("app-29")).stageId).toBe(FINAL_STAGE_ID);
    expect([(await byId("app-30")).outcome, (await byId("app-30")).rejectionReason]).toEqual(["rejected", "The position has been filled."]);
    expect((await byId("app-15")).rejectionReason).toBe("This position has been closed.");
  }, T);

  test("normal: over capacity the admin can keep everyone", async () => {
    const job = await mkJob({ vacancies: 1, status: "closing", closeRequestedAt: new Date() });
    const kept = [await mkApplication(job.id, { stageId: "final" }), await mkApplication(job.id, { stageId: "final" })];
    const open = await mkApplication(job.id);
    const res = await patch(`/api/admin/jobs/${job.id}/close`, neha, { choice: { mode: "keep-all" } });
    expect(res.status).toBe(200);
    for (const k of kept) expect((await prisma.application.findUniqueOrThrow({ where: { id: k.application.id } })).stageId).toBe("final");
    expect((await prisma.application.findUniqueOrThrow({ where: { id: open.application.id } })).outcome).toBe("rejected");
  }, T);
});

// ============================================================== admin views ===
describe("/api/admin/jobs", () => {
  test("normal: the company's jobs with owner, applicants and capacity — pending closes first", async () => {
    const job = await mkJob({ vacancies: 2, status: "closing", closeRequestedAt: new Date(), title: "Waiting Role", postedByRecruiterId: "u-rec-2" });
    for (let i = 0; i < 3; i++) await mkApplication(job.id, { stageId: "final" });
    await mkApplication(job.id);
    const rows = (await get("/api/admin/jobs", neha)).body as (Job & { ownerName: string; applicants: number; capacity: object })[];
    expect(rows[0]!.status).toBe("closing");
    expect(rows.every((j) => j.companyId === "co-1")).toBe(true);
    const row = rows.find((j) => j.id === job.id)!;
    expect(row.capacity).toMatchObject({ confirmed: 3, vacancies: 2, exceeded: true });
    expect(row.ownerName).toBe("Sara Iyer");
    expect(row.applicants).toBe(4);

    const drafts = (await get("/api/admin/jobs?status=draft", neha)).body as Job[];
    expect(drafts.length).toBeGreaterThan(0);
    expect(drafts.every((j) => j.status === "draft")).toBe(true);
    const saras = (await get("/api/admin/jobs?ownerId=u-rec-2", neha)).body as Job[];
    expect(saras.every((j) => j.postedByRecruiterId === "u-rec-2")).toBe(true);
    const found = (await get("/api/admin/jobs?q=waiting", neha)).body as Job[];
    expect(found.map((j) => j.id)).toEqual([job.id]);
  }, T);

  test("RBAC: another company's admin sees only their own jobs; another company's job is a 404", async () => {
    const theirs = (await get("/api/admin/jobs", ritu)).body as Job[];
    expect(theirs.length).toBeGreaterThan(0);
    expect(theirs.every((j) => j.companyId === "co-2")).toBe(true);
    expect((await get("/api/admin/jobs/job-1", ritu)).status).toBe(404);
    expect((await get("/api/admin/jobs/job-1", neha)).status).toBe(200);
    for (const cookie of [amit, priya, rhea]) expect((await get("/api/admin/jobs", cookie)).status).toBe(403);
    expect((await get("/api/admin/jobs")).status).toBe(401);
  }, T);
});

// ====================================== database CHECKs answered as 400s ===
// Job_salary_check and PipelineStage_id_check: a request the database would
// refuse must be a 400 with a message, never the bare 500 (audit GB-002, GB-004).
describe("what the database would refuse is a 400 with a message", () => {
  const RANGE = "The maximum must be at least the minimum.";
  const count = () => prisma.job.count({ where: { postedByRecruiterId: "u-rec-1" } });

  test("a draft whose maximum salary is below its minimum is refused, nothing is saved", async () => {
    const before = await count();
    const res = await post("/api/jobs", amit, jobBody("Bad range draft", undefined, { status: "draft", salaryMin: 900000, salaryMax: 100000 }));
    expect(res.status).toBe(400);
    expect(message(res)).toBe(RANGE);
    expect(await count()).toBe(before);
  }, T);

  test("publishing with the same range gives the same answer", async () => {
    const res = await post("/api/jobs", amit, jobBody("Bad range published", undefined, { salaryMin: 900000, salaryMax: 100000 }));
    expect(res.status).toBe(400);
    expect(message(res)).toBe(RANGE);
  }, T);

  test("equal, one-sided and empty ranges are fine", async () => {
    for (const range of [{ salaryMin: 500000, salaryMax: 500000 }, { salaryMin: 500000, salaryMax: null }, { salaryMin: null, salaryMax: 500000 }, { salaryMin: null, salaryMax: null }]) {
      const res = await post("/api/jobs", amit, jobBody("Ranges fine", undefined, { status: "draft", ...range }));
      expect(res.status, JSON.stringify(range)).toBe(201);
    }
  }, T);

  test("editing a draft: a new maximum below the minimum, or a new minimum above the saved maximum, is refused and the job is unchanged", async () => {
    const draft = await create("Edit range draft", undefined, { status: "draft", salaryMin: 400000, salaryMax: 800000 });
    const lowMax = await edit(draft.id, { salaryMax: 100000 });
    expect(lowMax.status).toBe(400);
    expect(message(lowMax)).toBe(RANGE);
    const highMin = await edit(draft.id, { salaryMin: 900000 });
    expect(highMin.status).toBe(400);
    expect(message(highMin)).toBe(RANGE);
    const both = await edit(draft.id, { salaryMin: 100000, salaryMax: 200000 });
    expect(both.status).toBe(200);
    const row = await prisma.job.findUniqueOrThrow({ where: { id: draft.id } });
    expect([row.salaryMin, row.salaryMax]).toEqual([100000, 200000]);
    const refused = await edit(draft.id, { salaryMin: 300000 });
    expect(refused.status).toBe(400);
    const after = await prisma.job.findUniqueOrThrow({ where: { id: draft.id } });
    expect([after.salaryMin, after.salaryMax]).toEqual([100000, 200000]);
  }, T);

  test("a stage whose id is rejected, withdrawn or declined is refused on create and on edit", async () => {
    for (const reserved of ["rejected", "withdrawn", "declined"]) {
      const pipeline = buildPipeline(["Applied", "Interview", "Selected"]).map((s) => (s.name === "Interview" ? { ...s, id: reserved } : s));
      const res = await post("/api/jobs", amit, jobBody(`Reserved ${reserved}`, undefined, { status: "draft", pipeline }));
      expect(res.status, reserved).toBe(400);
      expect(message(res)).toMatch(/pipeline isn't valid/);
    }
    const job = await create("Reserved on edit", undefined, { status: "draft" });
    const pipeline = job.pipeline.map((s, i) => (i === 1 ? { ...s, id: "rejected" } : s));
    const res = await edit(job.id, { pipeline });
    expect(res.status).toBe(400);
    const unchanged = await prisma.pipelineStage.count({ where: { jobId: job.id, id: "rejected" } });
    expect(unchanged).toBe(0);
  }, T);
});
