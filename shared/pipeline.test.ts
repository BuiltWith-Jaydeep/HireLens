import { describe, expect, it } from "vitest";
import {
  APPLIED_STAGE_ID,
  FINAL_STAGE_ID,
  allowedTargets,
  buildPipeline,
  capacity,
  capacityMessage,
  capacityNoticeAction,
  checkMove,
  defaultTemplate,
  matchTemplate,
  needsConfirm,
  occupiedRemovedStages,
  pipelineFromTemplate,
  planFinalClose,
  stageInfo,
  validatePipeline,
} from "./pipeline.js";
import { DECLINED_STAGE_ID, REJECTED_STAGE_ID, WITHDRAWN_STAGE_ID, type PipelineStage } from "./types/index.js";
import { mockTemplates } from "./demo/mockPlatform.js";

/** The seeded global templates (the rows the app loads from the PipelineTemplate table). */
const GLOBAL_TEMPLATES = mockTemplates.filter((t) => t.scope === "global");
const fromTemplate = (id: string) => pipelineFromTemplate(GLOBAL_TEMPLATES.find((t) => t.id === id)!);

const jobA = { pipeline: buildPipeline(["Applied", "Exam", "Selected"]), status: "published" as const };
const jobB = {
  pipeline: buildPipeline(["Applied", "Technical Interview", "Coding Round", "HR Interview", "Selected"]),
  status: "published" as const,
};
const idOf = (p: PipelineStage[], name: string) => p.find((s) => s.name === name)!.id;

