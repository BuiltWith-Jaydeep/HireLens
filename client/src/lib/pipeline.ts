// Per-job pipeline rules — pure functions, no React, no store.
//
// Shared by the mock adapters (which enforce the rules like the backend will)
// and by the UI (which uses them to explain a move BEFORE it is attempted).
// Everything here is unit-tested in pipeline.test.ts.
//
// The rules (UML 3.2.5, adapted to per-job pipelines):
//   • Every pipeline starts with a locked "Applied" stage and ends with a
//     locked final (hiring) stage the recruiter may rename.
//   • A move is one step forward or back in the job's own order, or Reject
//     from any open stage. Rejected, Withdrawn and Declined cards are final.
//   • A final-stage card can only go to Declined (the offer was turned
//     down), which frees its seat. Withdrawn is set only by the candidate.
//   • A closed job's board is read-only; a job that is "closing" (awaiting
//     the admin's final close) is still workable.
//   • Reaching the vacancies never closes a job and never blocks a move.
//   • Any MIDDLE stage may be an exam stage (type "exam") with its own
//     config; a job can have none, one or several. Applied and the final
//     stage are always normal stages.

import type {
  Job,
  PipelineStage,
  StageInfo,
  StageKind,
} from "../types";
import { DECLINED_STAGE_ID, REJECTED_STAGE_ID, WITHDRAWN_STAGE_ID } from "../types";
import { defaultExamConfig, validateExamConfig } from "./exam/scoring";

export const APPLIED_STAGE_ID = "applied";
export const FINAL_STAGE_ID = "final";

export const STAGE_NAME_MAX = 40;
export const MIN_STAGES = 2;
export const MAX_STAGES = 10;

// ------------------------------------------------------------- templates ---

export interface PipelineTemplate {
  id: string;
  name: string;
  description: string;
  /** Stage names in order, first = Applied, last = final stage. */
  stages: string[];
  /** Names (from `stages`) that are created as exam stages. */
  examStages?: string[];
}

export const PIPELINE_TEMPLATES: PipelineTemplate[] = [
  {
    id: "standard",
    name: "Standard",
    description: "A classic screen-interview-offer flow.",
    stages: ["Applied", "Screening", "Interview", "Offer", "Hired"],
  },
  {
    id: "quick-exam",
    name: "Quick exam",
    description: "One written or online exam decides it.",
    stages: ["Applied", "Exam", "Selected"],
    examStages: ["Exam"],
  },
  {
    id: "technical",
    name: "Technical",
    description: "Engineering roles with a coding round.",
    stages: ["Applied", "Technical Interview", "Coding Round", "HR Interview", "Selected"],
  },
  {
    id: "full-corporate",
    name: "Full corporate",
    description: "Screening, two interview loops and an offer.",
    stages: [
      "Applied",
      "Resume Screening",
      "Technical Interview",
      "Manager Interview",
      "Offer",
      "Hired",
    ],
  },
  {
    id: "two-exams",
    name: "Two exams",
    description: "Alternating exam and interview rounds.",
    stages: ["Applied", "Exam 1", "Interview 1", "Exam 2", "Interview 2", "Selected"],
    examStages: ["Exam 1", "Exam 2"],
  },
];

export const DEFAULT_TEMPLATE_ID = "standard";

let stageSeq = 0;
/** A fresh id for a stage the recruiter adds. Ids only need to be unique
 *  within one job. */
export function newStageId(): string {
  stageSeq += 1;
  return `stg-${Date.now().toString(36)}${stageSeq}`;
}

/** Build a pipeline from stage names: first gets the Applied id, last gets
 *  the final id, the middle get fresh ids. Middle stages named in
 *  `examStages` become exam stages with the default exam config. */
export function buildPipeline(names: string[], examStages: string[] = []): PipelineStage[] {
  return names.map((name, i) => {
    const middle = i > 0 && i < names.length - 1;
    const stage: PipelineStage = {
      id:
        i === 0
          ? APPLIED_STAGE_ID
          : i === names.length - 1
            ? FINAL_STAGE_ID
            : newStageId(),
      name,
      order: i,
    };
    return middle && examStages.includes(name) ? asExamStage(stage) : stage;
  });
}

export function pipelineFromTemplate(templateId: string): PipelineStage[] {
  const t =
    PIPELINE_TEMPLATES.find((x) => x.id === templateId) ??
    PIPELINE_TEMPLATES[0];
  return buildPipeline(t.stages, t.examStages);
}

