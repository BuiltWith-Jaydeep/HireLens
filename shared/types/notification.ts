// In-app notifications. The Notifications module has NO UI to create alerts —
// it is driven by events from other modules, mainly stage changes
// (pages-and-dataflow.md Scenario D).

export type NotificationKind =
  | "stage-change"
  | "new-applicant"
  | "application-withdrawn"
  /** A candidate in the final stage declined the offer. */
  | "offer-declined"
  | "job-closed"
  /** A job's confirmed count reached its vacancies. Attention only — the job
   *  stays open. Sent to the owner and all admins, once per crossing. */
  | "capacity-reached"
  /** A recruiter asked to close a job; an admin must finalize it. */
  | "close-requested"
  | "close-cancelled"
  /** Admins are alerted whenever a candidate reaches a job's final stage. */
  | "candidate-hired"
  /** A deleted recruiter's active jobs were moved to this recruiter. */
  | "job-reassigned"
  /** Someone is waiting for this user's approval: a recruiter asking to join
   *  (to the company admin) or a company / company change (to super-admins). */
  | "access-requested"
  | "account"
  /** To the super-admin: an email that failed, a health check's result. */
  | "platform";

export interface AppNotification {
  id: string;
  userId: string;
  kind: NotificationKind;
  message: string;
  read: boolean;
  /** Optional deep link, e.g. to the application or job the event concerns. */
  href?: string;
  /** The job this notification is about, when there is one. */
  jobId?: string;
  createdAt: string;
}

export const NOTIFICATION_KIND_LABEL: Record<NotificationKind, string> = {
  "stage-change": "Stage change",
  "new-applicant": "New applicant",
  "application-withdrawn": "Withdrawn",
  "offer-declined": "Offer declined",
  "job-closed": "Job closed",
  "capacity-reached": "Capacity reached",
  "close-requested": "Close request",
  "close-cancelled": "Close request withdrawn",
  "candidate-hired": "Candidate selected",
  "job-reassigned": "Jobs reassigned",
  "access-requested": "Access request",
  account: "Account",
  platform: "System",
};
