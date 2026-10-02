// /api/auth — login, logout, the current session, an invited recruiter's
// first login and the hidden super-admin gate (phases.md B5).
// Route table: docs/signup-and-approval-flow.md §16.
import { Router } from "express";
import { gateSchema, loginSchema, setupResendSchema, setupSchema } from "@shared/validation/auth.js";
import type { LoginInput, SetupInput } from "@shared/validation/auth.js";
import { sessionBody, type UserWithCompany } from "../lib/accounts.js";
import { prisma } from "../lib/db.js";
import { enums } from "../lib/enums.js";
import { clientIp } from "../lib/rateLimit.js";
import { clearSessionCookie, sessionFromRequest, setSessionCookie } from "../lib/session.js";
import { actorOf, requireAuth } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import { unlockSuperadmin } from "../services/gate.js";
import { login } from "../services/login.js";
import { completeSetup, resendSetupCode } from "../services/setup.js";

export const authRouter = Router();

/** Start a session for `user`: a fresh cookie, bound to their current tokenVersion. */
function signIn(res: Parameters<typeof setSessionCookie>[0], user: UserWithCompany) {
  setSessionCookie(res, {
    sub: user.id,
    role: enums.role.fromDb(user.role),
    companyId: user.companyId,
    tv: user.tokenVersion,
  });
  res.json(sessionBody(user));
}

// Public. Every refusal is an HttpError from the service (401 / 403 / 429).
authRouter.post("/login", validate({ body: loginSchema }), async (req, res) => {
  signIn(res, await login(req.body as LoginInput, clientIp(req)));
});

// Public and idempotent: it never errors on "not signed in". Bumping the
// tokenVersion makes a copied cookie useless at once (and signs the user out
// on every device — owner decision 2026-10-03).
authRouter.post("/logout", async (req, res) => {
  const claims = sessionFromRequest(req, { ignoreExpiration: true });
  if (claims) {
    await prisma.user.updateMany({
      where: { id: claims.sub, tokenVersion: claims.tv },
      data: { tokenVersion: { increment: 1 } },
    });
  }
  clearSessionCookie(res);
  res.status(204).end();
});

authRouter.get("/me", requireAuth, (_req, res) => {
  res.json(sessionBody(actorOf(res).user));
});

// The setup ticket is the credential of these two routes.
authRouter.post("/setup/resend", validate({ body: setupResendSchema }), async (req, res) => {
  res.json(await resendSetupCode((req.body as { ticket: string }).ticket));
});

authRouter.post("/setup", validate({ body: setupSchema }), async (req, res) => {
  signIn(res, await completeSetup(req.body as SetupInput));
});

// Public. A malformed body gets the same silent refusal as a wrong passphrase.
authRouter.post("/superadmin", async (req, res) => {
  const parsed = gateSchema.safeParse(req.body);
  signIn(res, await unlockSuperadmin(parsed.success ? parsed.data.passphrase : null, clientIp(req)));
});
