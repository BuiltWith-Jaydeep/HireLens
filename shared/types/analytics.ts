// Aggregated, ROLE-SCOPED analytics shapes.
// Scoping happens in the query (a recruiter's call is filtered to their own id),
// never by fetching everything and hiding rows (pages-and-dataflow.md Scenario F).
//
// Every job has its own pipeline, so cross-job charts count PROGRESS BUCKETS
// (Applied / In progress / Selected / Rejected / Withdrawn / Offer declined). A single job's
// real stages are shown by the per-job view (JobPipelineAnalytics).

import type { ProgressBucket, StageKind } from "./application.js";

/** How many applications sit in one progress bucket. */
export interface BucketCount {
  bucket: ProgressBucket;
  label: string;
  count: number;
}

/** Average days applications spend in one bucket. */
export interface BucketTime {
  bucket: ProgressBucket;
  label: string;
  avgDays: number;
}

/** One of a single job's real stages. */
export interface JobStageStat {
  stageId: string;
  name: string;
  kind: StageKind;
  position: number;
  count: number;
  avgDays: number;
}

export interface JobPipelineAnalytics {
  jobId: string;
  jobTitle: string;
  vacancies: number;
  confirmed: number;
  stages: JobStageStat[];
}

/** Applications received per job (recruiter view). */
export interface ApplicantsPerJob {
  jobId: string;
  jobTitle: string;
  applicants: number;
}

/** Applications received over time, for the trend chart. */
export interface TrendPoint {
  /** Short date label. */
  date: string;
  applications: number;
}

export interface RecruiterAnalytics {
  openJobs: number;
  totalApplications: number;
  inProgress: number;
  confirmed: number;
  bucketCounts: BucketCount[];
  bucketTime: BucketTime[];
  applicantsPerJob: ApplicantsPerJob[];
  trend: TrendPoint[];
}

export interface OrgAnalytics {
  totalJobs: number;
  totalApplications: number;
  totalHires: number;
  totalRecruiters: number;
  bucketCounts: BucketCount[];
  trend: TrendPoint[];
  /** Per-recruiter breakdown — admin-only oversight. The closed jobs of
   *  deleted recruiters come as one last row (`former`), so the rows add up
   *  to the totals. */
  recruiterBreakdown: {
    former?: true;
    recruiterId: string;
    recruiterName: string;
    jobs: number;
    applications: number;
    hires: number;
  }[];
}
