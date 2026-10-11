// Request shapes of the hiring routes (phases.md B10 + B11): jobs, pipelines,
// applications and evaluations. The rules with a message of their own (the
// job form, the pipeline, a move) are checked in the services with the shared
// code the UI uses; these schemas only bound what a request may carry.

import { z } from "zod";
import { NOTE_MAX_LENGTH } from "../types/evaluation.js";
import { COVER_NOTE_MAX } from "./formSchemas.js";
import { DESCRIPTION_MAX, LIST_ITEM_MAX, LIST_MAX, VACANCIES_MAX } from "./jobSchema.js";
import { uploadKey } from "./upload.js";

/** Jobs on one page of the public board (owner decision 2026-10-03: numbered pages). */
export const JOBS_PAGE_SIZE = 24;
/** Applications one candidate may send in 24 hours (owner decision 2026-10-03). */
export const APPLICATIONS_PER_DAY = 10;
/** Longest optional reason accepted when an offer is declined. */
export const DECLINE_REASON_MAX = 300;
/** Longest optional reason a recruiter may give when rejecting a candidate
 *  (owner decision 2026-10-03). The candidate reads it. */
export const REJECTION_REASON_MAX = 300;
/** What a rejection says when the recruiter gives no reason. */
export const DEFAULT_REJECTION_REASON = "Not selected for this role.";

const JOB_TYPES = ["full-time", "part-time", "internship", "contract"] as const;
const JOB_STATUSES = ["draft", "published", "closing", "closed"] as const;
const id = z.string().min(1).max(100);

// -------------------------------------------------------------- job lists ---

/** GET /api/jobs?q=&location=&type=&page=&smart= — `smart=1` also asks for
 *  jobs that match the MEANING of `q` (B13b); it is ignored for a guest. */
export const jobListQuerySchema = z.object({
  q: z.string().trim().max(100, "That search is too long.").optional(),
  location: z.string().trim().max(100).optional(),
  type: z.enum([...JOB_TYPES, "all"]).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  smart: z.literal("1").optional(),
});
export type JobListQuery = z.infer<typeof jobListQuerySchema>;

/** GET /api/admin/jobs?q=&status=&ownerId= */
export const adminJobsQuerySchema = z.object({
  q: z.string().trim().max(100, "That search is too long.").optional(),
  status: z.enum([...JOB_STATUSES, "all"]).optional(),
  ownerId: id.optional(),
});
export type AdminJobsQuery = z.infer<typeof adminJobsQuerySchema>;

// ---------------------------------------------------------------- the job ---

const examConfig = z.object({
  examName: z.string().trim().max(80).optional(),
  maxMarks: z.number().nullable(),
  passPercent: z.number().nullable(),
  categories: z
    .array(z.object({ id: z.string().min(1).max(60), name: z.string().max(60), minPercent: z.number() }))
    .max(12),
  eligibility: z.enum(["in-stage", "reached", "any"]),
});

/** One stage as the pipeline builder sends it. Names, order and the exam
 *  settings are judged by validatePipeline (its messages are the UI's). */
const stage = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, "That pipeline isn't valid."),
  name: z.string().max(200),
  order: z.number().int().min(0).max(100),
  type: z.enum(["normal", "exam"]).optional(),
  exam: examConfig.optional(),
});

const list = z.array(z.string().max(LIST_ITEM_MAX * 2)).max(LIST_MAX * 2);

/** What a job save may carry. A draft needs only its title; everything else
 *  is checked with the form's own schema when the job is (or gets) published. */
const jobFields = z.object({
  title: z.string().max(200),
  description: z.string().max(DESCRIPTION_MAX * 2),
  responsibilities: list,
  requirements: list,
  location: z.string().max(200),
  type: z.enum(JOB_TYPES),
  salaryMin: z.number().int().min(0).max(2_000_000_000).nullable(),
  salaryMax: z.number().int().min(0).max(2_000_000_000).nullable(),
  vacancies: z.number().int().min(1).max(VACANCIES_MAX),
  pipeline: z.array(stage).max(20),
  status: z.enum(["draft", "published"]),
});

/** POST /api/jobs — the form's `company` field is dropped: the company is the
 *  recruiter's own (S12). */
export const jobCreateSchema = jobFields;
export type JobCreateBody = z.infer<typeof jobCreateSchema>;

/** PATCH /api/jobs/:id — any of the fields, plus where the applicants of each
 *  removed stage go. */
export const jobUpdateSchema = z.object({
  input: jobFields.partial(),
  stageMoves: z.record(z.string().max(40), z.string().max(40)).default({}),
});
export type JobUpdateBody = z.infer<typeof jobUpdateSchema>;

/** PATCH /api/admin/jobs/:id/close — the choice is needed only over capacity. */
export const jobCloseSchema = z.object({
  choice: z
    .discriminatedUnion("mode", [
      z.object({ mode: z.literal("keep-all") }),
      z.object({ mode: z.literal("select"), keepIds: z.array(id).max(VACANCIES_MAX) }),
    ])
    .nullable()
    .default(null),
});
export type JobCloseBody = z.infer<typeof jobCloseSchema>;

// ----------------------------------------------------------- applications ---

/** POST /api/applications — `resumeKey` is a checked upload; left out, the
 *  resume on the candidate's profile is used. */
export const applyBodySchema = z.object({
  jobId: id,
  coverNote: z.string().trim().max(COVER_NOTE_MAX, `Keep your note under ${COVER_NOTE_MAX} characters.`).optional(),
  resumeKey: uploadKey.optional(),
});
export type ApplyBody = z.infer<typeof applyBodySchema>;

/** PATCH /api/applications/:id/stage — `fromStageId` is the stage the board
 *  showed the card in: a card somebody else moved meanwhile answers 409.
 *  `reason` is used for a move to Rejected or to Offer declined. */
export const moveBodySchema = z.object({
  stageId: z.string().min(1).max(40),
  fromStageId: z.string().min(1).max(40).optional(),
  reason: z.string().max(2000).optional(),
});
export type MoveBody = z.infer<typeof moveBodySchema>;

/** PATCH /api/applications/:id/decline */
export const declineBodySchema = z.object({ reason: z.string().max(2000).optional() });

/** POST /api/evaluations — who wrote it and in which stage come from the
 *  session and the database, never from the body. */
export const evaluationBodySchema = z.object({
  applicationId: id,
  score: z.number({ error: "A score must be between 1 and 10." }).int("A score must be between 1 and 10."),
  // Not empty: the database refuses a blank note (Evaluation_note_check), which
  // would otherwise surface as a 500. The form asks for 10 characters.
  note: z
    .string()
    .trim()
    .min(1, "Add a short note about this candidate.")
    .max(NOTE_MAX_LENGTH, `Keep the note under ${NOTE_MAX_LENGTH} characters.`),
});
export type EvaluationBody = z.infer<typeof evaluationBodySchema>;
