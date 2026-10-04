import { Router } from "express";
import { emailOutbox } from "../lib/email.js";
import { HttpError } from "../lib/errors.js";
import { readEmailView } from "../lib/emailView.js";
import { internalRouter } from "./internal.js";
import { lookupsRouter } from "./lookups.js";
import { sameOrigin } from "../middleware/sameOrigin.js";
import { adminRouter } from "./admin.js";
import { analyticsRouter } from "./analytics.js";
import { applicationsRouter, evaluationsRouter } from "./applications.js";
import { auditRouter } from "./audit.js";
import { authRouter } from "./auth.js";
import { examTextRouter } from "./exams.js";
import { filesRouter } from "./files.js";
import { healthRouter } from "./health.js";
import { jobsRouter } from "./jobs.js";
import { meRouter } from "./me.js";
import { notificationsRouter } from "./notifications.js";
import { searchRouter } from "./search.js";
import { superRouter } from "./super.js";
import { templatesRouter } from "./templates.js";
import { uploadsRouter } from "./uploads.js";

/** Everything under /api. Each phase mounts its domain's router here. */
export function createApiRouter(): Router {
  const api = Router();
  // Answers depend on who is asking — no browser or proxy may reuse one.
  api.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  // Postgres text can't hold a NUL: an id like "job-1%00" would reach the
  // database and come back as a 500. No real id or filter contains one.
  api.use((req, _res, next) => {
    if (/%00|\u0000/i.test(req.originalUrl)) throw new HttpError(400, "That address isn't valid.");
    next();
  });
  api.use(sameOrigin);
  // Emails a request queues are delivered once it has answered (lib/email.ts).
  api.use(emailOutbox);
  api.use("/health", healthRouter);
  api.use("/auth", authRouter);
  api.use("/lookups", lookupsRouter);
  api.use("/internal", internalRouter);
  // "View in browser" (B15): public, but only what the signed link itself carries.
  api.get("/email-view/:token", (req, res) => {
    res.json(readEmailView(String(req.params.token)));
  });
  api.use("/me", meRouter);
  api.use("/uploads", uploadsRouter);
  api.use("/files", filesRouter);
  api.use("/admin", adminRouter);
  api.use("/super", superRouter);
  api.use("/templates", templatesRouter);
  api.use("/audit", auditRouter);
  api.use("/notifications", notificationsRouter);
  api.use("/jobs", jobsRouter);
  api.use("/applications", applicationsRouter);
  api.use("/evaluations", evaluationsRouter);
  api.use("/exam-text", examTextRouter);
  api.use("/analytics", analyticsRouter);
  api.use("/search", searchRouter);
  return api;
}
