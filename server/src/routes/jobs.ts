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
import { applicantSearchQuerySchema } from "@shared/validation/search.js";
import { actorOf, actorOrNull, optionalAuth, requireCompanyMember } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import { listJobApplications } from "../services/applications.js";
import {
  cancelJobCloseRequest,
  createJob,
  getJob,
  listJobLocations,
  listMyJobs,
  requestJobClose,
  updateJob,
} from "../services/jobs.js";
import { listPublicJobsSmart, searchApplicants, similarJobs } from "../services/search.js";
import { mountExamRoutes } from "./exams.js";

export const jobsRouter = Router();

const idOf = (req: Request) => (req.params as { id: string }).id;
const withId = validate({ params: idParamSchema });

// ------------------------------------------------------------------ public ---

// Words for everyone; a signed-in person who asks (`smart=1`) also gets the
// jobs that match what the words mean, below the word matches (B13b).
jobsRouter.get("/", optionalAuth, validate({ query: jobListQuerySchema }), async (req: Request, res: Response) => {
  res.json(await listPublicJobsSmart(actorOrNull(res), req.query as unknown as JobListQuery));
});

jobsRouter.get("/locations", async (_req: Request, res: Response) => {
  res.json(await listJobLocations());
});

// ---------------------------------------------------- the company's people ---

jobsRouter.get("/mine", requireCompanyMember, async (_req: Request, res: Response) => {
  res.json(await listMyJobs(actorOf(res)));
});

// Open jobs close in meaning to this one — stored numbers, no AI call (B13b).
jobsRouter.get("/:id/similar", optionalAuth, withId, async (req: Request, res: Response) => {
  res.json(await similarJobs(actorOrNull(res), idOf(req)));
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

// The Kanban box: which of this job's applicants match the words by meaning.
jobsRouter.get(
  "/:id/applications/search",
  requireCompanyMember,
  validate({ params: idParamSchema, query: applicantSearchQuerySchema }),
  async (req: Request, res: Response) => {
    res.json(await searchApplicants(actorOf(res), idOf(req), (req.query as unknown as { q: string }).q));
  }
);

// Exam results and imports of one job (B14).
mountExamRoutes(jobsRouter);
