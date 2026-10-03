// Evaluation endpoints — a recruiter's score and note. On the server since
// phases.md B11 (server/src/services/evaluations.ts).
//
// ACCESS NOTE: there is deliberately NO candidate-facing read here. The job's
// owner recruiter writes; the owner and the company's admin read. Who wrote
// an evaluation and which stage the candidate was in are set by the server.

import type { Evaluation, EvaluationInput } from "@shared/types";
import { http } from "./http";

/** GET /api/applications/:id/evaluations — newest first. */
export async function getEvaluations(applicationId: string): Promise<Evaluation[]> {
  return http.get<Evaluation[]>(`/applications/${encodeURIComponent(applicationId)}/evaluations`);
}

/** POST /api/evaluations — the job's owner; refused once the job is closed. */
export async function addEvaluation(input: Pick<EvaluationInput, "applicationId" | "score" | "note">): Promise<Evaluation> {
  return http.post<Evaluation>("/evaluations", {
    applicationId: input.applicationId,
    score: input.score,
    note: input.note,
  });
}
