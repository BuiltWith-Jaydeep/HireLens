// Aggregated, ROLE-SCOPED analytics shapes.
// Scoping happens in the query (a recruiter's call is filtered to their own id),
// never by fetching everything and hiding rows (pages-and-dataflow.md Scenario F).

import type { Stage } from "./application";

/** One bar/slice: how many applications sit in a given stage. */
export interface StageCount {
  stage: Stage;
  label: string;
  count: number;
}

/** Average days an application spends in each stage. */
export interface TimeInStage {
  stage: Stage;
  label: string;
  avgDays: number;
}

/** Applications received per job (recruiter view). */
export interface ApplicantsPerJob {
  jobId: string;
  jobTitle: string;
  applicants: number;
}

/** Applications received over time, for the trend chart. */
export interface TrendPoint {
  /** ISO date (YYYY-MM-DD) or a short month label. */
  date: string;
  applications: number;
}

export interface RecruiterAnalytics {
  openJobs: number;
  totalApplications: number;
  inInterview: number;
  hired: number;
  stageCounts: StageCount[];
  timeInStage: TimeInStage[];
  applicantsPerJob: ApplicantsPerJob[];
  trend: TrendPoint[];
}

export interface OrgAnalytics {
  totalJobs: number;
  totalApplications: number;
  totalHires: number;
  totalRecruiters: number;
  stageCounts: StageCount[];
  trend: TrendPoint[];
  /** Per-recruiter breakdown — admin-only oversight. */
  recruiterBreakdown: {
    recruiterId: string;
    recruiterName: string;
    jobs: number;
    applications: number;
    hires: number;
  }[];
}
