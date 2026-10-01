// Evaluation hooks — recruiter-only (see lib/api/evaluations.ts access note).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addEvaluation, getEvaluations } from "../lib/api";
import type { EvaluationInput } from "@shared/types";
import { qk } from "./queryKeys";

export function useEvaluations(applicationId: string | undefined) {
  return useQuery({
    queryKey: qk.evaluations(applicationId ?? ""),
    queryFn: () => getEvaluations(applicationId as string),
    enabled: Boolean(applicationId),
  });
}

export function useAddEvaluation(
  recruiterId: string,
  recruiterName: string,
  jobId: string
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: EvaluationInput) =>
      addEvaluation(input, recruiterId, recruiterName),
    onSuccess: (evaluation) => {
      qc.invalidateQueries({ queryKey: qk.evaluations(evaluation.applicationId) });
      // The card shows the latest score, so the board must refresh too.
      qc.invalidateQueries({ queryKey: qk.applications(jobId) });
      qc.invalidateQueries({ queryKey: qk.jobOverview(jobId) });
    },
  });
}
