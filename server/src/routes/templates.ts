// /api/templates — pipeline templates (phases.md B8). A company's admin and
// recruiters use the global templates and their own company's; the super-admin
// manages the global ones. Route table: docs/signup-and-approval-flow.md §16.
import { Router, type Request, type Response } from "express";
import { idParamSchema, templateSchema, type TemplateBody } from "@shared/validation/platform.js";
import { actorOf, requireCompanyMemberOrSuperAdmin } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import { createTemplate, deleteTemplate, listTemplates, updateTemplate } from "../services/templates.js";

export const templatesRouter = Router();
templatesRouter.use(requireCompanyMemberOrSuperAdmin);

const idOf = (req: Request) => (req.params as { id: string }).id;

templatesRouter.get("/", async (_req: Request, res: Response) => {
  res.json(await listTemplates(actorOf(res)));
});

templatesRouter.post("/", validate({ body: templateSchema }), async (req: Request, res: Response) => {
  res.status(201).json(await createTemplate(actorOf(res), req.body as TemplateBody));
});

templatesRouter.patch(
  "/:id",
  validate({ params: idParamSchema, body: templateSchema }),
  async (req: Request, res: Response) => {
    res.json(await updateTemplate(actorOf(res), idOf(req), req.body as TemplateBody));
  }
);

templatesRouter.delete("/:id", validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  await deleteTemplate(actorOf(res), idOf(req));
  res.status(204).end();
});