/** Which template (if any) a pipeline still matches exactly, by names and
 *  stage types. */
export function matchTemplate(stages: PipelineStage[]): string | null {
  const list = sorted(stages);
  const names = list.map((s) => s.name.trim().toLowerCase());
  const hit = PIPELINE_TEMPLATES.find(
    (t) =>
      t.stages.length === names.length &&
      t.stages.every((n, i) => n.toLowerCase() === names[i]) &&
      t.stages.every((n, i) => (t.examStages ?? []).includes(n) === isExam(list[i]))
  );
  return hit?.id ?? null;
}

// ------------------------------------------------------------ stage type ---

export function isExam(stage: Pick<PipelineStage, "type"> | undefined): boolean {
  return stage?.type === "exam";
}

/** Turn a stage into an exam stage, keeping any config it already has. */
export function asExamStage(stage: PipelineStage): PipelineStage {
  return { ...stage, type: "exam", exam: stage.exam ?? defaultExamConfig() };
}

/** Back to a normal stage (the config is dropped). */
export function asNormalStage(stage: PipelineStage): PipelineStage {
  const next: PipelineStage = { ...stage, type: "normal" };
  delete next.exam;
  return next;
}

export function sorted(stages: PipelineStage[]): PipelineStage[] {
  return [...stages].sort((a, b) => a.order - b.order);
}

/** Re-number `order` to 0..n-1 after an add/remove/reorder. */
export function normalizeOrder(stages: PipelineStage[]): PipelineStage[] {
  return stages.map((s, i) => ({ ...s, order: i }));
}

// ------------------------------------------------------------ validation ---

export interface PipelineIssue {
  /** Stage id the issue is about, or null for the pipeline as a whole. */
  stageId: string | null;
  message: string;
}

export function validatePipeline(stages: PipelineStage[]): PipelineIssue[] {
  const issues: PipelineIssue[] = [];
  const list = sorted(stages);

  if (list.length < MIN_STAGES) {
    issues.push({
      stageId: null,
      message: "A pipeline needs at least an Applied stage and a final stage.",
    });
  }
  if (list.length > MAX_STAGES) {
    issues.push({
      stageId: null,
      message: `Keep the pipeline to ${MAX_STAGES} stages or fewer.`,
    });
  }
  if (list.length && list[0].id !== APPLIED_STAGE_ID) {
    issues.push({ stageId: null, message: "The first stage must be Applied." });
  }
  if (list.length > 1 && list[list.length - 1].id !== FINAL_STAGE_ID) {
    issues.push({
      stageId: null,
      message: "The final hiring stage must stay last.",
    });
  }

  const seen = new Map<string, string>();
  for (const s of list) {
    const name = s.name.trim();
    if (!name) {
      issues.push({ stageId: s.id, message: "Give this stage a name." });
      continue;
    }
    if (name.length > STAGE_NAME_MAX) {
      issues.push({
        stageId: s.id,
        message: `Keep stage names under ${STAGE_NAME_MAX} characters.`,
      });
    }
    const key = name.toLowerCase();
    if (key === REJECTED_STAGE_ID || key === WITHDRAWN_STAGE_ID || key === DECLINED_STAGE_ID) {
      issues.push({
        stageId: s.id,
        message: `"${name}" is added to every job automatically — pick another name.`,
      });
    }
    if (seen.has(key)) {
      issues.push({ stageId: s.id, message: "Two stages can't share a name." });
    } else {
      seen.set(key, s.id);
    }
  }

  list.forEach((s, i) => {
    if (!isExam(s)) return;
    if (i === 0 || i === list.length - 1) {
      issues.push({ stageId: s.id, message: "Applied and the final stage can't be exam stages." });
      return;
    }
    if (!s.exam) {
      issues.push({ stageId: s.id, message: "This exam stage has no exam settings." });
      return;
    }
    const first = validateExamConfig(s.exam)[0];
    if (first) issues.push({ stageId: s.id, message: first });
  });
  return issues;
}

// ------------------------------------------------------------ stage info ---

const OUTCOME_NAME: Record<string, string> = {
  [REJECTED_STAGE_ID]: "Rejected",
  [WITHDRAWN_STAGE_ID]: "Withdrawn",
  [DECLINED_STAGE_ID]: "Offer declined",
};

