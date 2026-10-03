// Evaluations — a recruiter's score and note on an application (phases.md
// B11), ported from the mock's evaluations.ts.
//
// ACCESS: there is deliberately NO candidate-facing read. The job's owner
// recruiter writes; the owner and the company's admin read. Who wrote it and
// which stage the candidate was in come from the session and the database —
// never from the request. A closed job takes no new evaluation (owner
// decision 2026-10-03).
import { stageInfo } from "@shared/pipeline.js";
import type { Evaluation as ApiEvaluation } from "@shared/types/index.js";
import type { EvaluationBody } from "@shared/validation/jobs.js";
import type { Evaluation } from "../generated/prisma/client.js";
import { prisma } from "../lib/db.js";
import { HttpError } from "../lib/errors.js";
import { newId } from "../lib/ids.js";
import type { Actor } from "../middleware/requireAuth.js";
import { jobInclude, stageIdOf, toPipeline } from "./hiring.js";

const notFound = () => new HttpError(404, "We couldn't find that application.", "Refresh the board.");

const toApi = (e: Evaluation & { recruiter: { name: string } }): ApiEvaluation => ({
  id: e.id,
  applicationId: e.applicationId,
  recruiterId: e.recruiterId,
  recruiterName: e.recruiter.name,
  score: e.score,
  note: e.note,
  stageId: e.stageId,
  stageName: e.stageName,
  createdAt: e.createdAt.toISOString(),
});

/** The application with its job, if it is one of the actor's company's. */
async function companyApplication(actor: Actor, applicationId: string) {
  const app = await prisma.application.findUnique({ where: { id: applicationId }, include: { job: { include: jobInclude } } });
  if (!app || !actor.companyId || app.job.companyId !== actor.companyId) throw notFound();
  return app;
}

/** GET /api/applications/:id/evaluations — newest first; the job's owner
 *  recruiter or its company's admin. */
export async function listEvaluations(actor: Actor, applicationId: string): Promise<ApiEvaluation[]> {
  const app = await companyApplication(actor, applicationId);
  if (actor.role !== "admin" && app.job.postedByRecruiterId !== actor.id) throw notFound();
  const rows = await prisma.evaluation.findMany({
    where: { applicationId },
    include: { recruiter: { select: { name: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return rows.map(toApi);
}

/** POST /api/evaluations — the job's owner recruiter only. */
export async function addEvaluation(actor: Actor, body: EvaluationBody): Promise<ApiEvaluation> {
  if (body.score < 1 || body.score > 10) {
    throw new HttpError(400, "A score must be between 1 and 10.", "Adjust the score and save again.");
  }
  const app = await companyApplication(actor, body.applicationId);
  if (actor.role !== "recruiter" || app.job.postedByRecruiterId !== actor.id) {
    throw new HttpError(403, "Only the job's owner can evaluate its candidates.", "Ask the owner.");
  }
  if (app.job.status === "closed") {
    throw new HttpError(409, "This job is closed, so evaluations can't be added.", "Its pipeline is read-only now.");
  }
  // A snapshot of where the candidate is now, so history survives a rename.
  const stage = stageInfo(toPipeline(app.job.stages), stageIdOf(app));
  const row = await prisma.evaluation.create({
    data: {
      id: newId("evaluation"),
      applicationId: app.id,
      recruiterId: actor.id,
      score: body.score,
      note: body.note,
      stageId: stage.id,
      stageName: stage.name,
    },
    include: { recruiter: { select: { name: true } } },
  });
  return toApi(row);
}
