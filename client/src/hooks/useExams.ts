// Exam result hooks. Results are fetched per JOB, so a board can only ever
// see its own job's results (the adapter filters by jobId too).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { commitExamImport, getExamImports, getExamResults, removeExamImport } from "../lib/api";
import type { ExamImportInput } from "@shared/types";
import { qk } from "./queryKeys";

export function useExamResults(jobId: string | undefined) {
  return useQuery({
    queryKey: qk.examResults(jobId ?? ""),
    queryFn: () => getExamResults(jobId as string),
    enabled: Boolean(jobId),
  });
}

export function useExamImports(jobId: string | undefined) {
  return useQuery({
    queryKey: qk.examImports(jobId ?? ""),
    queryFn: () => getExamImports(jobId as string),
    enabled: Boolean(jobId),
  });
}

/** The confirmed import. Only exam data changes — no card moves — so only
 *  the exam queries need refreshing. */
export function useCommitExamImport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ExamImportInput) => commitExamImport(input),
    onSuccess: (_data, input) => {
      qc.invalidateQueries({ queryKey: qk.examResults(input.jobId) });
      qc.invalidateQueries({ queryKey: qk.examImports(input.jobId) });
    },
  });
}

/** The owner takes back a wrong import: its results and its file go. */
export function useRemoveExamImport(jobId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (importId: string) => removeExamImport(jobId, importId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.examResults(jobId) });
      qc.invalidateQueries({ queryKey: qk.examImports(jobId) });
    },
  });
}
