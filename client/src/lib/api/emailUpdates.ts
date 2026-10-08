// "Email me about updates" and the web copy of an email (phases.md B15).
//
// The switch is always the signed-in person's own (the server reads the
// cookie). It covers the hiring-event emails only — codes and account emails
// always go.

import { http } from "./http";

export interface EmailUpdates {
  enabled: boolean;
  /** HireLens switched this reader's update emails off for everyone; `enabled` is kept for afterwards. */
  paused: boolean;
}

/** GET /api/me/email-updates */
export async function getEmailUpdates(): Promise<EmailUpdates> {
  return http.get<EmailUpdates>("/me/email-updates");
}

/** PATCH /api/me/email-updates */
export async function setEmailUpdates(enabled: boolean): Promise<EmailUpdates> {
  return http.patch<EmailUpdates>("/me/email-updates", { enabled });
}

/** What a "view in browser" link shows: a job title and counts — never a person. */
export interface EmailView {
  kind: "capacity-reached" | "job-closed";
  title: string;
  meter?: { label: string; value: number; of: number };
  split?: { title: string; parts: { label: string; value: number }[] };
  table?: { title: string; rows: { label: string; value: string }[] };
}

/** GET /api/email-view/:token — public; an old or changed link answers 404. */
export async function getEmailView(token: string): Promise<EmailView> {
  return http.get<EmailView>(`/email-view/${encodeURIComponent(token)}`);
}
