// Job data hooks. Pages call these and never touch the adapter directly.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  cancelJobCloseRequest,
  createJob,
  finalizeJobClose,
  getAllJobs,
  getJob,
  getJobLocations,
  getJobOverview,
  getJobs,
  getRecruiterJobs,
  requestJobClose,
  updateJob,
  type AdminJobFilters,
  type JobFilters,
} from "../lib/api";
import type { CloseChoice } from "@shared/pipeline";
import type { JobInput, StageMoves } from "@shared/types";
import { invalidateHiring, qk } from "./queryKeys";
import { useSessionStore } from "../stores/sessionStore";

/** One page of the public board (filters and the page number are part of the key). */
export function useJobs(filters: JobFilters = {}) {
  return useQuery({
    queryKey: qk.jobs(filters),
    queryFn: () => getJobs(filters),
    // Keep the previous grid on screen while a new filter or page loads, so the
    // page doesn't flash a skeleton on every keystroke (rules.md Rule 2).
    placeholderData: (prev) => prev,
  });
}

/** One job, as the signed-in user may see it (drafts: owner/admin only). */
export function useJob(id: string | undefined) {
  // The answer depends on who asks, so the key carries the viewer.
  const viewerId = useSessionStore((s) => s.user?.id);
  return useQuery({
    queryKey: [...qk.job(id ?? ""), viewerId ?? ""],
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
    queryFn: () => getRecruiterJobs(),
    enabled: Boolean(recruiterId),
  });
}

/** Admin oversight: every job of the signed-in admin's company. */
export function useAllJobs(filters: AdminJobFilters = {}) {
  const adminId = useSessionStore((s) => s.user?.id);
  return useQuery({
    queryKey: [...qk.adminJobs(filters), adminId ?? ""],
    queryFn: () => getAllJobs(filters),
    enabled: Boolean(adminId),
    placeholderData: (prev) => prev,
  });
}

export function useJobOverview(id: string | undefined) {
  const adminId = useSessionStore((s) => s.user?.id);
  return useQuery({
    queryKey: qk.jobOverview(id ?? ""),
    queryFn: () => getJobOverview(id as string),
    enabled: Boolean(id && adminId),
  });
}

export function useCreateJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: JobInput) => createJob(input),
    onSuccess: () => invalidateHiring(qc),
  });
}

export function useUpdateJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
      stageMoves,
    }: {
      id: string;
      input: Partial<JobInput>;
      stageMoves?: StageMoves;
    }) => updateJob(id, input, stageMoves),
    onSuccess: () => invalidateHiring(qc),
  });
}

/** Owner recruiter: ask an admin to close the job. */
export function useRequestJobClose() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => requestJobClose(id),
    onSuccess: () => invalidateHiring(qc),
  });
}

export function useCancelJobClose() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => cancelJobCloseRequest(id),
    onSuccess: () => invalidateHiring(qc),
  });
}

/** Admin: the final close. */
export function useFinalizeJobClose() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, choice }: { id: string; choice: CloseChoice | null }) =>
      finalizeJobClose(id, choice),
    onSuccess: () => invalidateHiring(qc),
  });
}
