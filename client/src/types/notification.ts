// In-app notifications. The Notifications module has NO UI to create alerts —
// it is driven by events from other modules, mainly stage changes
// (pages-and-dataflow.md Scenario D).

export type NotificationKind =
  | "stage-change"
  | "new-applicant"
  | "job-closed"
  | "account";

export interface AppNotification {
  id: string;
  userId: string;
  kind: NotificationKind;
  message: string;
  read: boolean;
  /** Optional deep link, e.g. to the application or job the event concerns. */
  href?: string;
  createdAt: string;
}
