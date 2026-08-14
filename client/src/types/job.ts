// Job posting model. Mirrors architecture.md §6 exactly so the Prisma schema
// can be generated from it later without renaming fields.

export type JobType = "full-time" | "part-time" | "internship" | "contract";
export type JobStatus = "draft" | "published" | "closed";

export interface Job {
  id: string;
  title: string;
  /** Long-form markdown-ish description shown on the detail page. */
  description: string;
  /** Bullet lists rendered on the job detail page. */
  responsibilities: string[];
  requirements: string[];
  company: string;
  location: string;
  type: JobType;
  salaryMin: number;
  salaryMax: number;
  status: JobStatus;
  postedByRecruiterId: string;
  createdAt: string;
}

/** Payload for the create/edit job form (Zod-validated in lib/validation). */
export interface JobInput {
  title: string;
  description: string;
  location: string;
  type: JobType;
  salaryMin: number;
  salaryMax: number;
  status: JobStatus;
}

export const JOB_TYPE_LABEL: Record<JobType, string> = {
  "full-time": "Full-time",
  "part-time": "Part-time",
  internship: "Internship",
  contract: "Contract",
};

export const JOB_STATUS_LABEL: Record<JobStatus, string> = {
  draft: "Draft",
  published: "Published",
  closed: "Closed",
};
