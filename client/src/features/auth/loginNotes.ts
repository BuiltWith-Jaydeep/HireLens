// The login screen's answers as titled notes (design-spec.md section 7). The server sends a
// message sentence, a next step and, for some answers, a code; this picks the title and the kind.
// An answer we don't know falls back to a plain bad note with the server's own sentences, so a
// reworded server message can never hide what happened.

import { ApiError } from "../../lib/api";
import type { NoteKind } from "../../components/night/NightNote";

export interface LoginNote {
  kind: NoteKind;
  title: string;
  /** The server's sentence(s): carries the facts (company, reason, date). */
  text?: string;
  /** Offer "Reset password" as the next step. */
  resetLink?: boolean;
  /** Offer "Try again" (the connection failed, nothing was sent). */
  retry?: boolean;
}

const OFFLINE = "Check your internet connection, then try again. Nothing was sent.";

const joined = (err: ApiError) => [err.message, err.action].filter(Boolean).join(" ");

export function loginNote(err: unknown): LoginNote {
  if (!(err instanceof ApiError)) {
    // fetch() itself failed: there is no server answer at all.
    return { kind: "bad", title: "We can't reach HireLens", text: OFFLINE, retry: true };
  }
  switch (err.code) {
    case "pending-approval":
      return { kind: "warn", title: err.message.includes("registration") ? "Waiting for HireLens review" : "Waiting for your company's admin", text: joined(err) };
    case "request-rejected":
      return { kind: "bad", title: "Your request wasn't approved", text: joined(err) };
    case "company-disabled":
      return { kind: "bad", title: "Your company is paused on HireLens", text: joined(err) };
    case "human-check":
      // The server asks for the robot check: either on a wrong try (3rd+) or before one.
      return err.status === 401
        ? { kind: "bad", title: "That email and password don't match", text: "Check for a typo, or reset your password if you've forgotten it.", resetLink: true }
        : { kind: "info", title: "Confirm you're human to continue", text: "After a few wrong tries we ask for a quick check before the next one." };
    default:
  }
  if (err.status === 401) {
    return { kind: "bad", title: "That email and password don't match", text: "Check for a typo, or reset your password if you've forgotten it.", resetLink: true };
  }
  if (err.status === 429) {
    return { kind: "bad", title: "Too many tries for this email", text: `To keep your account safe, logging in is paused for a while. ${err.action ?? ""} You can reset your password now instead.`.replace(/\s+/g, " ").trim(), resetLink: true };
  }
  if (/disabled/i.test(err.message)) return { kind: "bad", title: "This account is disabled", text: joined(err) };
  if (/temporary password has expired/i.test(err.message)) return { kind: "warn", title: "Your temporary password has expired", text: joined(err) };
  if (err.status === 0 || err.status >= 500) return { kind: "bad", title: "HireLens hit a problem", text: `${err.message} ${err.action ?? ""}`.trim(), retry: true };
  return { kind: "bad", title: err.message, text: err.action };
}
