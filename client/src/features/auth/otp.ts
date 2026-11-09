// OtpInput's logic: length, status, loose-text parsing and the state hook.

import { useCallback, useState } from "react";

export const OTP_LENGTH = 6;

export type OtpStatus = "idle" | "checking" | "success" | "error";

/** Pull a 6-digit code out of loose text ("123 456", "Your code: 123-456"). */
export function codeFromText(text: string): string | null {
  const digits = text.replace(/\D/g, "");
  return digits.length === OTP_LENGTH ? digits : null;
}

/** The server allows this many wrong tries per code (platform setting `otpMaxAttempts`, default 5). */
export const OTP_TRIES = 5;

/**
 * The state behind an OtpInput: idle → checking → success | error, plus a count of THIS page's
 * wrong tries. The server answers every bad code the same way and never says how many tries are
 * left (rules.md B17), so the count is a hint kept on the page — it is wording, not a lock.
 */
export function useOtpFlow(maxTries = OTP_TRIES) {
  const [status, setStatus] = useState<OtpStatus>("idle");
  const [wrong, setWrong] = useState(0);
  const left = Math.max(0, maxTries - wrong);
  const checking = useCallback(() => setStatus("checking"), []);
  const ok = useCallback(() => setStatus("success"), []);
  const fail = useCallback(() => {
    setWrong((n) => n + 1);
    setStatus("error");
  }, []);
  /** Back to idle (typing again). */
  const clear = useCallback(() => setStatus((s) => (s === "error" ? "idle" : s)), []);
  /** A fresh code was sent: the count starts over. */
  const fresh = useCallback(() => {
    setWrong(0);
    setStatus("idle");
  }, []);
  const message =
    status !== "error"
      ? undefined
      : left > 0
        ? `That code didn't work. ${left} ${left === 1 ? "try" : "tries"} left before you need a new code.`
        : "That code didn't work. Send a new code to try again.";
  return { status, left, message, checking, ok, fail, clear, fresh };
}

