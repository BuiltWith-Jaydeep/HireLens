// /api/audit — the audit log (S16, phases.md B8): a company's admin reads
// their own company's rows, the super-admin reads all of them.
// Route table: docs/signup-and-approval-flow.md §16.
import { Router, type Request, type Response } from "express";
import { auditQuerySchema, type AuditQuery } from "@shared/validation/platform.js";
import { actorOf, requireCompanyAdminOrSuperAdmin } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import { listAudit } from "../services/audit.js";

export const auditRouter = Router();
auditRouter.use(requireCompanyAdminOrSuperAdmin);

auditRouter.get("/", validate({ query: auditQuerySchema }), async (req: Request, res: Response) => {
  res.json(await listAudit(actorOf(res), req.query as AuditQuery));
});
