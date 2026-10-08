// Shared test fixtures: the two example jobs from the requirements.
//   Job A: Applied → Exam → Selected
//   Job B: Applied → Technical Interview → Coding Round → HR Interview → Selected

import type { ApiError } from "../lib/api";
import { applyToJob, createJob } from "./hiring";
import { db } from "./fake-server/store";
import { fakeGetNotifications } from "./fake-server/notifications";
import { buildPipeline, pipelineFromTemplate } from "@shared/pipeline";
import { mockTemplates } from "@shared/demo/mockPlatform";
import type { Job, JobInput, User } from "@shared/types";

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

/** Every email the fake server "sent", newest first (no email ever leaves a test). */
export const outbox = () => db.outbox;

/** A user's notifications as their bell would list them — read straight from
 *  the fake server, for tests that check who was told what. */
export const notificationsOf = async (userId: string) => fakeGetNotifications(userId);

/** The 6-digit code in the newest email sent to `to`. */
export async function latestCode(to: string): Promise<string> {
  const mail = outbox().find((m) => m.to === to.toLowerCase() && /\d{6}/.test(m.subject));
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

/** One seeded user per role, for tests that need a signed-in session. (The
 *  super-admin is never among them: it enters only through the hidden gate.) */
export type DemoRole = Exclude<User["role"], "superadmin">;
export const DEMO_USERS: Record<DemoRole, User> = {
  candidate: {
    id: "u-cand-1",
    name: "Priya Sharma",
    email: "priya@example.com",
    role: "candidate",
    status: "active",
    companyId: null,
    createdAt: "2026-05-02T09:00:00.000Z",
  },
  recruiter: {
    id: "u-rec-1",
    name: "Amit Verma",
    email: "amit@hirelens.com",
    role: "recruiter",
    status: "active",
    companyId: "co-1",
    company: "HireLens Labs",
    createdAt: "2026-03-11T09:00:00.000Z",
  },
  admin: {
    id: "u-admin-1",
    name: "Neha Kapoor",
    email: "neha@hirelens.com",
    role: "admin",
    status: "active",
    companyId: "co-1",
    company: "HireLens Labs",
    createdAt: "2026-01-05T09:00:00.000Z",
  },
};