// Application hooks, including the OPTIMISTIC Kanban stage change.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  applyToJob,
  getApplication,
  getApplications,
  getMyApplications,
  getRecruiterApplications,
  updateApplicationStage,
  withdrawApplication,
  type ApplyInput,
} from "../lib/api";
import type { Application, Stage } from "../types";
import { qk } from "./queryKeys";

export function useApplications(jobId: string | undefined) {
  return useQuery({
    queryKey: qk.applications(jobId ?? ""),
    queryFn: () => getApplications(jobId as string),
    enabled: Boolean(jobId),
  });
}

export function useMyApplications(candidateId: string | undefined) {
  return useQuery({
    queryKey: qk.myApplications(candidateId ?? ""),
    queryFn: () => getMyApplications(candidateId as string),
    enabled: Boolean(candidateId),
  });
}

export function useApplication(id: string | undefined) {
  return useQuery({
    queryKey: qk.application(id ?? ""),
    queryFn: () => getApplication(id as string),
    enabled: Boolean(id),
  });
}

export function useRecruiterApplications(recruiterId: string | undefined) {
  return useQuery({
    queryKey: qk.recruiterApplications(recruiterId ?? ""),
    queryFn: () => getRecruiterApplications(recruiterId as string),
    enabled: Boolean(recruiterId),
  });
}

export function useApplyToJob(candidateId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ApplyInput) => applyToJob(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.myApplications(candidateId) });
      qc.invalidateQueries({ queryKey: ["applications"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}

/**
 * The Kanban drag (pages-and-dataflow.md Scenario B).
 *
 * OPTIMISTIC: the card moves instantly; if the request fails we roll the board
 * back to the exact snapshot taken before the move, and the caller shows a
 * toast (rules.md Rule 12 + Rule 6). A failed drag must never leave the UI in a
 * wrong state.
 */
export function useUpdateStage(jobId: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({ applicationId, stage }: { applicationId: string; stage: Stage }) =>
      updateApplicationStage(applicationId, stage),

    onMutate: async ({ applicationId, stage }) => {
      // Stop in-flight refetches from clobbering our optimistic write.
      await qc.cancelQueries({ queryKey: qk.applications(jobId) });
      const previous = qc.getQueryData<Application[]>(qk.applications(jobId));

      qc.setQueryData<Application[]>(qk.applications(jobId), (old) =>
        (old ?? []).map((a) =>
          a.id === applicationId
            ? { ...a, stage, updatedAt: new Date().toISOString() }
            : a
        )
      );

      return { previous };
    },

    onError: (_err, _vars, context) => {
      // Roll back to the pre-drag snapshot.
      if (context?.previous) {
        qc.setQueryData(qk.applications(jobId), context.previous);
      }
    },

    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.applications(jobId) });
      qc.invalidateQueries({ queryKey: ["notifications"] });
      qc.invalidateQueries({ queryKey: ["recruiter-analytics"] });
    },
  });
}

export function useWithdrawApplication(candidateId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => withdrawApplication(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.myApplications(candidateId) });
    },
  });
}
