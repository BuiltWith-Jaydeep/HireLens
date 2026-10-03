// /api/admin — the company admin's screens (phases.md B8, team management B9, job oversight B10). Every route here is
// for the admin of an ACTIVE company and is scoped to THAT company: the
// company is the actor's own, never an id from the request.
// Route table: docs/signup-and-approval-flow.md §16.
import { Router, type Request, type Response } from "express";
import {
  companyChangeSchema,
  companyProfileSchema,
  idParamSchema,
  reassignQuerySchema,
  recruiterInputSchema,
  rejectSchema,
  userStatusSchema,
  type CompanyChangeBody,
  type CompanyProfileBody,
  type RecruiterInputBody,
  type UserStatusBody,
} from "@shared/validation/platform.js";
import { adminJobsQuerySchema, jobCloseSchema, type AdminJobsQuery, type JobCloseBody } from "@shared/validation/jobs.js";
import { actorOf, requireCompanyAdmin } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import { getMyCompany, requestCompanyChange, updateCompanyProfile } from "../services/company.js";
import { finalizeJobClose, getJobOverview, listCompanyJobs } from "../services/jobs.js";
import { approveRecruiterRequest, listRecruiterRequests, rejectRecruiterRequest } from "../services/recruiterRequests.js";
import {
  createRecruiter,
  deleteRecruiter,
  getRecruiter,
  listRecruiters,
  listUsers,
  resetRecruiterPassword,
  setUserStatus,
  updateRecruiter,
} from "../services/team.js";

export const adminRouter = Router();
adminRouter.use(requireCompanyAdmin);

const idOf = (req: Request) => (req.params as { id: string }).id;

// ---------------------------------------------- recruiter access requests ---

adminRouter.get("/recruiter-requests", async (_req: Request, res: Response) => {
  res.json(await listRecruiterRequests(actorOf(res)));
});

adminRouter.post("/recruiter-requests/:id/approve", validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  res.json(await approveRecruiterRequest(actorOf(res), idOf(req)));
});

adminRouter.post(
  "/recruiter-requests/:id/reject",
  validate({ params: idParamSchema, body: rejectSchema }),
  async (req: Request, res: Response) => {
    res.json(await rejectRecruiterRequest(actorOf(res), idOf(req), (req.body as { reason: string }).reason));
  }
);

// --------------------------------------------------------- company profile ---

adminRouter.get("/company", async (_req: Request, res: Response) => {
  res.json(await getMyCompany(actorOf(res)));
});

adminRouter.patch("/company", validate({ body: companyProfileSchema }), async (req: Request, res: Response) => {
  res.json(await updateCompanyProfile(actorOf(res), req.body as CompanyProfileBody));
});

adminRouter.post("/company/change-requests", validate({ body: companyChangeSchema }), async (req: Request, res: Response) => {
  res.status(201).json(await requestCompanyChange(actorOf(res), req.body as CompanyChangeBody));
});

// --------------------------------------------------------- team management ---

adminRouter.get("/users", async (_req: Request, res: Response) => {
  res.json(await listUsers(actorOf(res)));
});

adminRouter.patch(
  "/users/:id/status",
  validate({ params: idParamSchema, body: userStatusSchema }),
  async (req: Request, res: Response) => {
    res.json(await setUserStatus(actorOf(res), idOf(req), req.body as UserStatusBody));
  }
);

adminRouter.get("/recruiters", async (_req: Request, res: Response) => {
  res.json(await listRecruiters(actorOf(res)));
});

// The temporary password is in this answer and nowhere else (every /api
// answer is `no-store`; the request log never holds a body).
adminRouter.post("/recruiters", validate({ body: recruiterInputSchema }), async (req: Request, res: Response) => {
  res.status(201).json(await createRecruiter(actorOf(res), req.body as RecruiterInputBody));
});

adminRouter.get("/recruiters/:id", validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  res.json(await getRecruiter(actorOf(res), idOf(req)));
});

adminRouter.patch(
  "/recruiters/:id",
  validate({ params: idParamSchema, body: recruiterInputSchema }),
  async (req: Request, res: Response) => {
    res.json(await updateRecruiter(actorOf(res), idOf(req), req.body as RecruiterInputBody));
  }
);

adminRouter.post("/recruiters/:id/reset-password", validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  res.json(await resetRecruiterPassword(actorOf(res), idOf(req)));
});

adminRouter.delete(
  "/recruiters/:id",
  validate({ params: idParamSchema, query: reassignQuerySchema }),
  async (req: Request, res: Response) => {
    await deleteRecruiter(actorOf(res), idOf(req), (req.query as { reassignTo?: string }).reassignTo);
    res.status(204).end();
  }
);

// ----------------------------------------------------------- job oversight ---

adminRouter.get("/jobs", validate({ query: adminJobsQuerySchema }), async (req: Request, res: Response) => {
  res.json(await listCompanyJobs(actorOf(res), req.query as unknown as AdminJobsQuery));
});

adminRouter.get("/jobs/:id", validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  res.json(await getJobOverview(actorOf(res), idOf(req)));
});

// The final close: open applicants are rejected and told; over capacity the
// admin says who stays.
adminRouter.patch(
  "/jobs/:id/close",
  validate({ params: idParamSchema, body: jobCloseSchema }),
  async (req: Request, res: Response) => {
    res.json(await finalizeJobClose(actorOf(res), idOf(req), req.body as JobCloseBody));
  }
);
