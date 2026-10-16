// /api/applications and /api/evaluations (phases.md B11). A candidate works on
// their OWN applications; a job's owner recruiter moves its cards and writes
// evaluations; the company's admin reads. Every route needs a session, and the
// actor is always the session's user.
import { Router, type Request, type Response } from "express";
import {
  applyBodySchema,
  declineBodySchema,
  evaluationBodySchema,
  moveBodySchema,
  type ApplyBody,
  type EvaluationBody,
  type MoveBody,
} from "@shared/validation/jobs.js";
import { idParamSchema } from "@shared/validation/platform.js";
import { actorOf, requireAuth, requireCompanyMember, requireRole } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import {
  applyToJob,
  declineOffer,
  getMyApplication,
  listMyApplications,
  listRecruiterApplications,
  similarResumes,
  updateApplicationStage,
  withdrawApplication,
} from "../services/applications.js";
import { addEvaluation, candidateDetailsFor, listEvaluations } from "../services/evaluations.js";

export const applicationsRouter = Router();
applicationsRouter.use(requireAuth);

const idOf = (req: Request) => (req.params as { id: string }).id;
const withId = validate({ params: idParamSchema });
const candidate = requireRole("candidate");

// --------------------------------------------------------------- recruiter ---

applicationsRouter.get("/", requireCompanyMember, async (_req: Request, res: Response) => {
  res.json(await listRecruiterApplications(actorOf(res)));
});

applicationsRouter.patch(
  "/:id/stage",
  requireCompanyMember,
  validate({ params: idParamSchema, body: moveBodySchema }),
  async (req: Request, res: Response) => {
    res.json(await updateApplicationStage(actorOf(res), idOf(req), req.body as MoveBody));
  }
);

applicationsRouter.get("/:id/evaluations", requireCompanyMember, withId, async (req: Request, res: Response) => {
  res.json(await listEvaluations(actorOf(res), idOf(req)));
});

applicationsRouter.get("/:id/similar-resumes", requireCompanyMember, withId, async (req: Request, res: Response) => {
  res.json(await similarResumes(actorOf(res), idOf(req)));
});

// The candidate's signup details for the panel (B19, D4) — never their AI data.
applicationsRouter.get("/:id/candidate", requireCompanyMember, withId, async (req: Request, res: Response) => {
  res.json(await candidateDetailsFor(actorOf(res), idOf(req)));
});

// --------------------------------------------------------------- candidate ---

applicationsRouter.get("/mine", candidate, async (_req: Request, res: Response) => {
  res.json(await listMyApplications(actorOf(res)));
});

applicationsRouter.post("/", candidate, validate({ body: applyBodySchema }), async (req: Request, res: Response) => {
  res.status(201).json(await applyToJob(actorOf(res), req.body as ApplyBody));
});

applicationsRouter.get("/:id", candidate, withId, async (req: Request, res: Response) => {
  res.json(await getMyApplication(actorOf(res), idOf(req)));
});

applicationsRouter.patch(
  "/:id/decline",
  candidate,
  validate({ params: idParamSchema, body: declineBodySchema }),
  async (req: Request, res: Response) => {
    res.json(await declineOffer(actorOf(res), idOf(req), (req.body as { reason?: string }).reason));
  }
);

applicationsRouter.patch("/:id/withdraw", candidate, withId, async (req: Request, res: Response) => {
  res.json(await withdrawApplication(actorOf(res), idOf(req)));
});

// ------------------------------------------------------------- evaluations ---

export const evaluationsRouter = Router();
evaluationsRouter.use(requireCompanyMember);

evaluationsRouter.post("/", validate({ body: evaluationBodySchema }), async (req: Request, res: Response) => {
  res.status(201).json(await addEvaluation(actorOf(res), req.body as EvaluationBody));
});
