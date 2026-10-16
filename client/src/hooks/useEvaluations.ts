// Evaluation hooks — recruiter-only (see lib/api/evaluations.ts access note).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addEvaluation, getCandidateDetails, getEvaluations, getSimilarResumes } from "../lib/api";
import type { EvaluationInput } from "@shared/types";
import { qk } from "./queryKeys";

export function useEvaluations(applicationId: string | undefined) {
  return useQuery({
    queryKey: qk.evaluations(applicationId ?? ""),
    queryFn: () => getEvaluations(applicationId as string),
    enabled: Boolean(applicationId),
  });
}

export function useAddEvaluation(jobId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Pick<EvaluationInput, "applicationId" | "score" | "note">) => addEvaluation(input),
    onSuccess: (evaluation) => {
      qc.invalidateQueries({ queryKey: qk.evaluations(evaluation.applicationId) });
      // The card shows the latest score, so the board must refresh too.
      qc.invalidateQueries({ queryKey: qk.applications(jobId) });
      qc.invalidateQueries({ queryKey: qk.jobOverview(jobId) });
    },
  });
}

/** Other applicants of the same job with the same or a very similar resume
 *  (B13e) — asked when the candidate panel opens. */
export function useSimilarResumes(applicationId: string | undefined) {
  return useQuery({
    queryKey: qk.similarResumes(applicationId ?? ""),
    queryFn: () => getSimilarResumes(applicationId as string),
    enabled: Boolean(applicationId),
  });
}

/** The candidate's signup details for the panel (B19, D4). */
export function useCandidateDetails(applicationId: string | undefined) {
  return useQuery({
    queryKey: qk.candidateDetails(applicationId ?? ""),
    queryFn: () => getCandidateDetails(applicationId as string),
    enabled: Boolean(applicationId),
  });
}
