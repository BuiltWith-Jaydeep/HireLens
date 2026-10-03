// /api/internal — work the platform does for itself (B7): the daily expiry
// sweep, called by Vercel Cron with `Authorization: Bearer <CRON_SECRET>`.
// Vercel's cron sends a GET; POST is accepted too for a manual run.
import { createHash, timingSafeEqual } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { config } from "../config.js";
import { HttpError } from "../lib/errors.js";
import { sweepExpired } from "../services/sweep.js";

export const internalRouter = Router();

const digest = (value: string) => createHash("sha256").update(value).digest();

/** No secret configured = nobody gets in. Says nothing about why. */
const requireCron: RequestHandler = (req, _res, next) => {
  const given = req.headers.authorization ?? "";
  const expected = config.cronSecret ? `Bearer ${config.cronSecret}` : null;
  if (!expected || !timingSafeEqual(digest(given), digest(expected))) {
    throw new HttpError(404, "We couldn't find what you were looking for.");
  }
  next();
};

const sweep: RequestHandler = async (_req, res) => {
  res.json(await sweepExpired({ uploads: true }));
};

internalRouter.get("/sweep", requireCron, sweep);
internalRouter.post("/sweep", requireCron, sweep);
