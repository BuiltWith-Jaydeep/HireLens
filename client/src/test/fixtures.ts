// Shared test fixtures: the two example jobs from the requirements.
//   Job A: Applied → Exam → Selected
//   Job B: Applied → Technical Interview → Coding Round → HR Interview → Selected

import { applyToJob, createJob, getOutbox, type ApiError } from "../lib/api";
import { buildPipeline, pipelineFromTemplate } from "@shared/pipeline";
import { mockTemplates } from "@shared/demo/mockPlatform";
import type { Job, JobInput } from "@shared/types";

export function jobInput(
  title: string,
  stages: string[],
  overrides: Partial<JobInput> = {}
): JobInput {
  return {
    title,
    company: "HireLens Labs",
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
    ...overrides,
  };
}

export const STAGES_A = ["Applied", "Exam", "Selected"];
export const STAGES_B = ["Applied", "Technical Interview", "Coding Round", "HR Interview", "Selected"];

export async function createJobs(recruiterId = "u-rec-1") {
  const a = await createJob(jobInput("Job A", STAGES_A, { vacancies: 2 }), recruiterId);
  const b = await createJob(jobInput("Job B", STAGES_B, { vacancies: 5 }), recruiterId);
  return { a, b };
}

/** Candidates from the seed who have no application to brand-new jobs. */
export const CANDIDATES = [
  ["u-cand-1", "Priya Sharma"],
  ["u-cand-2", "Rohan Mehta"],
  ["u-cand-3", "Ananya Rao"],
  ["u-cand-4", "Vikram Singh"],
  ["u-cand-5", "Meera Joshi"],
  ["u-cand-6", "Arjun Desai"],
  ["u-cand-7", "Kavya Menon"],
] as const;

export async function applyMany(job: Job, count: number) {
  const out = [];
  for (const [id, name] of CANDIDATES.slice(0, count)) {
    out.push(
      await applyToJob({
        jobId: job.id,
        candidateId: id,
        candidateName: name,
        candidateEmail: `${id}@example.com`,
        resumeFileName: `${name.split(" ")[0].toLowerCase()}-resume.pdf`,
        resumeSizeBytes: 300000,
      })
    );
  }
  return out;
}

export const stageId = (job: Job, name: string) => job.pipeline.find((s) => s.name === name)!.id;

/** The 6-digit code in the newest email sent to `to` (the Dev inbox). */
export async function latestCode(to: string): Promise<string> {
  const mail = (await getOutbox()).find((m) => m.to === to.toLowerCase() && /\d{6}/.test(m.subject));
  if (!mail) throw new Error(`no code emailed to ${to}`);
  return mail.subject.match(/(\d{6})/)![1];
}

/** The ApiError a call is refused with (fails the test if it succeeds). */
export async function refusal(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (err) {
    return err as ApiError;
  }
  throw new Error("expected the call to be refused");
}

/** The seeded GLOBAL pipeline templates (the rows the app loads from the
 *  PipelineTemplate table), for component tests that render the builder. */
export const GLOBAL_TEMPLATES = mockTemplates.filter((t) => t.scope === "global");

/** A pipeline built from the seeded global template with this id. */
export function fromTemplate(id: string) {
  const t = GLOBAL_TEMPLATES.find((x) => x.id === id);
  if (!t) throw new Error(`no seeded template ${id}`);
  return pipelineFromTemplate(t);
}
