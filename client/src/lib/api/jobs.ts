// Job endpoints. One function per future REST endpoint.
// TODO(backend): swap each body for fetch(`${import.meta.env.VITE_API_URL}/...`).
// Signatures stay identical, so no page component changes (architecture.md §3).

import type { Job, JobInput, JobStatus, JobType } from "../../types";
import { ApiError, clone, latency, maybeFail, nextId } from "./client";
import { db } from "./store";

export interface JobFilters {
  /** Free-text match over title, company and location. */
  q?: string;
  location?: string;
  type?: JobType | "all";
}

/** GET /api/jobs — public list; only PUBLISHED jobs are ever returned. */
export async function getJobs(filters: JobFilters = {}): Promise<Job[]> {
  await latency();
  maybeFail("load the job list", "Retry in a moment.");

  const q = filters.q?.trim().toLowerCase() ?? "";
  const loc = filters.location?.trim().toLowerCase() ?? "";
  const type = filters.type && filters.type !== "all" ? filters.type : null;

  const rows = db.jobs
    .filter((j) => j.status === "published")
    .filter((j) =>
      q
        ? `${j.title} ${j.company} ${j.location} ${j.description}`
            .toLowerCase()
            .includes(q)
        : true
    )
    .filter((j) => (loc ? j.location.toLowerCase().includes(loc) : true))
    .filter((j) => (type ? j.type === type : true))
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));

  return clone(rows);
}

/** GET /api/jobs/:id — public. Returns any status so a recruiter can preview. */
export async function getJob(id: string): Promise<Job> {
  await latency();
  maybeFail("load this job", "Retry in a moment.");

  const job = db.jobs.find((j) => j.id === id);
  if (!job) {
    throw new ApiError(
      "We couldn't find that job — it may have been closed or removed.",
      404,
      "Browse the open roles instead."
    );
  }
  return clone(job);
}

/** GET /api/recruiters/:id/jobs — a recruiter's own postings (all statuses). */
export async function getRecruiterJobs(recruiterId: string): Promise<Job[]> {
  await latency();
  maybeFail("load your jobs", "Retry in a moment.");

  const rows = db.jobs
    .filter((j) => j.postedByRecruiterId === recruiterId)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  return clone(rows);
}

/** The distinct locations across published jobs — powers the filter dropdown. */
export async function getJobLocations(): Promise<string[]> {
  await latency(120, 240);
  const set = new Set(
    db.jobs.filter((j) => j.status === "published").map((j) => j.location)
  );
  return [...set].sort();
}

/** POST /api/jobs */
export async function createJob(
  input: JobInput,
  recruiterId: string
): Promise<Job> {
  await latency(420, 760);
  maybeFail("save this job", "Your changes were not lost — try saving again.");

  const job: Job = {
    id: nextId("job"),
    title: input.title,
    description: input.description,
    responsibilities: [],
    requirements: [],
    company: "HireLens",
    location: input.location,
    type: input.type,
    salaryMin: input.salaryMin,
    salaryMax: input.salaryMax,
    status: input.status,
    postedByRecruiterId: recruiterId,
    createdAt: new Date().toISOString(),
  };
  db.jobs.unshift(job);
  return clone(job);
}

/** PATCH /api/jobs/:id */
export async function updateJob(
  id: string,
  input: Partial<JobInput>
): Promise<Job> {
  await latency(420, 760);
  maybeFail("save this job", "Your changes were not lost — try saving again.");

  const job = db.jobs.find((j) => j.id === id);
  if (!job) {
    throw new ApiError(
      "We couldn't find that job — it may have been removed.",
      404,
      "Go back to your job list."
    );
  }
  Object.assign(job, input);
  return clone(job);
}

/** PATCH /api/jobs/:id/status — used by the Close-job confirm modal. */
export async function setJobStatus(
  id: string,
  status: JobStatus
): Promise<Job> {
  await latency(300, 560);
  maybeFail("update this job", "Try again in a moment.");

  const job = db.jobs.find((j) => j.id === id);
  if (!job) {
    throw new ApiError(
      "We couldn't find that job — it may have been removed.",
      404,
      "Go back to your job list."
    );
  }
  job.status = status;
  return clone(job);
}
