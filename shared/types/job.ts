// Job posting model. Mirrors architecture.md §6 so the Prisma schema can be
// generated from it later without renaming fields.
//
// Each job OWNS its hiring pipeline (an ordered list of stages). There is no
// global stage list: the Kanban board renders exactly the stages of the job it
// shows. See lib/pipeline.ts for the rules that operate on it.

import type { ExamConfig, StageType } from "./exam.js";

export type JobType = "full-time" | "part-time" | "internship" | "contract";

/**
 * draft     — only the owner sees it.
 * published — on the job board, accepting applications.
 * closing   — the owner asked to close it: hidden from the board and no new
 *             applications, but the pipeline is still workable until an admin
 *             finalizes the close.
 * closed    — final. Set only by an admin.
 */
export type JobStatus = "draft" | "published" | "closing" | "closed";

/** One stage of a job's pipeline. `id` is stable: renaming or reordering a
 *  stage never changes which applications sit in it. */
export interface PipelineStage {
  id: string;
  name: string;
  /** 0-based position. The first stage is always Applied, the last is the
   *  job's final (hiring) stage. */
  order: number;
  /** "exam" makes this a configurable exam stage (middle stages only).
   *  Omitted = "normal", so older pipelines need no migration. */
  type?: StageType;
  /** Present when type = "exam". */
  exam?: ExamConfig;
}

export interface Job {
  id: string;
  title: string;
  /** Long-form description shown on the detail page. */
  description: string;
  /** Bullet lists rendered on the job detail page. */
  responsibilities: string[];
  requirements: string[];
  /** The company that owns the job. Every job read and write is scoped by it. */
  companyId: string;
  /** Display copy of the company's name, set from `companyId` by the API
   *  (never typed by the recruiter — S12). */
  company: string;
  location: string;
  type: JobType;
  /** Salary is optional (UML); when both are set, max ≥ min. */
  salaryMin: number | null;
  salaryMax: number | null;
  /** How many candidates the job needs (UML `vacancies`). Reaching it never
   *  closes the job — it only notifies the owner and admins. */
  vacancies: number;
  /** This job's own hiring pipeline, ordered. */
  pipeline: PipelineStage[];
  status: JobStatus;
  /** The job owner (UML: each recruiter sees only their own jobs). */
  postedByRecruiterId: string;
  createdAt: string;
  /** When the owner asked to close it (status = closing). */
  closeRequestedAt?: string | null;
  /** When an admin finalized the close (status = closed). */
  closedAt?: string | null;
  /** Set when the capacity-reached notice fires; cleared when the confirmed
   *  count drops below the vacancies again, so the notice fires once per
   *  crossing and never on every render. */
  capacityNotifiedAt?: string | null;
}

/** A job as the public board, a guest, a candidate or another company sees it:
 *  who owns it and the two internal timestamps are for its own company only
 *  (audit GB-016). */
export type PublicJob = Omit<Job, "postedByRecruiterId" | "closeRequestedAt" | "capacityNotifiedAt">;

/** Payload for the create/edit job form (Zod-validated in lib/validation). */
export interface JobInput {
  title: string;
  description: string;
  responsibilities: string[];
  requirements: string[];
  company: string;
  location: string;
  type: JobType;
  salaryMin: number | null;
  salaryMax: number | null;
  vacancies: number;
  pipeline: PipelineStage[];
  /** The two save actions: Save as draft / Publish. */
  status: "draft" | "published";
}

/** When a pipeline edit removes stages that still hold applications, every
 *  removed stage id must map to the stage its applicants move into. */
export type StageMoves = Record<string, string>;

export const JOB_TYPE_LABEL: Record<JobType, string> = {
  "full-time": "Full-time",
  "part-time": "Part-time",
  internship: "Internship",
  contract: "Contract",
};

export const JOB_STATUS_LABEL: Record<JobStatus, string> = {
  draft: "Draft",
  published: "Published",
  closing: "Closing — awaiting admin",
  closed: "Closed",
};
