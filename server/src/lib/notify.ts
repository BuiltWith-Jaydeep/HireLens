// In-app notices: one Notification row, written in the caller's transaction
// (the change and its notice are saved together, or not at all).
import type { NotificationKind } from "@shared/types/index.js";
import type { Db } from "./accounts.js";
import { enums } from "./enums.js";
import { newId } from "./ids.js";

/** `href` is a path inside the app, e.g. "/admin/recruiters?tab=requests". */
export function notify(db: Db, userId: string, kind: NotificationKind, message: string, href: string) {
  return db.notification.create({
    data: { id: newId("notification"), userId, kind: enums.notificationKind.toDb(kind), message, href },
  });
}
