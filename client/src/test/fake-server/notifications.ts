// The fake server's notifications: the in-app mock body of
// lib/api/notifications.ts, which moved to HTTP in phases.md B8 (real rules:
// server/src/services/notifications.ts). Nothing here CREATES a notice — rows
// are written by other flows through internal.notify(). Every function works
// on the acting user's own rows only.

import type { AppNotification } from "@shared/types";
import { NOTIFICATION_PAGE } from "@shared/validation/platform";
import { ApiError, clone } from "../../lib/api/client";
import { db } from "../../lib/api/store";

/** The rows the list shows: the user's own, newest first, at most NOTIFICATION_PAGE. */
function shown(userId: string): AppNotification[] {
  return db.notifications
    .filter((n) => n.userId === userId)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .slice(0, NOTIFICATION_PAGE);
}

/** GET /api/notifications */
export function fakeGetNotifications(userId: string): AppNotification[] {
  return clone(shown(userId));
}

/** PATCH /api/notifications/:id/read — somebody else's id is the same 404 as
 *  a missing one. */
export function fakeMarkNotificationRead(userId: string, id: string): void {
  const n = db.notifications.find((x) => x.id === id && x.userId === userId);
  if (!n) throw new ApiError("We couldn't find that notification.", 404, "Refresh the list.");
  n.read = true;
}

/** POST /api/notifications/unread — the Undo of "Mark all read". */
export function fakeMarkNotificationsUnread(userId: string, ids: string[]): void {
  const set = new Set(ids);
  db.notifications.forEach((n) => {
    if (n.userId === userId && set.has(n.id)) n.read = false;
  });
}

/** POST /api/notifications/read-all — the rows the list shows. */
export function fakeMarkAllNotificationsRead(userId: string): void {
  shown(userId).forEach((n) => {
    n.read = true;
  });
}
