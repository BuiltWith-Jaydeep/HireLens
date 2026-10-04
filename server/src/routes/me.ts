// /api/me — the signed-in user's own things: the account-status check (B5) and
// the candidate's profile and resume (B6).
import { Router, type Request, type Response } from "express";
import { profileInputSchema, type ProfileInputValues } from "@shared/validation/formSchemas.js";
import { emailUpdatesSchema } from "@shared/validation/platform.js";
import { uploadKeySchema } from "@shared/validation/upload.js";
import { HttpError } from "../lib/errors.js";
import { sessionFromRequest } from "../lib/session.js";
import { actorOf, requireRole } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import { accountStatus } from "../services/accountStatus.js";
import { getEmailUpdates, setEmailUpdates } from "../services/eventEmails.js";
import { getProfile, rescoreResume, setResume, updateProfile } from "../services/profile.js";
import { recommendedJobs } from "../services/search.js";

export const meRouter = Router();

meRouter.get("/account-status", async (req, res) => {
  const claims = sessionFromRequest(req);
  const status = claims ? await accountStatus(claims) : null;
  if (!status) throw new HttpError(401, "Please sign in to continue.", "Sign in and try again.");
  res.json({ status });
});

// "Email me about updates" (B15) — always the caller's own switch. The
// super-admin gets no event emails, so has no switch.
const emailed = requireRole("candidate", "recruiter", "admin");

meRouter.get("/email-updates", emailed, async (_req: Request, res: Response) => {
  res.json(await getEmailUpdates(actorOf(res)));
});

meRouter.patch("/email-updates", emailed, validate({ body: emailUpdatesSchema }), async (req: Request, res: Response) => {
  res.json(await setEmailUpdates(actorOf(res), (req.body as { enabled: boolean }).enabled));
});

// Only candidates have a profile and a resume.
const candidate = requireRole("candidate");

meRouter.get("/profile", candidate, async (_req: Request, res: Response) => {
  res.json(await getProfile(actorOf(res)));
});

meRouter.patch("/profile", candidate, validate({ body: profileInputSchema }), async (req: Request, res: Response) => {
  res.json(await updateProfile(actorOf(res), req.body as ProfileInputValues));
});

meRouter.put("/resume", candidate, validate({ body: uploadKeySchema }), async (req: Request, res: Response) => {
  res.json(await setResume(actorOf(res), (req.body as { key: string }).key));
});

meRouter.post("/resume/score", candidate, async (_req: Request, res: Response) => {
  res.json(await rescoreResume(actorOf(res)));
});

// Open jobs close to the resume on the profile — jobs only, never a score (B13b).
meRouter.get("/recommended-jobs", candidate, async (_req: Request, res: Response) => {
  res.json(await recommendedJobs(actorOf(res)));
});