/** The system outcome ids, in board order. */
export const OUTCOME_STAGE_IDS = [REJECTED_STAGE_ID, WITHDRAWN_STAGE_ID, DECLINED_STAGE_ID];

/** Display info for a stage id within a job's pipeline. */
export function stageInfo(
  pipeline: PipelineStage[],
  stageId: string
): StageInfo {
  const list = sorted(pipeline);
  if (OUTCOME_STAGE_IDS.includes(stageId)) {
    return {
      id: stageId,
      name: OUTCOME_NAME[stageId],
      kind: stageId as StageKind,
      position: -1,
      total: list.length,
    };
  }
  const idx = list.findIndex((s) => s.id === stageId);
  if (idx < 0) {
    // Should never happen — pipeline edits remap applications first. Fall
    // back to Applied rather than crash a screen.
    return { id: stageId, name: "Unknown stage", kind: "applied", position: 0, total: list.length };
  }
  const kind: StageKind =
    idx === 0 ? "applied" : idx === list.length - 1 ? "final" : "active";
  return { id: stageId, name: list[idx].name, kind, position: idx, total: list.length };
}

export function isOpenKind(kind: StageKind): boolean {
  return kind === "applied" || kind === "active";
}

/** Rejected, Withdrawn and Declined — the end states outside the pipeline. */
export function isOutcomeKind(kind: StageKind): boolean {
  return kind === "rejected" || kind === "withdrawn" || kind === "declined";
}

// ----------------------------------------------------------------- moves ---

export type MoveCheck = { ok: true } | { ok: false; reason: string };

/**
 * Can an application in `fromId` be moved to `toId` on this job?
 * The adapter runs the same check, so the UI and "server" never disagree.
 */
export function checkMove(
  job: Pick<Job, "pipeline" | "status">,
  fromId: string,
  toId: string
): MoveCheck {
  if (fromId === toId) return { ok: false, reason: "The candidate is already in that stage." };

  if (job.status === "closed") {
    return { ok: false, reason: "This job is closed, so its pipeline can't change." };
  }

  const from = stageInfo(job.pipeline, fromId);
  if (isOutcomeKind(from.kind)) {
    return { ok: false, reason: `${from.name} is final — this candidate can't be moved.` };
  }
  if (from.kind === "final") {
    // The only way out of the final stage: the offer was turned down.
    if (toId === DECLINED_STAGE_ID) return { ok: true };
    return {
      ok: false,
      reason: `${from.name} is final — the candidate can only be marked as having declined the offer.`,
    };
  }
  if (toId === DECLINED_STAGE_ID) {
    return { ok: false, reason: "Only a candidate in the final stage can decline an offer." };
  }

  if (toId === WITHDRAWN_STAGE_ID) {
    return { ok: false, reason: "Only the candidate can withdraw an application." };
  }
  if (toId === REJECTED_STAGE_ID) return { ok: true };

  if (!job.pipeline.some((s) => s.id === toId)) {
    return { ok: false, reason: "That stage isn't part of this job's pipeline." };
  }
  const to = stageInfo(job.pipeline, toId);
  if (Math.abs(to.position - from.position) !== 1) {
    return {
      ok: false,
      reason: "Candidates move one stage at a time — forward or back — or can be rejected.",
    };
  }
  return { ok: true };
}

/** Moves into the final stage, Rejected or Declined are final, so they need
 *  a confirm (and get a short undo window on the board). */
export function needsConfirm(pipeline: PipelineStage[], toId: string): boolean {
  const kind = stageInfo(pipeline, toId).kind;
  return kind === "final" || kind === "rejected" || kind === "declined";
}

/** Stage ids a card may move to right now (for the no-drag stage picker). */
export function allowedTargets(
  job: Pick<Job, "pipeline" | "status">,
  fromId: string
): string[] {
  const ids = [...sorted(job.pipeline).map((s) => s.id), REJECTED_STAGE_ID, DECLINED_STAGE_ID];
  return ids.filter((id) => checkMove(job, fromId, id).ok);
}

// -------------------------------------------------------------- capacity ---

export interface CapacityState {
  confirmed: number;
  vacancies: number;
  /** confirmed ≥ vacancies */
  reached: boolean;
  /** confirmed > vacancies */
  exceeded: boolean;
}

