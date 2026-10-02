// Every table, normal + edge scenarios — part 2: the hiring tables.
//   Job · PipelineStage · Application · StageEvent · Evaluation · ExamImport · ExamResult
import { beforeAll, describe, expect, test } from "bun:test";
import { DB_TIMEOUT, resetAndSeed } from "./helpers/db.js";
import { mkApplication, mkExamImport, mkExamJob, mkJob, mkResume, mkUser, newId, prisma, refused } from "./helpers/factory.js";

beforeAll(resetAndSeed, DB_TIMEOUT);

const T = 30_000;

// ====================================================================== Job ===
describe("Job", () => {
  test("normal: a draft needs only a title → published → closing → withdrawn → closing → closed", async () => {
    const id = newId("job");
    const draft = await prisma.job.create({
      data: { id, companyId: "co-1", title: "Draft role", type: "full_time", vacancies: 1, status: "draft", postedByRecruiterId: "u-rec-1" },
    });
    expect([draft.description, draft.location, draft.responsibilities, draft.salaryMin, draft.closedAt]).toEqual(["", "", [], null, null]);

    await prisma.job.update({ where: { id }, data: { status: "published", description: "A real description of the role." } });
    await prisma.job.update({ where: { id }, data: { status: "closing", closeRequestedAt: new Date() } });
    await prisma.job.update({ where: { id }, data: { status: "published", closeRequestedAt: null } }); // request withdrawn
    await prisma.job.update({ where: { id }, data: { status: "closing", closeRequestedAt: new Date() } });
    const closed = await prisma.job.update({ where: { id }, data: { status: "closed", closedAt: new Date(), closeRequestedAt: null } });
    expect([closed.status, closed.closeRequestedAt]).toEqual(["closed", null]);
    expect(closed.closedAt).not.toBeNull();
  }, T);

  test("normal: an admin closes a published job directly; capacity notice date set and cleared; owner reassigned", async () => {
    const job = await mkJob();
    await prisma.job.update({ where: { id: job.id }, data: { capacityNotifiedAt: new Date() } });
    await prisma.job.update({ where: { id: job.id }, data: { capacityNotifiedAt: null } });
    const moved = await prisma.job.update({ where: { id: job.id }, data: { postedByRecruiterId: "u-rec-2" } });
    expect(moved.postedByRecruiterId).toBe("u-rec-2");
    const closed = await prisma.job.update({ where: { id: job.id }, data: { status: "closed", closedAt: new Date() } });
    expect(closed.status).toBe("closed");
  }, T);

  test("edge: status and its dates must agree", async () => {
    const { id } = await mkJob();
    expect(await refused(prisma.job.update({ where: { id }, data: { status: "closed" } }))).toContain("Job_closed_check");
    expect(await refused(prisma.job.update({ where: { id }, data: { closedAt: new Date() } }))).toContain("Job_closed_check");
    expect(await refused(prisma.job.update({ where: { id }, data: { status: "closing" } }))).toContain("Job_closing_check");
    expect(await refused(prisma.job.update({ where: { id }, data: { closeRequestedAt: new Date() } }))).toContain("Job_closing_check");
    // Finalizing a close must clear the request date.
    await prisma.job.update({ where: { id }, data: { status: "closing", closeRequestedAt: new Date() } });
    expect(await refused(prisma.job.update({ where: { id }, data: { status: "closed", closedAt: new Date() } }))).toContain("Job_closing_check");
  }, T);

  test("edge: vacancies ≥ 1; salaries ≥ 0, max ≥ min, both optional, equal allowed", async () => {
    expect(await refused(mkJob({ vacancies: 0 }))).toContain("Job_vacancies_check");
    expect(await refused(mkJob({ vacancies: -3 }))).toContain("Job_vacancies_check");
    expect(await refused(mkJob({ salaryMin: -1 }))).toContain("Job_salary_check");
    expect(await refused(mkJob({ salaryMin: 500000, salaryMax: 400000 }))).toContain("Job_salary_check");
    expect((await mkJob({ salaryMin: 500000, salaryMax: 500000 })).salaryMax).toBe(500000);
    expect((await mkJob({ salaryMin: null, salaryMax: 900000 })).salaryMin).toBeNull();
    expect((await mkJob({ salaryMin: 0, salaryMax: 0 })).salaryMin).toBe(0);
    expect((await mkJob({ vacancies: 500 })).vacancies).toBe(500);
  }, T);

  test("edge: the largest storable salary is ₹2,147,483,647; beyond that is refused, not wrapped", async () => {
    expect((await mkJob({ salaryMax: 2_147_483_647 })).salaryMax).toBe(2_147_483_647);
    await refused(mkJob({ salaryMax: 2_147_483_648 }));
  }, T);

  test("edge: blank title, unknown company, unknown recruiter, unknown type → refused", async () => {
    expect(await refused(mkJob({ title: "  " }))).toContain("Job_title_check");
    expect(await refused(mkJob({ companyId: "co-nothing" }))).toContain("P2003");
    expect(await refused(mkJob({ postedByRecruiterId: "u-nobody" }))).toContain("P2003");
    const { id } = await mkJob();
    expect(await refused(prisma.$executeRawUnsafe(`UPDATE "Job" SET "type" = 'freelance' WHERE "id" = '${id}'`))).toMatch(/enum|22P02/i);
  }, T);

  test("edge: long text and bullet lists with odd characters come back unchanged, in order", async () => {
    const description = `Line one\nLine two\twith a tab — “quotes”, emoji 🎯, ₹ and <b>tags</b>; ${"x".repeat(2000)}`;
    const bullets = Array.from({ length: 12 }, (_, i) => `${i + 1}. item with , comma "quote" 'apostrophe' {brace} \\backslash`);
    const job = await mkJob({ description, responsibilities: bullets, requirements: [] });
    const back = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(back.description).toBe(description);
    expect(back.responsibilities).toEqual(bullets);
    expect(back.requirements).toEqual([]);
  }, T);

  test("edge: a job with stages or applicants can't be deleted", async () => {
    expect(await refused(prisma.job.delete({ where: { id: "job-1" } }))).toContain("P2003");
  }, T);
});

