// Which of a job's applications may receive a result for one exam stage.
// Shared by the import preview (to explain) and the adapter (to enforce), so
// the two can never disagree. Configured per exam stage (ExamEligibility).

import type { ExamConfig, Job, PipelineStage } from "../types/index.js";
import { EXAM_ELIGIBILITY_LABEL } from "../types/index.js";
import { stageInfo } from "../pipeline.js";

export type EligibilityCheck = { ok: true } | { ok: false; reason: string };

export function isExamStage(stage: PipelineStage | undefined): stage is PipelineStage & { exam: ExamConfig } {
  return Boolean(stage && stage.type === "exam" && stage.exam);
}

/** The job's exam stages, in pipeline order. */
export function examStages(pipeline: PipelineStage[]): (PipelineStage & { exam: ExamConfig })[] {
  return [...pipeline].sort((a, b) => a.order - b.order).filter(isExamStage);
}

export function checkEligibility(
  job: Pick<Job, "pipeline">,
  stageId: string,
  app: { stageId: string }
): EligibilityCheck {
  const stage = job.pipeline.find((s) => s.id === stageId);
  if (!isExamStage(stage)) return { ok: false, reason: "That stage isn't an exam stage." };

  const rule = stage.exam.eligibility;
  if (rule === "any") return { ok: true };
  if (app.stageId === stageId) return { ok: true };

  const current = stageInfo(job.pipeline, app.stageId);
  if (rule === "reached") {
    const target = stageInfo(job.pipeline, stageId);
    const open = current.kind === "applied" || current.kind === "active" || current.kind === "final";
    if (open && current.position > target.position) return { ok: true };
  }
  return {
    ok: false,
    reason: `Currently in ${current.name} — this exam accepts: ${EXAM_ELIGIBILITY_LABEL[rule].toLowerCase()}.`,
  };
}
