// Job data hooks. Pages call these and never touch the adapter directly.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createJob,
  getJob,
  getJobLocations,
  getJobs,
  getRecruiterJobs,
  setJobStatus,
  updateJob,
  type JobFilters,
} from "../lib/api";
import type { JobInput, JobStatus } from "../types";
import { qk } from "./queryKeys";

export function useJobs(filters: JobFilters = {}) {
  return useQuery({
    queryKey: qk.jobs(filters),
    queryFn: () => getJobs(filters),
    // Keep the previous grid on screen while a new filter loads, so the page
    // doesn't flash a skeleton on every keystroke (rules.md Rule 2).
    placeholderData: (prev) => prev,
  });
}

export function useJob(id: string | undefined) {
  return useQuery({
    queryKey: qk.job(id ?? ""),
    queryFn: () => getJob(id as string),
    enabled: Boolean(id),
  });
}

export function useJobLocations() {
  return useQuery({
    queryKey: qk.jobLocations(),
    queryFn: getJobLocations,
    staleTime: 5 * 60 * 1000,
  });
}

export function useRecruiterJobs(recruiterId: string | undefined) {
  return useQuery({
    queryKey: qk.recruiterJobs(recruiterId ?? ""),
    queryFn: () => getRecruiterJobs(recruiterId as string),
    enabled: Boolean(recruiterId),
  });
}

export function useCreateJob(recruiterId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: JobInput) => createJob(input, recruiterId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.recruiterJobs(recruiterId) });
      qc.invalidateQueries({ queryKey: ["jobs"] });
    },
  });
}

export function useUpdateJob(recruiterId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<JobInput> }) =>
      updateJob(id, input),
    onSuccess: (job) => {
      qc.invalidateQueries({ queryKey: qk.recruiterJobs(recruiterId) });
      qc.invalidateQueries({ queryKey: qk.job(job.id) });
      qc.invalidateQueries({ queryKey: ["jobs"] });
    },
  });
}

export function useSetJobStatus(recruiterId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: JobStatus }) =>
      setJobStatus(id, status),
    onSuccess: (job) => {
      qc.invalidateQueries({ queryKey: qk.recruiterJobs(recruiterId) });
      qc.invalidateQueries({ queryKey: qk.job(job.id) });
      qc.invalidateQueries({ queryKey: ["jobs"] });
    },
  });
}
