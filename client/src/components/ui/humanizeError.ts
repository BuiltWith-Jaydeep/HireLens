// Raw errors never reach the screen; ApiError already carries a human message
// plus an `action` string, and anything else falls back to a safe default.

import { ApiError } from "../../lib/api";

/** Translate any thrown value into a safe { message, action } pair. */
export function humanizeError(error: unknown): {
  message: string;
  action: string;
} {
  if (error instanceof ApiError) {
    return {
      message: error.message,
      action: error.action ?? "Try again in a moment.",
    };
  }
  // Never surface a stack trace or raw text (Rule 9.1 — also a security leak).
  return {
    message: "Something interrupted this request before it finished.",
    action: "Check your connection and try again.",
  };
}
