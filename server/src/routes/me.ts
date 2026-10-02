// /api/me — the signed-in user's own things. B5 adds the account-status check;
// the profile and resume routes arrive in B6.
import { Router } from "express";
import { HttpError } from "../lib/errors.js";
import { sessionFromRequest } from "../lib/session.js";
import { accountStatus } from "../services/accountStatus.js";

export const meRouter = Router();

meRouter.get("/account-status", async (req, res) => {
  const claims = sessionFromRequest(req);
  const status = claims ? await accountStatus(claims) : null;
  if (!status) throw new HttpError(401, "Please sign in to continue.", "Sign in and try again.");
  res.json({ status });
});
