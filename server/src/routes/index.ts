import { Router, type Router as ApiRouter } from "express";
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
import { contactRouter } from "./contact.js";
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

/**
 * Every router under /api and where it is mounted. One list, so a test can
 * walk the whole route table (B18): a route answers 401 without a session
 * unless that test names it as public.
 */
export const API_MOUNTS: [path: string, router: ApiRouter][] = [
  ["/health", healthRouter],
  ["/auth", authRouter],
  ["/contact", contactRouter],
  ["/lookups", lookupsRouter],
  ["/internal", internalRouter],
  ["/me", meRouter],
  ["/uploads", uploadsRouter],
  ["/files", filesRouter],
  ["/admin", adminRouter],
  ["/super", superRouter],
  ["/templates", templatesRouter],
  ["/audit", auditRouter],
  ["/notifications", notificationsRouter],
  ["/jobs", jobsRouter],
  ["/applications", applicationsRouter],
  ["/evaluations", evaluationsRouter],
  ["/exam-text", examTextRouter],
  ["/analytics", analyticsRouter],
  ["/search", searchRouter],
];

/** Everything under /api. Each phase adds its domain's router to API_MOUNTS. */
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
    // eslint-disable-next-line no-control-regex -- the NUL is exactly what this looks for
    if (/%00|\u0000/i.test(req.originalUrl)) throw new HttpError(400, "That address isn't valid.");
    next();
  });
  api.use(sameOrigin);
  // Emails a request queues are delivered once it has answered (lib/email.ts).
  api.use(emailOutbox);
  // "View in browser" (B15): public, but only what the signed link itself carries.
  api.get("/email-view/:token", (req, res) => {
    res.json(readEmailView(String(req.params.token)));
  });
  for (const [path, router] of API_MOUNTS) api.use(path, router);
  return api;
}
