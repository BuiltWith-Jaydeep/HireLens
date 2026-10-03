// Application hooks, including the OPTIMISTIC Kanban stage change.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  applyToJob,
  declineOffer,
  getApplication,
  getApplications,
  getMyApplications,
  getRecruiterApplications,
  updateApplicationStage,
  withdrawApplication,
  type ApplyInput,
} from "../lib/api";
import { stageInfo } from "@shared/pipeline";
import type { Application, Job } from "@shared/types";
import { invalidateHiring, qk } from "./queryKeys";
import { useSessionStore } from "../stores/sessionStore";

/** A job's board — readable by its owner recruiter or its company's admin.
 *  Like every list here, it is read again when the tab gets focus back and the
 *  data is older than the stale time — somebody else may have moved a card. */
export function useApplications(jobId: string | undefined) {
  const viewerId = useSessionStore((s) => s.user?.id);
  return useQuery({
    queryKey: qk.applications(jobId ?? ""),
    queryFn: () => getApplications(jobId as string),
    enabled: Boolean(jobId && viewerId),
    refetchOnWindowFocus: true,
  });
}

export function useMyApplications(candidateId: string | undefined) {
  return useQuery({
    queryKey: qk.myApplications(candidateId ?? ""),
    queryFn: () => getMyApplications(),
    enabled: Boolean(candidateId),
    refetchOnWindowFocus: true,
  });
}

/** The signed-in candidate's own application (anyone else's id is a 404). */
export function useApplication(id: string | undefined, candidateId: string | undefined) {
  return useQuery({
    queryKey: qk.application(id ?? ""),
    queryFn: () => getApplication(id as string),
    enabled: Boolean(id && candidateId),
    refetchOnWindowFocus: true,
  });
}

export function useRecruiterApplications(recruiterId: string | undefined) {
  return useQuery({
    queryKey: qk.recruiterApplications(recruiterId ?? ""),
    queryFn: () => getRecruiterApplications(),
    enabled: Boolean(recruiterId),
    refetchOnWindowFocus: true,
  });
}

export function useApplyToJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ApplyInput) => applyToJob(input),
    onSuccess: () => invalidateHiring(qc),
  });
}

/**
 * The Kanban drag (pages-and-dataflow.md Scenario B).
 *
 * OPTIMISTIC: the card moves instantly; if the request fails we roll the board
 * back to the exact snapshot taken before the move, and the caller shows a
 * toast (rules.md Rule 12 + Rule 6). A failed drag must never leave the UI in a
 * wrong state. The cache being patched is THIS job's applications only, so a
 * move can never touch another job's board.
 */
export function useUpdateStage(job: Pick<Job, "id" | "pipeline"> | undefined) {
  const qc = useQueryClient();
  const jobId = job?.id ?? "";

  return useMutation({
    mutationFn: ({
      applicationId,
      stageId,
      reason,
      fromStageId,
    }: {
      applicationId: string;
      stageId: string;
      /** Only used for a move to Declined. */
      reason?: string;
      /** The stage the board showed the card in — a card somebody else moved
       *  meanwhile is refused (409) instead of moving twice. */
      fromStageId?: string;
    }) => updateApplicationStage(applicationId, stageId, { reason, fromStageId }),

    onMutate: async ({ applicationId, stageId }) => {
      // Stop in-flight refetches from clobbering our optimistic write.
      await qc.cancelQueries({ queryKey: qk.applications(jobId) });
      const previous = qc.getQueryData<Application[]>(qk.applications(jobId));

      qc.setQueryData<Application[]>(qk.applications(jobId), (old) =>
        (old ?? []).map((a) =>
          a.id === applicationId && job
            ? {
                ...a,
                stageId,
                stage: stageInfo(job.pipeline, stageId),
                updatedAt: new Date().toISOString(),
              }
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

    onSettled: () => invalidateHiring(qc),
  });
}

export function useWithdrawApplication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => withdrawApplication(id),
    onSuccess: () => invalidateHiring(qc),
  });
}

/** The candidate turns down an offer (final stage → Declined). */
export function useDeclineOffer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      declineOffer(id, reason),
    onSuccess: () => invalidateHiring(qc),
  });
}
