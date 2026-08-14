// Centralised TanStack Query keys so invalidation is never guesswork.

export const qk = {
  jobs: (filters?: unknown) => ["jobs", filters ?? {}] as const,
  job: (id: string) => ["job", id] as const,
  jobLocations: () => ["job-locations"] as const,
  recruiterJobs: (recruiterId: string) => ["recruiter-jobs", recruiterId] as const,

  applications: (jobId: string) => ["applications", jobId] as const,
  myApplications: (candidateId: string) => ["my-applications", candidateId] as const,
  application: (id: string) => ["application", id] as const,
  recruiterApplications: (recruiterId: string) =>
    ["recruiter-applications", recruiterId] as const,

  evaluations: (applicationId: string) => ["evaluations", applicationId] as const,

  notifications: (userId: string) => ["notifications", userId] as const,

  recruiterAnalytics: (recruiterId: string) =>
    ["recruiter-analytics", recruiterId] as const,
  orgAnalytics: () => ["org-analytics"] as const,

  users: () => ["users"] as const,
  profile: (userId: string) => ["profile", userId] as const,
};
