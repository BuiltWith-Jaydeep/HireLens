// Centralised TanStack Query keys so invalidation is never guesswork.

import type { QueryClient } from "@tanstack/react-query";

export const qk = {
  jobs: (filters?: unknown) => ["jobs", filters ?? {}] as const,
  job: (id: string) => ["job", id] as const,
  jobLocations: () => ["job-locations"] as const,
  recruiterJobs: (recruiterId: string) => ["recruiter-jobs", recruiterId] as const,
  adminJobs: (filters?: unknown) => ["admin-jobs", filters ?? {}] as const,
  jobOverview: (id: string) => ["job-overview", id] as const,

  applications: (jobId: string) => ["applications", jobId] as const,
  myApplications: (candidateId: string) => ["my-applications", candidateId] as const,
  application: (id: string) => ["application", id] as const,
  recruiterApplications: (recruiterId: string) =>
    ["recruiter-applications", recruiterId] as const,

  evaluations: (applicationId: string) => ["evaluations", applicationId] as const,
  similarResumes: (applicationId: string) => ["similar-resumes", applicationId] as const,
  candidateDetails: (applicationId: string) => ["candidate-details", applicationId] as const,

  examResults: (jobId: string) => ["exam-results", jobId] as const,
  examImports: (jobId: string) => ["exam-imports", jobId] as const,

  notifications: (userId: string) => ["notifications", userId] as const,
  emailUpdates: (userId: string) => ["email-updates", userId] as const,

  recruiterAnalytics: (recruiterId: string) =>
    ["recruiter-analytics", recruiterId] as const,
  jobAnalytics: (jobId: string) => ["job-analytics", jobId] as const,
  orgAnalytics: () => ["org-analytics"] as const,

  users: () => ["users"] as const,
  recruiters: () => ["recruiters"] as const,
  recruiter: (id: string) => ["recruiter", id] as const,
  profile: (userId: string) => ["profile", userId] as const,

  signupOptions: () => ["signup-options"] as const,
  recruiterRequests: () => ["recruiter-requests"] as const,
  myCompany: () => ["my-company"] as const,
  templates: (userId: string) => ["templates", userId] as const,
  audit: () => ["audit"] as const,
  platformOverview: () => ["platform-overview"] as const,
  companyRequests: () => ["company-requests"] as const,
  companies: () => ["companies"] as const,
  industries: () => ["industries"] as const,
  lookups: () => ["lookups"] as const,
  timerSettings: () => ["timer-settings"] as const,
  aiUsage: () => ["ai-usage"] as const,
  emailUsage: () => ["email-usage"] as const,
  health: () => ["health"] as const,

  // Search (B13a + B13b). The answers depend on who asks, so keys carry the viewer.
  paletteJobs: (viewerId: string, q: string) => ["palette-jobs", viewerId, q] as const,
  openableJobs: (viewerId: string, ids: string[]) => ["openable-jobs", viewerId, ids.join(",")] as const,
  applicantSearch: (jobId: string, q: string) => ["applicant-search", jobId, q] as const,
  candidateSearch: (viewerId: string, q: string, page: number) => ["candidate-search", viewerId, q, page] as const,
  recommendedJobs: (candidateId: string) => ["recommended-jobs", candidateId] as const,
  similarJobs: (jobId: string) => ["similar-jobs", jobId] as const,

  requestStatus: (ticket: string) => ["request-status", ticket] as const,
};

/**
 * Anything that changes a job or an application's stage ripples into
 * capacity, notifications, dashboards and analytics for every role — refresh
 * all of them so no screen shows a stale count.
 */
const HIRING_KEYS = [
  "job",
  "jobs",
  "recruiter-jobs",
  "admin-jobs",
  "job-overview",
  "applications",
  "my-applications",
  "application",
  "recruiter-applications",
  "notifications",
  "recruiter-analytics",
  "job-analytics",
  "org-analytics",
  "recruiters",
  "recruiter",
  "exam-results",
  "exam-imports",
  "palette-jobs",
  "openable-jobs",
  "candidate-search",
  "recommended-jobs",
  "similar-jobs",
];

export function invalidateHiring(qc: QueryClient) {
  for (const key of HIRING_KEYS) {
    qc.invalidateQueries({ queryKey: [key] });
  }
}

/**
 * The same, without the bell's own list — for when the bell's poll finds a new
 * notice: somebody else changed something this user is looking at (a move, a
 * withdrawal, a new applicant), so the open screens are read again.
 */
export function invalidateHiringScreens(qc: QueryClient) {
  for (const key of HIRING_KEYS) {
    if (key !== "notifications") qc.invalidateQueries({ queryKey: [key] });
  }
}
