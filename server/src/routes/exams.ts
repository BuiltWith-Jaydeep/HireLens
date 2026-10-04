// Exam results (phases.md B14). The job-scoped routes are mounted on the jobs
// router (/api/jobs/:id/exam-…); reading an uploaded PDF has its own address.
// Everything is for a recruiter or admin of an ACTIVE company; the services
// decide who owns what. Route table: docs/architecture.md §9.3.
import { Router, type Request, type Response } from "express";
import {
  examImportParamsSchema,
  examImportSchema,
  examStageParamsSchema,
  examTextSchema,
  type ExamImportBody,
} from "@shared/validation/exams.js";
import { idParamSchema } from "@shared/validation/platform.js";
import { actorOf, requireCompanyMember } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import { commitExamImport, listExamImports, listExamResults, readExamPdf, removeExamImport } from "../services/exams.js";

/** POST /api/exam-text { key } — the rows of an uploaded exam PDF. */
export const examTextRouter = Router();

examTextRouter.post("/", requireCompanyMember, validate({ body: examTextSchema }), async (req: Request, res: Response) => {
  res.json(await readExamPdf(actorOf(res), (req.body as { key: string }).key));
});

/** Added to the jobs router: /api/jobs/:id/exam-results, /exam-imports, /stages/:stageId/exam-imports. */
export function mountExamRoutes(jobsRouter: Router): void {
  const idOf = (req: Request) => (req.params as { id: string }).id;

  jobsRouter.get("/:id/exam-results", requireCompanyMember, validate({ params: idParamSchema }), async (req: Request, res: Response) => {
    res.json(await listExamResults(actorOf(res), idOf(req)));
  });

  jobsRouter.get("/:id/exam-imports", requireCompanyMember, validate({ params: idParamSchema }), async (req: Request, res: Response) => {
    res.json(await listExamImports(actorOf(res), idOf(req)));
  });

  jobsRouter.post(
    "/:id/stages/:stageId/exam-imports",
    requireCompanyMember,
    validate({ params: examStageParamsSchema, body: examImportSchema }),
    async (req: Request, res: Response) => {
      const { id, stageId } = req.params as { id: string; stageId: string };
      res.status(201).json(await commitExamImport(actorOf(res), id, stageId, req.body as ExamImportBody));
    }
  );

  jobsRouter.delete(
    "/:id/exam-imports/:importId",
    requireCompanyMember,
    validate({ params: examImportParamsSchema }),
    async (req: Request, res: Response) => {
      const { id, importId } = req.params as { id: string; importId: string };
      await removeExamImport(actorOf(res), id, importId);
      res.status(204).end();
    }
  );
}