// ============================================================ PipelineStage ===
describe("PipelineStage", () => {
  test("normal: rename, reorder, add a stage, turn a stage into an exam and back", async () => {
    const job = await mkJob();
    const key = (id: string) => ({ jobId_id: { jobId: job.id, id } });
    await prisma.pipelineStage.update({ where: key("mid"), data: { name: "Phone screen" } });
    // Reorder: insert a new stage before "mid".
    await prisma.$transaction([
      prisma.pipelineStage.update({ where: key("final"), data: { order: 3 } }),
      prisma.pipelineStage.update({ where: key("mid"), data: { order: 2 } }),
      prisma.pipelineStage.create({ data: { jobId: job.id, id: "stg-new", name: "Portfolio", order: 1 } }),
    ]);
    const order = (await prisma.pipelineStage.findMany({ where: { jobId: job.id }, orderBy: { order: "asc" } })).map((s) => s.id);
    expect(order).toEqual(["applied", "stg-new", "mid", "final"]);

    const exam = { examName: "Aptitude – “Round 1”", maxMarks: 50, passPercent: 40, eligibility: "reached", categories: [{ id: "c1", name: "Excellent", minPercent: 90 }] };
    const asExam = await prisma.pipelineStage.update({ where: key("mid"), data: { type: "exam", exam } });
    expect(asExam.exam).toEqual(exam); // the config JSON round-trips exactly
    const { Prisma } = await import("../src/generated/prisma/client.js");
    const back = await prisma.pipelineStage.update({ where: key("mid"), data: { type: "normal", exam: Prisma.DbNull } });
    expect(back.exam).toBeNull();
  }, T);

  test("edge: the same stage id in two jobs is fine; twice in one job is not", async () => {
    const a = await mkJob();
    const b = await mkJob();
    expect(await prisma.pipelineStage.count({ where: { id: "applied", jobId: { in: [a.id, b.id] } } })).toBe(2);
    expect(await refused(prisma.pipelineStage.create({ data: { jobId: a.id, id: "applied", name: "Again", order: 9 } }))).toContain("P2002");
  }, T);

  test("edge: a stage can never be named like an outcome, be blank, or sit at a negative position", async () => {
    const job = await mkJob();
    for (const id of ["rejected", "withdrawn", "declined", "", "  "]) {
      expect(await refused(prisma.pipelineStage.create({ data: { jobId: job.id, id, name: "X", order: 5 } }))).toContain("PipelineStage_id_check");
    }
    expect(await refused(prisma.pipelineStage.create({ data: { jobId: job.id, id: "s1", name: " ", order: 5 } }))).toContain("PipelineStage_name_check");
    expect(await refused(prisma.pipelineStage.create({ data: { jobId: job.id, id: "s2", name: "Ok", order: -1 } }))).toContain("PipelineStage_order_check");
    expect(await refused(prisma.pipelineStage.create({ data: { jobId: "job-nothing", id: "s3", name: "Ok", order: 1 } }))).toContain("P2003");
  }, T);

  test("edge: an exam stage needs its config; a normal stage can't carry one", async () => {
    const job = await mkJob();
    expect(await refused(prisma.pipelineStage.create({ data: { jobId: job.id, id: "ex", name: "Exam", order: 5, type: "exam" } }))).toContain("PipelineStage_exam_check");
    expect(await refused(prisma.pipelineStage.create({ data: { jobId: job.id, id: "nx", name: "Normal", order: 5, exam: { maxMarks: 10 } } }))).toContain(
      "PipelineStage_exam_check"
    );
  }, T);

  test("edge: removing a stage — empty: allowed; holding applicants: refused; after moving them: allowed", async () => {
    const job = await mkJob({}, ["applied", "a", "b", "final"]);
    const key = (id: string) => ({ jobId_id: { jobId: job.id, id } });
    await prisma.pipelineStage.delete({ where: key("b") }); // empty

    const { application } = await mkApplication(job.id, { stageId: "a" });
    expect(await refused(prisma.pipelineStage.delete({ where: key("a") }))).toContain("P2003");
    // The stage-removal transaction: move the cards, then remove the stage.
    await prisma.$transaction([
      prisma.application.update({ where: { id: application.id }, data: { stageId: "applied" } }),
      prisma.pipelineStage.delete({ where: key("a") }),
    ]);
    expect((await prisma.application.findUniqueOrThrow({ where: { id: application.id } })).stageId).toBe("applied");
  }, T);

  test("edge: an exam stage that holds an import or results can't be removed", async () => {
    const { job } = await mkExamJob();
    expect(await refused(prisma.pipelineStage.delete({ where: { jobId_id: { jobId: job.id, id: "exam" } } }))).toContain("P2003");
  }, T);
});

