// Notification endpoints. This module has no UI to CREATE alerts — rows are
// written by other flows (approvals, stage changes). See pages-and-dataflow.md
// Scenario D.
//
// On the server since phases.md B8 (server/src/services/notifications.ts):
// every call works on the session cookie's user's own notifications, and the
// read / unread state is saved there — it survives a refresh.

import type { AppNotification } from "@shared/types";
import { http } from "./http";

export { NOTIFICATION_PAGE } from "@shared/validation/platform";

/** GET /api/notifications — newest first, at most NOTIFICATION_PAGE rows. */
export async function getNotifications(): Promise<AppNotification[]> {
  return http.get<AppNotification[]>("/notifications");
}

/** PATCH /api/notifications/:id/read — optimistic on the client. */
export async function markNotificationRead(id: string): Promise<void> {
  await http.patch<void>(`/notifications/${encodeURIComponent(id)}/read`);
}

/** POST /api/notifications/unread — the Undo of "Mark all read": marks these
 *  of the user's own notifications unread again. */
export async function markNotificationsUnread(ids: string[]): Promise<void> {
  await http.post<void>("/notifications/unread", { ids });
}

/** POST /api/notifications/read-all — marks the listed (newest
 *  NOTIFICATION_PAGE) notifications read. */
export async function markAllNotificationsRead(): Promise<void> {
  await http.post<void>("/notifications/read-all");
}