describe("templates & building", () => {
  it("seeds the agreed global templates — for every kind of company, with one default", () => {
    expect(GLOBAL_TEMPLATES.map((t) => t.name)).toEqual([
      "Standard",
      "Quick exam",
      "Technical",
      "Full corporate",
      "Two exams",
      "Walk-in / Store staff",
      "Skilled trade",
      "Creative / portfolio",
    ]);
    expect(GLOBAL_TEMPLATES.filter((t) => t.isDefault).map((t) => t.id)).toEqual(["standard"]);
    expect(defaultTemplate(GLOBAL_TEMPLATES)?.id).toBe("standard");
  });

  it("locks the first stage as Applied and the last as the final stage", () => {
    for (const t of GLOBAL_TEMPLATES) {
      const p = pipelineFromTemplate(t);
      expect(p[0].id).toBe(APPLIED_STAGE_ID);
      expect(p[p.length - 1].id).toBe(FINAL_STAGE_ID);
      expect(p.map((s) => s.order)).toEqual(p.map((_, i) => i));
      expect(validatePipeline(p)).toEqual([]);
    }
  });

  it("gives middle stages unique ids", () => {
    const ids = jobB.pipeline.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("recognises an untouched template and reports custom otherwise", () => {
    expect(matchTemplate(fromTemplate("technical"), GLOBAL_TEMPLATES)).toBe("technical");
    const renamed = fromTemplate("technical").map((s, i) => (i === 1 ? { ...s, name: "Aptitude" } : s));
    expect(matchTemplate(renamed, GLOBAL_TEMPLATES)).toBeNull();
  });
});

describe("validatePipeline", () => {
  it("rejects empty, duplicate and reserved names", () => {
    const p = buildPipeline(["Applied", "", "Exam", "exam", "Rejected", "Selected"]);
    const messages = validatePipeline(p).map((i) => i.message);
    expect(messages).toContain("Give this stage a name.");
    expect(messages).toContain("Two stages can't share a name.");
    expect(messages.some((m) => m.includes("added to every job automatically"))).toBe(true);
  });

  it("refuses a stage whose ID is one of the system columns (the database would too)", () => {
    for (const reserved of ["rejected", "withdrawn", "declined"]) {
      const p = buildPipeline(["Applied", "Interview", "Selected"]).map((s, i) => (i === 1 ? { ...s, id: reserved } : s));
      expect(validatePipeline(p).some((i) => i.stageId === reserved && i.message.includes("reserved"))).toBe(true);
    }
    expect(validatePipeline(buildPipeline(["Applied", "Interview", "Selected"]))).toEqual([]);
  });

  it("needs at least Applied + final and at most 10 stages", () => {
    expect(validatePipeline(buildPipeline(["Applied"])).length).toBeGreaterThan(0);
    const eleven = buildPipeline(Array.from({ length: 11 }, (_, i) => `S${i}`));
    expect(validatePipeline(eleven).some((i) => i.message.includes("10 stages"))).toBe(true);
  });

  it("requires the locked stages to stay in place", () => {
    const p = jobA.pipeline;
    const swapped = [
      { ...p[1], order: 0 },
      { ...p[0], order: 1 },
      p[2],
    ];
    expect(validatePipeline(swapped).some((i) => i.message.includes("first stage must be Applied"))).toBe(true);
  });
});

describe("stageInfo", () => {
  it("derives kind and position from the job's own pipeline", () => {
    const coding = idOf(jobB.pipeline, "Coding Round");
    expect(stageInfo(jobB.pipeline, coding)).toMatchObject({ name: "Coding Round", kind: "active", position: 2, total: 5 });
    expect(stageInfo(jobB.pipeline, FINAL_STAGE_ID)).toMatchObject({ name: "Selected", kind: "final" });
    expect(stageInfo(jobB.pipeline, REJECTED_STAGE_ID).kind).toBe("rejected");
    expect(stageInfo(jobB.pipeline, WITHDRAWN_STAGE_ID).kind).toBe("withdrawn");
  });
});

describe("checkMove (UML 3.2.5 adapted)", () => {
  const tech = idOf(jobB.pipeline, "Technical Interview");
  const coding = idOf(jobB.pipeline, "Coding Round");
  const hr = idOf(jobB.pipeline, "HR Interview");

  it("allows one step forward or back", () => {
    expect(checkMove(jobB, APPLIED_STAGE_ID, tech).ok).toBe(true);
    expect(checkMove(jobB, coding, tech).ok).toBe(true);
    expect(checkMove(jobB, hr, FINAL_STAGE_ID).ok).toBe(true);
  });

  it("blocks skipping stages", () => {
    const r = checkMove(jobB, APPLIED_STAGE_ID, coding);
    expect(r.ok).toBe(false);
  });

  it("allows Reject from any open stage", () => {
    expect(checkMove(jobB, APPLIED_STAGE_ID, REJECTED_STAGE_ID).ok).toBe(true);
    expect(checkMove(jobB, hr, REJECTED_STAGE_ID).ok).toBe(true);
  });

  it("treats final, rejected, withdrawn and declined as final", () => {
    expect(checkMove(jobB, FINAL_STAGE_ID, hr).ok).toBe(false);
    expect(checkMove(jobB, FINAL_STAGE_ID, REJECTED_STAGE_ID).ok).toBe(false);
    expect(checkMove(jobB, REJECTED_STAGE_ID, APPLIED_STAGE_ID).ok).toBe(false);
    expect(checkMove(jobB, WITHDRAWN_STAGE_ID, APPLIED_STAGE_ID).ok).toBe(false);
    expect(checkMove(jobB, DECLINED_STAGE_ID, FINAL_STAGE_ID).ok).toBe(false);
  });

  it("lets only a final-stage card go to Declined, and not on a closed job", () => {
    expect(checkMove(jobB, FINAL_STAGE_ID, DECLINED_STAGE_ID).ok).toBe(true);
    expect(checkMove({ ...jobB, status: "closing" }, FINAL_STAGE_ID, DECLINED_STAGE_ID).ok).toBe(true);
    expect(checkMove({ ...jobB, status: "closed" }, FINAL_STAGE_ID, DECLINED_STAGE_ID).ok).toBe(false);
    expect(checkMove(jobB, hr, DECLINED_STAGE_ID).ok).toBe(false);
    expect(checkMove(jobB, REJECTED_STAGE_ID, DECLINED_STAGE_ID).ok).toBe(false);
  });

  it("reserves the Declined name", () => {
    const p = buildPipeline(["Applied", "Declined", "Hired"]);
    expect(validatePipeline(p).some((i) => /added to every job/.test(i.message))).toBe(true);
  });

  it("never lets a recruiter set Withdrawn", () => {
    expect(checkMove(jobB, APPLIED_STAGE_ID, WITHDRAWN_STAGE_ID).ok).toBe(false);
  });

  it("refuses a stage from another job's pipeline", () => {
    const exam = idOf(jobA.pipeline, "Exam");
    expect(checkMove(jobB, APPLIED_STAGE_ID, exam)).toEqual({
      ok: false,
      reason: "That stage isn't part of this job's pipeline.",
    });
  });

  it("locks a closed job but keeps a closing job workable", () => {
    expect(checkMove({ ...jobB, status: "closed" }, APPLIED_STAGE_ID, tech).ok).toBe(false);
    expect(checkMove({ ...jobB, status: "closing" }, APPLIED_STAGE_ID, tech).ok).toBe(true);
  });

  it("lists the allowed targets for the no-drag controls", () => {
    expect(allowedTargets(jobB, coding)).toEqual([tech, hr, REJECTED_STAGE_ID]);
    expect(allowedTargets(jobB, FINAL_STAGE_ID)).toEqual([DECLINED_STAGE_ID]);
    expect(allowedTargets(jobB, DECLINED_STAGE_ID)).toEqual([]);
  });

  it("asks for confirmation only for final, rejected and declined", () => {
    expect(needsConfirm(jobB.pipeline, FINAL_STAGE_ID)).toBe(true);
    expect(needsConfirm(jobB.pipeline, REJECTED_STAGE_ID)).toBe(true);
    expect(needsConfirm(jobB.pipeline, DECLINED_STAGE_ID)).toBe(true);
    expect(needsConfirm(jobB.pipeline, tech)).toBe(false);
  });
});

describe("capacity — the job never auto-closes", () => {
  const stages = (n: number) => Array.from({ length: n }, () => FINAL_STAGE_ID);

  it("4 of 5 → not reached", () => {
    expect(capacity({ vacancies: 5 }, [...stages(4), APPLIED_STAGE_ID])).toEqual({
      confirmed: 4,
      vacancies: 5,
      reached: false,
      exceeded: false,
    });
  });

  it("5 of 5 → reached, 6 of 5 → exceeded", () => {
    expect(capacity({ vacancies: 5 }, stages(5))).toMatchObject({ reached: true, exceeded: false });
    expect(capacity({ vacancies: 5 }, stages(6))).toMatchObject({ reached: true, exceeded: true });
  });

  it("notifies once per crossing", () => {
    const reached = capacity({ vacancies: 5 }, stages(5));
    const below = capacity({ vacancies: 5 }, stages(4));
    expect(capacityNoticeAction({ capacityNotifiedAt: null }, reached)).toBe("notify");
    expect(capacityNoticeAction({ capacityNotifiedAt: "x" }, reached)).toBe("none");
    expect(capacityNoticeAction({ capacityNotifiedAt: "x" }, capacity({ vacancies: 5 }, stages(6)))).toBe("none");
    expect(capacityNoticeAction({ capacityNotifiedAt: "x" }, below)).toBe("reset");
    expect(capacityNoticeAction({ capacityNotifiedAt: null }, below)).toBe("none");
  });

  it("says the job is still open in the message", () => {
    const msg = capacityMessage("QA", capacity({ vacancies: 5 }, stages(5)));
    expect(msg).toContain("5 of 5 confirmed");
    expect(msg).toContain("still open");
  });
});

describe("occupiedRemovedStages", () => {
  it("reports only removed stages that still hold applications", () => {
    const next = jobB.pipeline.filter((s) => s.name !== "Coding Round" && s.name !== "HR Interview");
    const coding = idOf(jobB.pipeline, "Coding Round");
    const res = occupiedRemovedStages(jobB.pipeline, next, [coding, coding, APPLIED_STAGE_ID]);
    expect(res).toEqual([{ stageId: coding, name: "Coding Round", count: 2 }]);
  });

  it("renaming or reordering never counts as a removal", () => {
    const renamed = jobB.pipeline.map((s) => ({ ...s, name: `${s.name}!` }));
    expect(occupiedRemovedStages(jobB.pipeline, renamed, jobB.pipeline.map((s) => s.id))).toEqual([]);
  });
});

describe("planFinalClose", () => {
  const apps = [
    { id: "a1", stageId: FINAL_STAGE_ID },
    { id: "a2", stageId: FINAL_STAGE_ID },
    { id: "a3", stageId: FINAL_STAGE_ID },
    { id: "o1", stageId: APPLIED_STAGE_ID },
    { id: "r1", stageId: REJECTED_STAGE_ID },
    { id: "w1", stageId: WITHDRAWN_STAGE_ID },
    // Declined is an outcome: never rejected again at close.
    { id: "d1", stageId: DECLINED_STAGE_ID },
  ];

  it("within capacity: rejects only open applicants", () => {
    const r = planFinalClose({ vacancies: 3, status: "closing" }, apps, null);
    expect(r).toEqual({ ok: true, plan: { rejectOpen: ["o1"], rejectConfirmed: [], keep: ["a1", "a2", "a3"] } });
  });

  it("over capacity: requires a choice", () => {
    const r = planFinalClose({ vacancies: 2, status: "closing" }, apps, null);
    expect(r.ok).toBe(false);
  });

  it("over capacity: keep all", () => {
    const r = planFinalClose({ vacancies: 2, status: "closing" }, apps, { mode: "keep-all" });
    expect(r.ok && r.plan.keep).toEqual(["a1", "a2", "a3"]);
  });

  it("over capacity: must select exactly the vacancies", () => {
    expect(planFinalClose({ vacancies: 2, status: "closing" }, apps, { mode: "select", keepIds: ["a1"] }).ok).toBe(false);
    expect(planFinalClose({ vacancies: 2, status: "closing" }, apps, { mode: "select", keepIds: ["a1", "o1"] }).ok).toBe(false);
    const r = planFinalClose({ vacancies: 2, status: "closing" }, apps, { mode: "select", keepIds: ["a1", "a3"] });
    expect(r).toEqual({ ok: true, plan: { rejectOpen: ["o1"], rejectConfirmed: ["a2"], keep: ["a1", "a3"] } });
  });

  it("refuses to close an already-closed job", () => {
    expect(planFinalClose({ vacancies: 2, status: "closed" }, apps, { mode: "keep-all" }).ok).toBe(false);
  });
});