// ============================================================== Application ===
describe("Application", () => {
  test("normal: apply → move forward → final → offer declined (with a reason)", async () => {
    const job = await mkJob();
    const { application } = await mkApplication(job.id, { coverNote: "I'd love to join.", matchScore: 77, matchFeedback: ["Strong React.", "Add tests."] });
    expect([application.stageId, application.outcome, application.matchScore]).toEqual(["applied", null, 77]);
    const id = application.id;
    await prisma.application.update({ where: { id }, data: { stageId: "mid" } });
    await prisma.application.update({ where: { id }, data: { stageId: "final" } });
    const declined = await prisma.application.update({ where: { id }, data: { stageId: null, outcome: "declined", declineReason: "Took another offer." } });
    expect([declined.stageId, declined.outcome, declined.declineReason]).toEqual([null, "declined", "Took another offer."]);
  }, T);

  test("normal: rejected with a reason; withdrawn with none; not scored (no match score)", async () => {
    const job = await mkJob();
    const a = await mkApplication(job.id);
    expect([a.application.matchScore, a.application.matchFeedback]).toEqual([null, []]);
    const rejected = await prisma.application.update({
      where: { id: a.application.id },
      data: { stageId: null, outcome: "rejected", rejectionReason: "This position has been closed." },
    });
    expect(rejected.outcome).toBe("rejected");
    const b = await mkApplication(job.id);
    const withdrawn = await prisma.application.update({ where: { id: b.application.id }, data: { stageId: null, outcome: "withdrawn" } });
    expect([withdrawn.outcome, withdrawn.rejectionReason]).toEqual(["withdrawn", null]);
  }, T);

  test("edge: a stage OR an outcome — never both, never neither", async () => {
    const job = await mkJob();
    const { application } = await mkApplication(job.id);
    const id = application.id;
    expect(await refused(prisma.application.update({ where: { id }, data: { outcome: "rejected" } }))).toContain("Application_stage_xor_outcome_check");
    expect(await refused(prisma.application.update({ where: { id }, data: { stageId: null } }))).toContain("Application_stage_xor_outcome_check");
  }, T);

  test("edge: only a stage of ITS OWN job — not another job's, not a made-up one", async () => {
    const job = await mkJob({}, ["applied", "final"]);
    const other = await mkJob({}, ["applied", "only-here", "final"]);
    const { application } = await mkApplication(job.id);
    expect(await refused(prisma.application.update({ where: { id: application.id }, data: { stageId: "only-here" } }))).toContain("Application_jobId_stageId_fkey");
    expect(await refused(prisma.application.update({ where: { id: application.id }, data: { stageId: "nope" } }))).toContain("Application_jobId_stageId_fkey");
    // Moving the application to another job would drag its stage along — refused unless the stage exists there.
    expect(await refused(prisma.application.update({ where: { id: application.id }, data: { jobId: other.id, stageId: "ghost" } }))).toContain("P2003");
  }, T);

  test("edge: one application per job and candidate — also when two arrive together", async () => {
    const job = await mkJob();
    const candidate = await mkUser();
    const resume = await mkResume(candidate.id);
    const apply = () =>
      prisma.application.create({ data: { id: newId("application"), jobId: job.id, candidateId: candidate.id, stageId: "applied", resumeId: resume.id } });
    const race = await Promise.allSettled([apply(), apply(), apply(), apply()]); // a double-clicked Apply button
    expect(race.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect(await refused(apply())).toContain("P2002");
    // The same candidate may apply to a different job; and a withdrawn application still blocks re-applying.
    const second = await mkJob();
    await prisma.application.create({ data: { id: newId("application"), jobId: second.id, candidateId: candidate.id, stageId: "applied", resumeId: resume.id } });
    await prisma.application.updateMany({ where: { jobId: job.id, candidateId: candidate.id }, data: { stageId: null, outcome: "withdrawn" } });
    expect(await refused(apply())).toContain("P2002");
  }, T);

  test("edge: the resume must be the applicant's own and must exist", async () => {
    const job = await mkJob();
    const me = await mkUser();
    const someone = await mkUser();
    const theirs = await mkResume(someone.id);
    const data = (resumeId: string) => ({ id: newId("application"), jobId: job.id, candidateId: me.id, stageId: "applied", resumeId });
    expect(await refused(prisma.application.create({ data: data(theirs.id) }))).toContain("Application_resumeId_candidateId_fkey");
    expect(await refused(prisma.application.create({ data: data("res-nothing") }))).toContain("Application_resumeId_candidateId_fkey");
  }, T);

  test("edge: match score 0–100; a reason only with the outcome it explains", async () => {
    const job = await mkJob();
    const { application } = await mkApplication(job.id);
    const id = application.id;
    for (const s of [0, 100]) expect((await prisma.application.update({ where: { id }, data: { matchScore: s } })).matchScore).toBe(s);
    expect(await refused(prisma.application.update({ where: { id }, data: { matchScore: 101 } }))).toContain("Application_matchScore_check");
    expect(await refused(prisma.application.update({ where: { id }, data: { matchScore: -1 } }))).toContain("Application_matchScore_check");
    expect(await refused(prisma.application.update({ where: { id }, data: { rejectionReason: "No." } }))).toContain("Application_rejectionReason_check");
    expect(await refused(prisma.application.update({ where: { id }, data: { declineReason: "No." } }))).toContain("Application_declineReason_check");
    expect(
      await refused(prisma.application.update({ where: { id }, data: { stageId: null, outcome: "withdrawn", rejectionReason: "No." } }))
    ).toContain("Application_rejectionReason_check");
    expect(
      await refused(prisma.application.update({ where: { id }, data: { stageId: null, outcome: "rejected", declineReason: "No." } }))
    ).toContain("Application_declineReason_check");
  }, T);

  test("edge: unknown job or candidate → refused; an applicant can't be hard-deleted", async () => {
    const job = await mkJob();
    const me = await mkUser();
    const resume = await mkResume(me.id);
    const data = { id: newId("application"), candidateId: me.id, stageId: "applied", resumeId: resume.id };
    expect(await refused(prisma.application.create({ data: { ...data, jobId: "job-nothing" } }))).toContain("P2003");
    const { application, candidate } = await mkApplication(job.id);
    expect(await refused(prisma.user.delete({ where: { id: candidate.id } }))).toContain("P2003");
    expect(await refused(prisma.application.delete({ where: { id: "app-1" } }))).toContain("P2003"); // it has a timeline + an evaluation
    expect(application.id).toBeTruthy();
  }, T);

  test("edge: two recruiters move the same card at once — the conditional update lets exactly one through", async () => {
    // B11's optimistic check: "move it only if it is still where I saw it".
    const job = await mkJob();
    const { application } = await mkApplication(job.id);
    const move = (to: string) => prisma.application.updateMany({ where: { id: application.id, stageId: "applied" }, data: { stageId: to } });
    const [a, b] = await Promise.all([move("mid"), move("mid")]);
    expect(a.count + b.count).toBe(1);
  }, T);
});

// =============================================================== StageEvent ===
describe("StageEvent", () => {
  test("normal: a timeline is appended to and read back in time order", async () => {
    const job = await mkJob();
    const { application } = await mkApplication(job.id);
    const t0 = Date.now();
    const ev = (i: number, stageId: string, kind: "applied" | "active" | "rejected", label: string) => ({
      id: newId("stageEvent"),
      applicationId: application.id,
      stageId,
      stageName: `Stage ${stageId}`,
      kind,
      label,
      at: new Date(t0 + i * 1000),
    });
    await prisma.stageEvent.createMany({ data: [ev(2, "rejected", "rejected", "Application closed"), ev(0, "applied", "applied", "Application submitted"), ev(1, "mid", "active", "Moved to Stage mid")] });
    const labels = (await prisma.stageEvent.findMany({ where: { applicationId: application.id }, orderBy: { at: "asc" } })).map((e) => e.label);
    expect(labels).toEqual(["Application submitted", "Moved to Stage mid", "Application closed"]);
  }, T);

  test("edge: history survives a renamed and a removed stage (it is a snapshot)", async () => {
    const job = await mkJob({}, ["applied", "gone-soon", "final"]);
    const { application } = await mkApplication(job.id);
    const e = await prisma.stageEvent.create({
      data: { id: newId("stageEvent"), applicationId: application.id, stageId: "gone-soon", stageName: "Old name", kind: "active", label: "Moved to Old name" },
    });
    await prisma.pipelineStage.update({ where: { jobId_id: { jobId: job.id, id: "gone-soon" } }, data: { name: "New name" } });
    await prisma.pipelineStage.delete({ where: { jobId_id: { jobId: job.id, id: "gone-soon" } } });
    const kept = await prisma.stageEvent.findUniqueOrThrow({ where: { id: e.id } });
    expect([kept.stageId, kept.stageName]).toEqual(["gone-soon", "Old name"]);
  }, T);

  test("edge: millisecond timestamps round-trip exactly; unknown application or kind → refused", async () => {
    const job = await mkJob();
    const { application } = await mkApplication(job.id);
    const at = new Date("2026-03-29T23:59:59.987Z");
    const e = await prisma.stageEvent.create({
      data: { id: newId("stageEvent"), applicationId: application.id, stageId: "applied", stageName: "Applied", kind: "applied", label: "x", at },
    });
    expect((await prisma.stageEvent.findUniqueOrThrow({ where: { id: e.id } })).at.toISOString()).toBe("2026-03-29T23:59:59.987Z");
    expect(
      await refused(prisma.stageEvent.create({ data: { id: newId("stageEvent"), applicationId: "app-nothing", stageId: "applied", stageName: "A", kind: "applied", label: "x" } }))
    ).toContain("P2003");
    expect(await refused(prisma.$executeRawUnsafe(`UPDATE "StageEvent" SET "kind" = 'hired' WHERE "id" = '${e.id}'`))).toMatch(/enum|22P02/i);
  }, T);
});

// =============================================================== Evaluation ===
describe("Evaluation", () => {
  const ev = (applicationId: string, over = {}) => ({
    id: newId("evaluation"),
    applicationId,
    recruiterId: "u-rec-1",
    score: 7,
    note: "Solid screening call; clear communicator.",
    stageId: "applied",
    stageName: "Applied",
    ...over,
  });

  test("normal: several evaluations per application; the latest gives the card's score", async () => {
    const job = await mkJob();
    const { application } = await mkApplication(job.id);
    await prisma.evaluation.create({ data: ev(application.id, { score: 6, createdAt: new Date(Date.now() - 5000) }) });
    await prisma.evaluation.create({ data: ev(application.id, { score: 9, stageId: "mid", stageName: "Stage mid" }) });
    const latest = await prisma.evaluation.findFirstOrThrow({ where: { applicationId: application.id }, orderBy: { createdAt: "desc" } });
    expect(latest.score).toBe(9); // latestScore is derived, never stored
  }, T);

  test("edge: score 1 and 10 are fine; 0, 11 and a blank note are not", async () => {
    const job = await mkJob();
    const { application } = await mkApplication(job.id);
    for (const s of [1, 10]) expect((await prisma.evaluation.create({ data: ev(application.id, { score: s }) })).score).toBe(s);
    expect(await refused(prisma.evaluation.create({ data: ev(application.id, { score: 0 }) }))).toContain("Evaluation_score_check");
    expect(await refused(prisma.evaluation.create({ data: ev(application.id, { score: 11 }) }))).toContain("Evaluation_score_check");
    expect(await refused(prisma.evaluation.create({ data: ev(application.id, { note: "   " }) }))).toContain("Evaluation_note_check");
  }, T);

  test("edge (know this!): Prisma silently CUTS a fraction on a whole-number column — it does not refuse it", async () => {
    // 7.5 is stored as 7 with no error, so the database can never catch it. Every route must
    // validate whole numbers with Zod (.int()) BEFORE Prisma: scores, vacancies, salaries, counts.
    const job = await mkJob();
    const { application } = await mkApplication(job.id);
    const e = await prisma.evaluation.create({ data: ev(application.id, { score: 7.5 }) });
    expect(e.score).toBe(7);
    const j = await prisma.job.update({ where: { id: job.id }, data: { vacancies: 2.9 } });
    expect(j.vacancies).toBe(2);
  }, T);

  test("edge: unknown application or recruiter → refused; the note survives a removed stage", async () => {
    const job = await mkJob({}, ["applied", "temp", "final"]);
    const { application } = await mkApplication(job.id);
    expect(await refused(prisma.evaluation.create({ data: ev("app-nothing") }))).toContain("P2003");
    expect(await refused(prisma.evaluation.create({ data: ev(application.id, { recruiterId: "u-nobody" }) }))).toContain("P2003");
    const note = "Great — “very” strong ✓\nSecond line.";
    const e = await prisma.evaluation.create({ data: ev(application.id, { note, stageId: "temp", stageName: "Temp" }) });
    await prisma.pipelineStage.delete({ where: { jobId_id: { jobId: job.id, id: "temp" } } });
    expect((await prisma.evaluation.findUniqueOrThrow({ where: { id: e.id } })).note).toBe(note);
  }, T);
});

// =============================================================== ExamImport ===
describe("ExamImport", () => {
  test("normal: one batch per import, listed newest first", async () => {
    const { job, batch } = await mkExamJob();
    const second = await mkExamImport(job.id, "exam", { fileName: "re-test – नतीजे.csv", source: "csv" });
    const list = await prisma.examImport.findMany({ where: { jobId: job.id }, orderBy: { createdAt: "desc" } });
    expect(list.length).toBe(2);
    expect(second.fileName).toBe("re-test – नतीजे.csv");
    expect(batch.importedById).toBe("u-rec-1");
  }, T);

  test("edge: counts are never negative; zero is fine", async () => {
    const { job } = await mkExamJob();
    for (const field of ["rowCount", "imported", "unmatched", "needsReview", "excluded", "invalid"] as const) {
      expect(await refused(mkExamImport(job.id, "exam", { [field]: -1 }))).toContain("ExamImport_counts_check");
    }
    const empty = await mkExamImport(job.id, "exam", { rowCount: 0, imported: 0, unmatched: 0, needsReview: 0 });
    expect(empty.rowCount).toBe(0);
  }, T);

  test("edge: the stage must be a stage of THAT job; importer and source must exist", async () => {
    const { job } = await mkExamJob();
    const other = await mkJob({}, ["applied", "elsewhere", "final"]);
    expect(await refused(mkExamImport(job.id, "elsewhere"))).toContain("ExamImport_jobId_stageId_fkey");
    expect(await refused(mkExamImport(other.id, "exam"))).toContain("ExamImport_jobId_stageId_fkey");
    expect(await refused(mkExamImport(job.id, "exam", { importedById: "u-nobody" }))).toContain("P2003");
    await refused(mkExamImport(job.id, "exam", { source: "image" as never }));
  }, T);
});

// =============================================================== ExamResult ===
describe("ExamResult", () => {
  const result = (jobId: string, importId: string, applicationId: string, over = {}) => ({
    id: newId("examResult"),
    jobId,
    stageId: "exam",
    applicationId,
    importId,
    attempt: 1,
    obtained: 42,
    total: 50,
    percentage: 84,
    source: "excel" as const,
    sourceRow: 2,
    ...over,
  });

  test("normal: attempt 1, an absent row, then a re-import adds attempt 2 (older attempts kept)", async () => {
    const { job, batch } = await mkExamJob();
    const a = await mkApplication(job.id, { stageId: "exam" });
    const b = await mkApplication(job.id, { stageId: "exam" });
    const first = await prisma.examResult.create({ data: result(job.id, batch.id, a.application.id, { fileResult: "pass", rank: "3", externalId: "ROLL-17" }) });
    expect([first.absent, first.fileResult]).toEqual([false, "pass"]);
    const absent = await prisma.examResult.create({
      data: result(job.id, batch.id, b.application.id, { absent: true, obtained: null, total: null, percentage: null }),
    });
    expect(absent.percentage).toBeNull();

    const again = await mkExamImport(job.id, "exam");
    await prisma.examResult.create({ data: result(job.id, again.id, a.application.id, { attempt: 2, obtained: 47, percentage: 94 }) });
    const attempts = await prisma.examResult.findMany({ where: { applicationId: a.application.id, stageId: "exam" }, orderBy: { attempt: "asc" } });
    expect(attempts.map((r) => [r.attempt, r.obtained])).toEqual([[1, 42], [2, 47]]);
    // Importing never moves a card.
    expect((await prisma.application.findUniqueOrThrow({ where: { id: a.application.id } })).stageId).toBe("exam");
  }, T);

  test("edge: decimal marks are stored exactly; only a percentage is required", async () => {
    const { job, batch } = await mkExamJob();
    const a = await mkApplication(job.id, { stageId: "exam" });
    const r = await prisma.examResult.create({
      data: result(job.id, batch.id, a.application.id, { obtained: 42.5, total: 50, percentage: 85, correct: 34, incorrect: 6.5 }),
    });
    expect([r.obtained, r.percentage, r.incorrect]).toEqual([42.5, 85, 6.5]);
    const b = await mkApplication(job.id, { stageId: "exam" });
    const pctOnly = await prisma.examResult.create({ data: result(job.id, batch.id, b.application.id, { obtained: null, total: null, percentage: 0 }) });
    expect([pctOnly.obtained, pctOnly.total, pctOnly.percentage]).toEqual([null, null, 0]);
  }, T);

  test("edge: marks out of range → refused", async () => {
    const { job, batch } = await mkExamJob();
    const a = await mkApplication(job.id, { stageId: "exam" });
    const bad = (over: object) => refused(prisma.examResult.create({ data: result(job.id, batch.id, a.application.id, over) }));
    expect(await bad({ percentage: null })).toContain("ExamResult_marks_check");
    expect(await bad({ percentage: 100.5 })).toContain("ExamResult_marks_check");
    expect(await bad({ percentage: -1 })).toContain("ExamResult_marks_check");
    expect(await bad({ obtained: 51, total: 50 })).toContain("ExamResult_marks_check");
    expect(await bad({ obtained: -1 })).toContain("ExamResult_marks_check");
    expect(await bad({ total: 0, obtained: 0 })).toContain("ExamResult_marks_check");
    expect(await bad({ absent: true })).toContain("ExamResult_absent_check"); // absent, but with marks
    expect(await bad({ absent: true, obtained: null, total: null, percentage: null, fileResult: "fail" })).toContain("ExamResult_absent_check");
    expect(await bad({ attempt: 0 })).toContain("ExamResult_attempt_check");
    expect(await bad({ sourceRow: 0 })).toContain("ExamResult_attempt_check");
  }, T);

  test("edge: one result per (application, stage, attempt) — also when a double-click sends it twice", async () => {
    const { job, batch } = await mkExamJob();
    const a = await mkApplication(job.id, { stageId: "exam" });
    const create = () => prisma.examResult.create({ data: result(job.id, batch.id, a.application.id) });
    const race = await Promise.allSettled([create(), create(), create()]);
    expect(race.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect(await refused(create())).toContain("P2002");
  }, T);

  test("edge: isolation — never another job's application, never another stage's batch", async () => {
    const one = await mkExamJob();
    const two = await mkExamJob();
    const mine = await mkApplication(one.job.id, { stageId: "exam" });
    const theirs = await mkApplication(two.job.id, { stageId: "exam" });
    // Job one's result pointing at job two's application.
    expect(await refused(prisma.examResult.create({ data: result(one.job.id, one.batch.id, theirs.application.id) }))).toContain(
      "ExamResult_applicationId_jobId_fkey"
    );
    // Job one's result claiming job two's import batch.
    expect(await refused(prisma.examResult.create({ data: result(one.job.id, two.batch.id, mine.application.id) }))).toContain(
      "ExamResult_importId_jobId_stageId_fkey"
    );
    // A result for a stage that isn't this job's.
    expect(await refused(prisma.examResult.create({ data: result(one.job.id, one.batch.id, mine.application.id, { stageId: "nope" }) }))).toContain("P2003");
  }, T);

  test("edge: an all-or-nothing import — one bad row and nothing is saved", async () => {
    const { job } = await mkExamJob();
    const a = await mkApplication(job.id, { stageId: "exam" });
    const b = await mkApplication(job.id, { stageId: "exam" });
    const before = await prisma.examImport.count({ where: { jobId: job.id } });
    const attempt = prisma.$transaction(async (tx) => {
      const batchId = newId("examImport");
      await tx.examImport.create({
        data: { id: batchId, jobId: job.id, stageId: "exam", stageName: "Exam", fileName: "bad.xlsx", source: "excel", rowCount: 2, imported: 2, unmatched: 0, needsReview: 0, excluded: 0, invalid: 0, importedById: "u-rec-1" },
      });
      await tx.examResult.create({ data: result(job.id, batchId, a.application.id) });
      await tx.examResult.create({ data: result(job.id, batchId, b.application.id, { percentage: 140 }) }); // out of range
    });
    expect(await refused(attempt)).toContain("ExamResult_marks_check");
    expect(await prisma.examImport.count({ where: { jobId: job.id } })).toBe(before);
    expect(await prisma.examResult.count({ where: { applicationId: a.application.id } })).toBe(0);
  }, T);

  test("edge: an import batch or an application with results can't be deleted", async () => {
    const { job, batch } = await mkExamJob();
    const a = await mkApplication(job.id, { stageId: "exam" });
    await prisma.examResult.create({ data: result(job.id, batch.id, a.application.id) });
    expect(await refused(prisma.examImport.delete({ where: { id: batch.id } }))).toContain("P2003");
    expect(await refused(prisma.application.delete({ where: { id: a.application.id } }))).toContain("P2003");
  }, T);
});
