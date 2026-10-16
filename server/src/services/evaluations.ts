// Evaluations — a recruiter's score and note on an application (phases.md
// B11), ported from the mock's evaluations.ts.
//
// ACCESS: there is deliberately NO candidate-facing read. The job's owner
// recruiter writes; the owner and the company's admin read. Who wrote it and
// which stage the candidate was in come from the session and the database —
// never from the request. A closed job takes no new evaluation (owner
// decision 2026-10-03).
import { stageInfo } from "@shared/pipeline.js";
import type { Evaluation as ApiEvaluation, CandidateDetails } from "@shared/types/index.js";
import type { EvaluationBody } from "@shared/validation/jobs.js";
import type { Evaluation } from "../generated/prisma/client.js";
import { prisma } from "../lib/db.js";
import { HttpError } from "../lib/errors.js";
import { newId } from "../lib/ids.js";
import type { Actor } from "../middleware/requireAuth.js";
import { toDetails } from "./candidateDetails.js";
import { jobInclude, lockJobShared, stageIdOf, toPipeline } from "./hiring.js";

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

/** GET /api/applications/:id/candidate — what the candidate told us at signup
 *  (B19, D4) for the candidate panel: the same people as the evaluations. */
export async function candidateDetailsFor(actor: Actor, applicationId: string): Promise<Required<CandidateDetails>> {
  const app = await companyApplication(actor, applicationId);
  if (actor.role !== "admin" && app.job.postedByRecruiterId !== actor.id) throw notFound();
  const row = await prisma.candidateProfile.findUnique({ where: { userId: app.candidateId } });
  return row
    ? toDetails(row)
    : { fatherName: null, experienceLevel: null, preferredLocation: null, expectedSalary: null, workPreference: null, photoKey: null };
}

/** POST /api/evaluations — the job's owner recruiter only. */
export async function addEvaluation(actor: Actor, body: EvaluationBody): Promise<ApiEvaluation> {
  if (body.score < 1 || body.score > 10) {
    throw new HttpError(400, "A score must be between 1 and 10.", "Adjust the score and save again.");
  }
  const found = await companyApplication(actor, body.applicationId);
  if (actor.role !== "recruiter" || found.job.postedByRecruiterId !== actor.id) {
    throw new HttpError(403, "Only the job's owner can evaluate its candidates.", "Ask the owner.");
  }
  // Under the job's shared lock (audit GB-005): a close finalized at the same
  // moment holds the job's row lock, so this waits for it and then sees "closed"
  // — it can't slip in just after. A stage move holds it too, so the snapshot
  // below is where the candidate really is.
  const row = await prisma.$transaction(async (tx) => {
    await lockJobShared(tx, found.jobId);
    const app = await tx.application.findUniqueOrThrow({ where: { id: found.id }, include: { job: { include: jobInclude } } });
    if (app.job.status === "closed") {
      throw new HttpError(409, "This job is closed, so evaluations can't be added.", "Its pipeline is read-only now.");
    }
    // A snapshot of where the candidate is now, so history survives a rename.
    const stage = stageInfo(toPipeline(app.job.stages), stageIdOf(app));
    return tx.evaluation.create({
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
  });
  return toApi(row);
}
