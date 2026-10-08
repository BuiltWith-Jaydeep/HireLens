// /api/super — the HireLens super-admin's screens (phases.md B8): company
// reviews, companies, industries and platform counts. Super-admin only; no
// route here returns a company's candidates, resumes, scores or notes.
// Route table: docs/signup-and-approval-flow.md §16.
import { Router, type Request, type Response } from "express";
import {
  aiKeyAddSchema,
  aiKeySwitchSchema,
  aiSettingsSchema,
  companyStatusSchema,
  emailGroupSwitchSchema,
  idParamSchema,
  industryCreateSchema,
  industryUpdateSchema,
  mailAccountSchema,
  rejectSchema,
  type AiKeyAddBody,
  type AiSettingsBody,
  type MailAccountBody,
  type EmailGroupSwitchBody,
  type CompanyStatusBody,
  type IndustryUpdateBody,
} from "@shared/validation/platform.js";
import { actorOf, requireSuperAdmin } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import { aiSearchSettingsSchema, type AiSearchSettingsBody } from "@shared/validation/search.js";
import { addAiKey, getAiUsage, removeAiKey, switchAiKey, updateAiSearchSettings, updateAiSettings } from "../services/aiUsage.js";
import { getEmailUsage, retryEmailsNow, setEmailGroupSwitch, setMailAccountPaused } from "../services/emailUsage.js";
import { getHealthStatus, runHealthCheckNow } from "../services/health.js";
import {
  addIndustry,
  approveCompanyRequest,
  getPlatformOverview,
  listCompanies,
  listCompanyRequests,
  listIndustries,
  rejectCompanyRequest,
  setCompanyStatus,
  updateIndustry,
} from "../services/superadmin.js";

export const superRouter = Router();
superRouter.use(requireSuperAdmin);

const idOf = (req: Request) => (req.params as { id: string }).id;

superRouter.get("/overview", async (_req: Request, res: Response) => {
  res.json(await getPlatformOverview());
});

// ------------------------------------- company registrations and changes ---

superRouter.get("/requests", async (_req: Request, res: Response) => {
  res.json(await listCompanyRequests());
});

superRouter.post("/requests/:id/approve", validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  res.json(await approveCompanyRequest(actorOf(res), idOf(req)));
});

superRouter.post(
  "/requests/:id/reject",
  validate({ params: idParamSchema, body: rejectSchema }),
  async (req: Request, res: Response) => {
    res.json(await rejectCompanyRequest(actorOf(res), idOf(req), (req.body as { reason: string }).reason));
  }
);

// -------------------------------------------------------------- companies ---

superRouter.get("/companies", async (_req: Request, res: Response) => {
  res.json(await listCompanies());
});

superRouter.patch(
  "/companies/:id/status",
  validate({ params: idParamSchema, body: companyStatusSchema }),
  async (req: Request, res: Response) => {
    res.json(await setCompanyStatus(actorOf(res), idOf(req), req.body as CompanyStatusBody));
  }
);

// ------------------------------------------------------------ industries ---

superRouter.get("/industries", async (_req: Request, res: Response) => {
  res.json(await listIndustries());
});

superRouter.post("/industries", validate({ body: industryCreateSchema }), async (req: Request, res: Response) => {
  res.status(201).json(await addIndustry(actorOf(res), (req.body as { name: string }).name));
});

superRouter.patch(
  "/industries/:id",
  validate({ params: idParamSchema, body: industryUpdateSchema }),
  async (req: Request, res: Response) => {
    res.json(await updateIndustry(actorOf(res), idOf(req), req.body as IndustryUpdateBody));
  }
);

// ----------------------------------------------------------------- AI use ---
// Counts, key positions and the two limits — never a key, a resume or a candidate.

superRouter.get("/ai", async (_req: Request, res: Response) => {
  res.json(await getAiUsage());
});

superRouter.patch("/ai/settings", validate({ body: aiSettingsSchema }), async (req: Request, res: Response) => {
  res.json(await updateAiSettings(actorOf(res), req.body as AiSettingsBody));
});

// The two limits of search by meaning (B13b) — their own budget, never scoring's.
superRouter.patch("/ai/search-settings", validate({ body: aiSearchSettingsSchema }), async (req: Request, res: Response) => {
  res.json(await updateAiSearchSettings(actorOf(res), req.body as AiSearchSettingsBody));
});

// The keys themselves (B15b). A key comes in once, in the body of the POST, and
// is never sent back: every answer is the usage screen again.
superRouter.post("/ai/keys", validate({ body: aiKeyAddSchema }), async (req: Request, res: Response) => {
  res.status(201).json(await addAiKey(actorOf(res), req.body as AiKeyAddBody));
});

superRouter.patch(
  "/ai/keys/:id",
  validate({ params: idParamSchema, body: aiKeySwitchSchema }),
  async (req: Request, res: Response) => {
    res.json(await switchAiKey(actorOf(res), idOf(req), (req.body as { disabled: boolean }).disabled));
  }
);

superRouter.delete("/ai/keys/:id", validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  res.json(await removeAiKey(actorOf(res), idOf(req)));
});

// -------------------------------------------------------------- email use ---
// Counts, sending accounts and error reasons — never a recipient, a subject or a text.

superRouter.get("/email", async (_req: Request, res: Response) => {
  res.json(await getEmailUsage());
});

superRouter.patch("/email/accounts", validate({ body: mailAccountSchema }), async (req: Request, res: Response) => {
  res.json(await setMailAccountPaused(actorOf(res), req.body as MailAccountBody));
});

superRouter.patch("/email/updates", validate({ body: emailGroupSwitchSchema }), async (req: Request, res: Response) => {
  res.json(await setEmailGroupSwitch(actorOf(res), req.body as EmailGroupSwitchBody));
});

superRouter.post("/email/retry", async (_req: Request, res: Response) => {
  res.json(await retryEmailsNow());
});

// ----------------------------------------------------------- health check ---

superRouter.get("/health", async (_req: Request, res: Response) => {
  res.json(await getHealthStatus());
});

superRouter.post("/health/run", async (_req: Request, res: Response) => {
  res.json(await runHealthCheckNow());
});
