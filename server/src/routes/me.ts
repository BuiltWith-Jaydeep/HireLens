// /api/me — the signed-in user's own things: the account-status check (B5) and
// the candidate's profile and resume (B6).
import { Router, type Request, type Response } from "express";
import { changePasswordSchema, type ChangePasswordInput } from "@shared/validation/auth.js";
import {
  adminDetailsSchema,
  candidateNameSchema,
  profileInputSchema,
  type AdminDetailsValues,
  type CandidateNameValues,
  type ProfileInputValues,
} from "@shared/validation/formSchemas.js";
import { emailUpdatesSchema } from "@shared/validation/platform.js";
import { uploadKeySchema } from "@shared/validation/upload.js";
import { HttpError } from "../lib/errors.js";
import { sessionBody } from "../lib/accounts.js";
import { enums } from "../lib/enums.js";
import { sessionFromRequest, setSessionCookie } from "../lib/session.js";
import { actorOf, requireRole } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import { accountStatus } from "../services/accountStatus.js";
import { getEmailUpdates, setEmailUpdates } from "../services/eventEmails.js";
import { updateAdminDetails, updateCandidateName } from "../services/ownDetails.js";
import { changePassword } from "../services/passwords.js";
import { getProfile, rescoreResume, setPhoto, setResume, updateProfile } from "../services/profile.js";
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

// Change password (B17) — the caller's own. The super-admin has no password:
// the hidden gate's passphrase lives in the server's environment.
meRouter.post("/password", emailed, validate({ body: changePasswordSchema }), async (req: Request, res: Response) => {
  const user = await changePassword(actorOf(res), req.body as ChangePasswordInput);
  // Every session issued before is dead now; this browser gets a new one.
  setSessionCookie(res, {
    sub: user.id,
    role: enums.role.fromDb(user.role),
    companyId: user.companyId,
    tv: user.tokenVersion,
    // Still "not remembered" if that is how this browser signed in.
    remember: sessionFromRequest(req)?.remember,
  });
  res.json(sessionBody(user));
});

// Only candidates have a profile and a resume.
const candidate = requireRole("candidate");

// Their own details (Account page): a candidate's name, an admin's name, mobile
// and designation. Recruiters' details stay with their admin (S12).
meRouter.patch("/name", candidate, validate({ body: candidateNameSchema }), async (req: Request, res: Response) => {
  res.json(await updateCandidateName(actorOf(res), req.body as CandidateNameValues));
});

meRouter.patch("/details", requireRole("admin"), validate({ body: adminDetailsSchema }), async (req: Request, res: Response) => {
  res.json(await updateAdminDetails(actorOf(res), req.body as AdminDetailsValues));
});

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

// The profile photo (B19, D4): a checked upload of kind "photo", or none.
meRouter.put("/photo", candidate, validate({ body: uploadKeySchema }), async (req: Request, res: Response) => {
  res.json(await setPhoto(actorOf(res), (req.body as { key: string }).key));
});

meRouter.delete("/photo", candidate, async (_req: Request, res: Response) => {
  res.json(await setPhoto(actorOf(res), null));
});

// Open jobs close to the resume on the profile — jobs only, never a score (B13b).
meRouter.get("/recommended-jobs", candidate, async (_req: Request, res: Response) => {
  res.json(await recommendedJobs(actorOf(res)));
});
