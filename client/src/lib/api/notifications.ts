// Notification endpoints. This module has no UI to CREATE alerts — rows are
// written by other flows (mainly stage changes). See pages-and-dataflow.md
// Scenario D.

import type { AppNotification } from "@shared/types";
import { clone, latency, maybeFail } from "./client";
import { db } from "./store";

/** GET /api/me/notifications */
export async function getNotifications(
  userId: string
): Promise<AppNotification[]> {
  await latency(260, 520);
  maybeFail("load your notifications", "Retry in a moment.");

  const rows = db.notifications
    .filter((n) => n.userId === userId)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  return clone(rows);
}

/** PATCH /api/notifications/:id/read — optimistic on the client. */
export async function markNotificationRead(id: string): Promise<void> {
  await latency(180, 360);
  const n = db.notifications.find((x) => x.id === id);
  if (n) n.read = true;
}

/** PATCH /api/me/notifications/unread — the Undo of "Mark all read": marks
 *  these of the user's own notifications unread again. */
export async function markNotificationsUnread(userId: string, ids: string[]): Promise<void> {
  await latency(180, 360);
  const set = new Set(ids);
  db.notifications.forEach((n) => {
    if (n.userId === userId && set.has(n.id)) n.read = false;
  });
}

/** PATCH /api/me/notifications/read-all */
export async function markAllNotificationsRead(userId: string): Promise<void> {
  await latency(240, 460);
  maybeFail("mark your notifications as read", "Try again in a moment.");
  db.notifications.forEach((n) => {
    if (n.userId === userId) n.read = true;
  });
}
