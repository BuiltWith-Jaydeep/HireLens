// A user's own in-app notices (phases.md B8). Rows are written by other flows
// through lib/notify.ts; nothing here creates one. Every query is filtered by
// the actor's id, so somebody else's notification is the same 404 as a missing
// one.
import type { AppNotification } from "@shared/types/index.js";
import { NOTIFICATION_PAGE } from "@shared/validation/platform.js";
import { prisma } from "../lib/db.js";
import { enums } from "../lib/enums.js";
import { HttpError } from "../lib/errors.js";
import type { Actor } from "../middleware/requireAuth.js";

/** GET /api/notifications — newest first, at most NOTIFICATION_PAGE rows. */
export async function listNotifications(actor: Actor): Promise<AppNotification[]> {
  const rows = await prisma.notification.findMany({
    where: { userId: actor.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: NOTIFICATION_PAGE,
  });
  return rows.map((n) => ({
    id: n.id,
    userId: n.userId,
    kind: enums.notificationKind.fromDb(n.kind),
    message: n.message,
    read: n.read,
    ...(n.href ? { href: n.href } : {}),
    ...(n.jobId ? { jobId: n.jobId } : {}),
    createdAt: n.createdAt.toISOString(),
  }));
}

/** PATCH /api/notifications/:id/read */
export async function markNotificationRead(actor: Actor, id: string): Promise<void> {
  const marked = await prisma.notification.updateMany({ where: { id, userId: actor.id }, data: { read: true } });
  if (marked.count !== 1) throw new HttpError(404, "We couldn't find that notification.", "Refresh the list.");
}

/** POST /api/notifications/unread — the Undo of "Mark all read". Ids that
 *  aren't the actor's own are left alone. */
export async function markNotificationsUnread(actor: Actor, ids: string[]): Promise<void> {
  await prisma.notification.updateMany({ where: { id: { in: ids }, userId: actor.id }, data: { read: false } });
}

/** POST /api/notifications/read-all — the rows the list shows (the newest
 *  NOTIFICATION_PAGE), so "Undo" can bring back exactly what changed. */
export async function markAllNotificationsRead(actor: Actor): Promise<void> {
  const shown = await prisma.notification.findMany({
    where: { userId: actor.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: NOTIFICATION_PAGE,
    select: { id: true },
  });
  await prisma.notification.updateMany({
    where: { id: { in: shown.map((n) => n.id) }, userId: actor.id, read: false },
    data: { read: true },
  });
}
