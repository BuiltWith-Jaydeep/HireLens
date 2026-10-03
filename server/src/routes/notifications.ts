// /api/notifications — the signed-in user's own notices (phases.md B8), for
// every role. Route table: docs/signup-and-approval-flow.md §16.
import { Router, type Request, type Response } from "express";
import { idParamSchema, notificationIdsSchema } from "@shared/validation/platform.js";
import { actorOf, requireAuth } from "../middleware/requireAuth.js";
import { validate } from "../middleware/validate.js";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  markNotificationsUnread,
} from "../services/notifications.js";

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get("/", async (_req: Request, res: Response) => {
  res.json(await listNotifications(actorOf(res)));
});

notificationsRouter.post("/read-all", async (_req: Request, res: Response) => {
  await markAllNotificationsRead(actorOf(res));
  res.status(204).end();
});

notificationsRouter.post("/unread", validate({ body: notificationIdsSchema }), async (req: Request, res: Response) => {
  await markNotificationsUnread(actorOf(res), (req.body as { ids: string[] }).ids);
  res.status(204).end();
});

notificationsRouter.patch("/:id/read", validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  await markNotificationRead(actorOf(res), (req.params as { id: string }).id);
  res.status(204).end();
});
