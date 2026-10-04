// /api/search — the Ctrl+K palette's job search (phases.md B13a) and Find
// candidates (B13b). Signed-in people only; WHAT is searched comes from the
// session's role and company, never from the request. Route table:
// docs/architecture.md §9.2.
import { Router, type Request, type Response } from "express";
import {
  candidateSearchQuerySchema,
  paletteJobsQuerySchema,
  type CandidateSearchQuery,
  type PaletteJobsQuery,
} from "@shared/validation/search.js";
import { actorOf, requireAuth, requireCompanyMember } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import { searchCandidates, searchPaletteJobs } from "../services/search.js";

export const searchRouter = Router();

// One guard for everything under /api/search: a route added later can't be left open.
searchRouter.use(requireAuth);

searchRouter.get("/jobs", validate({ query: paletteJobsQuerySchema }), async (req: Request, res: Response) => {
  res.json(await searchPaletteJobs(actorOf(res), req.query as unknown as PaletteJobsQuery));
});

// Applicants of the recruiter's own jobs, or of the admin's company.
searchRouter.get(
  "/candidates",
  requireCompanyMember,
  validate({ query: candidateSearchQuerySchema }),
  async (req: Request, res: Response) => {
    res.json(await searchCandidates(actorOf(res), req.query as unknown as CandidateSearchQuery));
  }
);
