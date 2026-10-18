// /api/auth — login, logout, the current session, an invited recruiter's
// first login and the hidden super-admin gate (phases.md B5).
// Route table: docs/signup-and-approval-flow.md §16.
import { Router } from "express";
import {
  forgotPasswordSchema,
  gateSchema,
  loginSchema,
  resetPasswordSchema,
  setupResendSchema,
  setupSchema,
} from "@shared/validation/auth.js";
import type { LoginInput, ResetPasswordInput, SetupInput } from "@shared/validation/auth.js";
import { sessionBody, type UserWithCompany } from "../lib/accounts.js";
import { prisma } from "../lib/db.js";
import { enums } from "../lib/enums.js";
import { clientIp } from "../lib/rateLimit.js";
import { clearSessionCookie, sessionFromRequest, setSessionCookie } from "../lib/session.js";
import { actorOf, requireAuth } from "../middleware/requireAuth.js";
import { publicWriteLimit } from "../middleware/publicWriteLimit.js";
import { validate } from "../middleware/validate.js";
import { unlockSuperadmin } from "../services/gate.js";
import { login } from "../services/login.js";
import { requestPasswordReset, resetPassword } from "../services/passwords.js";
import { completeSetup, resendSetupCode } from "../services/setup.js";
import {
  candidateSignupSchema,
  companySignupSchema,
  recruiterSignupSchema,
  requestStatusSchema,
  sendCodeSchema,
  verifyEmailSchema,
  type CandidateSignupBody,
  type CompanySignupBody,
  type RecruiterSignupBody,
} from "@shared/validation/signup.js";
import { requireHuman } from "../lib/turnstile.js";
import { registerCandidate, registerCompany, requestRecruiterAccess } from "../services/signup.js";
import { requestStatus, sendVerificationCode, verifyEmail } from "../services/verifyEmail.js";

export const authRouter = Router();

/** Start a session for `user`: a fresh cookie, bound to their current tokenVersion. */
function signIn(res: Parameters<typeof setSessionCookie>[0], user: UserWithCompany, remember?: boolean) {
  setSessionCookie(res, {
    sub: user.id,
    role: enums.role.fromDb(user.role),
    companyId: user.companyId,
    tv: user.tokenVersion,
    remember,
  });
  res.json(sessionBody(user));
}

// Public. Every refusal is an HttpError from the service (401 / 403 / 429).
authRouter.post("/login", validate({ body: loginSchema }), async (req, res) => {
  const input = req.body as LoginInput;
  signIn(res, await login(input, clientIp(req)), input.remember);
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
authRouter.post("/setup/resend", publicWriteLimit, validate({ body: setupResendSchema }), async (req, res) => {
  res.json(await resendSetupCode((req.body as { ticket: string }).ticket));
});

authRouter.post("/setup", publicWriteLimit, validate({ body: setupSchema }), async (req, res) => {
  signIn(res, await completeSetup(req.body as SetupInput));
});

// ------------------------------------------------ signups and email codes (B7) ---
// Public. Each one can make HireLens email an address nobody has proved yet,
// so each is behind Turnstile and counted per network and per inbox.

authRouter.post("/signup", validate({ body: candidateSignupSchema }), requireHuman, async (req, res) => {
  res.status(201).json(await registerCandidate(req.body as CandidateSignupBody, clientIp(req)));
});

authRouter.post("/company-signup", validate({ body: companySignupSchema }), requireHuman, async (req, res) => {
  res.status(201).json(await registerCompany(req.body as CompanySignupBody, clientIp(req)));
});

authRouter.post("/recruiter-requests", validate({ body: recruiterSignupSchema }), requireHuman, async (req, res) => {
  res.status(201).json(await requestRecruiterAccess(req.body as RecruiterSignupBody, clientIp(req)));
});

authRouter.post("/verify-email/send", validate({ body: sendCodeSchema }), requireHuman, async (req, res) => {
  res.json(await sendVerificationCode((req.body as { email: string }).email, clientIp(req)));
});

// A candidate (or anyone re-verifying) is signed in by the code AND their
// password (audit GA-001); a company or recruiter signup is told who reviews
// it next.
authRouter.post("/verify-email", publicWriteLimit, validate({ body: verifyEmailSchema }), async (req, res) => {
  const { email, code, password } = req.body as { email: string; code: string; password: string };
  const result = await verifyEmail(email, code, password);
  if (result.outcome !== "signed-in") {
    res.json(result);
    return;
  }
  const { user } = result;
  setSessionCookie(res, { sub: user.id, role: enums.role.fromDb(user.role), companyId: user.companyId, tv: user.tokenVersion });
  res.json({ outcome: "signed-in", ...sessionBody(user) });
});

// BUG-007: the "awaiting approval" screen polls this to show a decision
// without the user refreshing or logging in. Public (there's no session yet)
// and rate-limited; the ticket alone decides what anyone sees.
authRouter.post("/request-status", publicWriteLimit, validate({ body: requestStatusSchema }), async (req, res) => {
  res.json(await requestStatus((req.body as { ticket: string }).ticket));
});

// ------------------------------------------------- forgot password (B17) ---
// Public. The first sends an email to an address nobody has proved, so it is
// behind Turnstile from its first day and answers the same for every email.
authRouter.post("/forgot-password", validate({ body: forgotPasswordSchema }), requireHuman, async (req, res) => {
  res.json(await requestPasswordReset((req.body as { email: string }).email, clientIp(req)));
});

// Nobody is signed in by a reset: the person logs in with the new password.
// Behind Turnstile (audit GE-002): every code guess costs a token.
authRouter.post("/reset-password", publicWriteLimit, validate({ body: resetPasswordSchema }), requireHuman, async (req, res) => {
  await resetPassword(req.body as ResetPasswordInput);
  res.json({ reset: true });
});

// Public. A malformed body gets the same silent refusal as a wrong passphrase —
// and so does a missing "not a robot" token, which is checked first (B18).
authRouter.post("/superadmin", async (req, res) => {
  const parsed = gateSchema.safeParse(req.body);
  const token = (req.body as { turnstileToken?: unknown } | undefined)?.turnstileToken;
  signIn(res, await unlockSuperadmin(parsed.success ? parsed.data.passphrase : null, clientIp(req), token));
});
