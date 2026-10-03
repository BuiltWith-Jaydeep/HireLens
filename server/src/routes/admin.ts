// /api/admin — the company admin's screens (phases.md B8). Every route here is
// for the admin of an ACTIVE company and is scoped to THAT company: the
// company is the actor's own, never an id from the request.
// Route table: docs/signup-and-approval-flow.md §16.
import { Router, type Request, type Response } from "express";
import {
  companyChangeSchema,
  companyProfileSchema,
  idParamSchema,
  rejectSchema,
  type CompanyChangeBody,
  type CompanyProfileBody,
} from "@shared/validation/platform.js";
import { actorOf, requireCompanyAdmin } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import { getMyCompany, requestCompanyChange, updateCompanyProfile } from "../services/company.js";
import { approveRecruiterRequest, listRecruiterRequests, rejectRecruiterRequest } from "../services/recruiterRequests.js";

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