/** Confirmed = applications sitting in the job's final stage. */
export function capacity(
  job: Pick<Job, "vacancies">,
  stageIds: string[]
): CapacityState {
  const confirmed = stageIds.filter((id) => id === FINAL_STAGE_ID).length;
  return {
    confirmed,
    vacancies: job.vacancies,
    reached: confirmed >= job.vacancies,
    exceeded: confirmed > job.vacancies,
  };
}

/**
 * Once-per-crossing notification decision.
 *   notify — reached now and not yet notified for this crossing.
 *   reset  — dropped below again: clear the marker so a later crossing fires.
 *   none   — nothing to do (avoids spamming the owner on every change).
 */
export function capacityNoticeAction(
  job: Pick<Job, "capacityNotifiedAt">,
  state: CapacityState
): "notify" | "reset" | "none" {
  if (state.reached && !job.capacityNotifiedAt) return "notify";
  if (!state.reached && job.capacityNotifiedAt) return "reset";
  return "none";
}

export function capacityMessage(jobTitle: string, state: CapacityState): string {
  const over = state.exceeded
    ? ` That is ${state.confirmed - state.vacancies} more than required.`
    : "";
  return `Required hiring capacity reached for "${jobTitle}": ${state.confirmed} of ${state.vacancies} confirmed.${over} This job is still open — review it and close it manually if no more candidates are required.`;
}

// --------------------------------------------------------- pipeline edits ---

/**
 * Removed stages that still hold applications. A pipeline edit can only be
 * saved once each of these has a destination (see StageMoves).
 */
export function occupiedRemovedStages(
  oldPipeline: PipelineStage[],
  newPipeline: PipelineStage[],
  stageIds: string[]
): { stageId: string; name: string; count: number }[] {
  const kept = new Set(newPipeline.map((s) => s.id));
  return sorted(oldPipeline)
    .filter((s) => !kept.has(s.id))
    .map((s) => ({
      stageId: s.id,
      name: s.name,
      count: stageIds.filter((id) => id === s.id).length,
    }))
    .filter((s) => s.count > 0);
}

// ------------------------------------------------------------ final close ---

export type CloseChoice =
  | { mode: "keep-all" }
  | { mode: "select"; keepIds: string[] };

export interface ClosePlan {
  /** Applications still in open stages — rejected with "position closed". */
  rejectOpen: string[];
  /** Confirmed applications the admin chose not to keep. */
  rejectConfirmed: string[];
  /** Confirmed applications that stay in the final stage. */
  keep: string[];
}

export type ClosePlanResult =
  | { ok: true; plan: ClosePlan }
  | { ok: false; reason: string };

/**
 * What the admin's final close will do. When the job is over capacity the
 * admin MUST decide: keep everyone, or pick exactly `vacancies` candidates.
 */
export function planFinalClose(
  job: Pick<Job, "vacancies" | "status">,
  apps: { id: string; stageId: string }[],
  choice: CloseChoice | null
): ClosePlanResult {
  if (job.status === "closed") {
    return { ok: false, reason: "This job is already closed." };
  }

  const confirmed = apps.filter((a) => a.stageId === FINAL_STAGE_ID).map((a) => a.id);
  const open = apps
    .filter((a) => a.stageId !== FINAL_STAGE_ID && !OUTCOME_STAGE_IDS.includes(a.stageId))
    .map((a) => a.id);
  const exceeded = confirmed.length > job.vacancies;

  if (!exceeded || choice?.mode === "keep-all") {
    return { ok: true, plan: { rejectOpen: open, rejectConfirmed: [], keep: confirmed } };
  }

  if (!choice) {
    return {
      ok: false,
      reason: `${confirmed.length} candidates are confirmed for ${job.vacancies} vacancies — choose who to keep before closing.`,
    };
  }

  const keep = [...new Set(choice.keepIds)];
  if (keep.some((id) => !confirmed.includes(id))) {
    return { ok: false, reason: "You can only keep candidates who are already confirmed." };
  }
  if (keep.length !== job.vacancies) {
    return {
      ok: false,
      reason: `Select exactly ${job.vacancies} candidate${job.vacancies === 1 ? "" : "s"} to keep (${keep.length} selected).`,
    };
  }
  return {
    ok: true,
    plan: {
      rejectOpen: open,
      rejectConfirmed: confirmed.filter((id) => !keep.includes(id)),
      keep,
    },
  };
}
