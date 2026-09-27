// Shared test fixtures: the two example jobs from the requirements.
//   Job A: Applied → Exam → Selected
//   Job B: Applied → Technical Interview → Coding Round → HR Interview → Selected

import { applyToJob, createJob } from "../lib/api";
import { buildPipeline } from "../lib/pipeline";
import type { Job, JobInput } from "../types";

export function jobInput(
  title: string,
  stages: string[],
  overrides: Partial<JobInput> = {}
): JobInput {
  return {
    title,
    company: "HireLens",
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
