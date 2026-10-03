// /api/analytics — counts only (phases.md B12). A recruiter reads their own
// jobs' numbers, a job's owner or the company's admin reads one job's stages,
// the admin reads the company's. The scope is always the session's user and
// company — never an id from the request.
import { Router, type Request, type Response } from "express";
import { idParamSchema } from "@shared/validation/platform.js";
import { actorOf, requireCompanyAdmin, requireCompanyMember } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import { getJobPipelineAnalytics, getOrgAnalytics, getRecruiterAnalytics } from "../services/analytics.js";

export const analyticsRouter = Router();

analyticsRouter.get("/recruiter", requireCompanyMember, async (_req: Request, res: Response) => {
  res.json(await getRecruiterAnalytics(actorOf(res)));
});

analyticsRouter.get("/jobs/:id", requireCompanyMember, validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  res.json(await getJobPipelineAnalytics(actorOf(res), (req.params as { id: string }).id));
});

analyticsRouter.get("/org", requireCompanyAdmin, async (_req: Request, res: Response) => {
  res.json(await getOrgAnalytics(actorOf(res)));
});
