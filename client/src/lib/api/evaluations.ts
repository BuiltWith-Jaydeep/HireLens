// Evaluation endpoints — recruiter-only scoring + notes.
//
// ACCESS NOTE: there is deliberately NO candidate-facing read here. The
// candidate side never fetches evaluations at all (pages-and-dataflow.md
// Scenario C); the backend enforces this with RBAC later.

import type { Evaluation, EvaluationInput } from "@shared/types";
import { ApiError, clone, latency, maybeFail, nextId } from "./client";
import { db } from "./store";

/** GET /api/applications/:id/evaluations — recruiter view, newest first. */
export async function getEvaluations(
  applicationId: string
): Promise<Evaluation[]> {
  await latency(280, 520);
  maybeFail("load previous evaluations", "Retry in a moment.");

  const rows = db.evaluations
    .filter((e) => e.applicationId === applicationId)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  return clone(rows);
}

/** POST /api/evaluations */
export async function addEvaluation(
  input: EvaluationInput,
  recruiterId: string,
  recruiterName: string
): Promise<Evaluation> {
  await latency(420, 780);
  maybeFail("save this evaluation", "Your note was kept — try saving again.");

  if (input.score < 1 || input.score > 10) {
    throw new ApiError(
      "A score must be between 1 and 10.",
      400,
      "Adjust the score and save again."
    );
  }

  const evaluation: Evaluation = {
    id: nextId("ev"),
    applicationId: input.applicationId,
    recruiterId,
    recruiterName,
    score: input.score,
    note: input.note,
    stageId: input.stageId,
    stageName: input.stageName,
    createdAt: new Date().toISOString(),
  };
  db.evaluations.unshift(evaluation);

  // Keep the denormalized score on the application so Kanban cards show it
  // without a second fetch.
  const app = db.applications.find((a) => a.id === input.applicationId);
  if (app) app.latestScore = input.score;

  return clone(evaluation);
}
