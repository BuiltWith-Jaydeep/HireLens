// /api/jobs — jobs and their pipelines (phases.md B10). The board and a job's
// page are public; everything else is for a recruiter or admin of an ACTIVE
// company, and only a job's owner recruiter may change it (the services
// check that). The company is always the actor's own — never an id from the
// request. Route table: docs/architecture.md §9.2.
import { Router, type Request, type Response } from "express";
import {
  jobCreateSchema,
  jobListQuerySchema,
  jobUpdateSchema,
  type JobCreateBody,
  type JobListQuery,
  type JobUpdateBody,
} from "@shared/validation/jobs.js";
import { idParamSchema } from "@shared/validation/platform.js";
import { actorOf, actorOrNull, optionalAuth, requireCompanyMember } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import { listJobApplications } from "../services/applications.js";
import {
  cancelJobCloseRequest,
  createJob,
  getJob,
  listJobLocations,
  listMyJobs,
  listPublicJobs,
  requestJobClose,
  updateJob,
} from "../services/jobs.js";

export const jobsRouter = Router();

const idOf = (req: Request) => (req.params as { id: string }).id;
const withId = validate({ params: idParamSchema });

// ------------------------------------------------------------------ public ---

jobsRouter.get("/", validate({ query: jobListQuerySchema }), async (req: Request, res: Response) => {
  res.json(await listPublicJobs(req.query as unknown as JobListQuery));
});

jobsRouter.get("/locations", async (_req: Request, res: Response) => {
  res.json(await listJobLocations());
});

// ---------------------------------------------------- the company's people ---

jobsRouter.get("/mine", requireCompanyMember, async (_req: Request, res: Response) => {
  res.json(await listMyJobs(actorOf(res)));
});

// A guest sees a public job; the owner and the admin also see a draft.
jobsRouter.get("/:id", optionalAuth, withId, async (req: Request, res: Response) => {
  res.json(await getJob(actorOrNull(res), idOf(req)));
});

jobsRouter.post("/", requireCompanyMember, validate({ body: jobCreateSchema }), async (req: Request, res: Response) => {
  res.status(201).json(await createJob(actorOf(res), req.body as JobCreateBody));
});

jobsRouter.patch(
  "/:id",
  requireCompanyMember,
  validate({ params: idParamSchema, body: jobUpdateSchema }),
  async (req: Request, res: Response) => {
    res.json(await updateJob(actorOf(res), idOf(req), req.body as JobUpdateBody));
  }
);

jobsRouter.patch("/:id/close-request", requireCompanyMember, withId, async (req: Request, res: Response) => {
  res.json(await requestJobClose(actorOf(res), idOf(req)));
});

jobsRouter.delete("/:id/close-request", requireCompanyMember, withId, async (req: Request, res: Response) => {
  res.json(await cancelJobCloseRequest(actorOf(res), idOf(req)));
});

// The Kanban source: the job's owner recruiter or its company's admin.
jobsRouter.get("/:id/applications", requireCompanyMember, withId, async (req: Request, res: Response) => {
  res.json(await listJobApplications(actorOf(res), idOf(req)));
});
