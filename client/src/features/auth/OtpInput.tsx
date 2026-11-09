// Six single-digit boxes for a one-time email code (Phase 4).
//
//   typing    moves forward, Backspace moves back, a digit pops in and its box lights;
//   pasting   "123456" / "123 456" / "123-456" fills all six, in any box;
//   Paste     a button reads the clipboard and fills only when it holds exactly six
//             digits (hidden where the Clipboard API is missing);
//   done      onComplete fires ONCE per full code (auto-submit; a re-render or a
//             second event with the same code never fires it again);
//   status    "checking" locks the boxes and runs a soft wave, "success" is green,
//             "error" is red with a gentle shake, clears nothing itself and puts
//             the cursor back in box 1 (the caller clears `value`).
//
// Same contract as before — value / onChange / onComplete / disabled — plus optional
// status, message and showPaste, so every caller keeps working untouched.

import { useEffect, useRef, useState } from "react";
import { ClipboardPasteIcon } from "../../components/ui/icons";

import { OTP_LENGTH, codeFromText, type OtpStatus } from "./otp";

export function OtpInput({
  value,
  onChange,
  onComplete,
  disabled,
  status = "idle",
  message,
  showPaste = true,
}: {
  value: string;
  onChange: (next: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  status?: OtpStatus;
  /** One line under the boxes: tries left, "expired", "Code accepted" … (tone follows `status`). */
  message?: string;
  /** Show the Paste button where the browser can read the clipboard. Default true. */
  showPaste?: boolean;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const fired = useRef<string | null>(null);
  const [pasteMiss, setPasteMiss] = useState(false);
  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => value[i] ?? "");
  const locked = disabled || status === "checking" || status === "success";
  const canPaste =
    showPaste && typeof navigator !== "undefined" && typeof navigator.clipboard?.readText === "function";

  // An emptied or edited code can be submitted again.
  useEffect(() => {
    if (value.length < OTP_LENGTH) fired.current = null;
  }, [value]);

  // A wrong code: the caller clears it and the cursor goes back to the first box.
  useEffect(() => {
    if (status === "error") refs.current[0]?.focus();
  }, [status]);

  const set = (next: string) => {
    const clean = next.replace(/\D/g, "").slice(0, OTP_LENGTH);
    setPasteMiss(false);
    onChange(clean);
    if (clean.length === OTP_LENGTH && fired.current !== clean) {
      fired.current = clean;
      onComplete?.(clean);
    }
    return clean;
  };

  const pasteFromClipboard = async () => {
    try {
      const code = codeFromText(await navigator.clipboard.readText());
      if (!code) {
        setPasteMiss(true);
        return;
      }
      set(code);
      refs.current[OTP_LENGTH - 1]?.focus();
    } catch {
      // Permission refused or no clipboard: say so, the boxes still work.
      setPasteMiss(true);
    }
  };

  const tone = status === "error" ? "bad" : status === "success" ? "ok" : undefined;
  const line = pasteMiss ? "No 6-digit code on your clipboard. Copy it from the email first." : message;

  return (
    <div className="hl-otp-root">
      <div className="hl-otp" role="group" aria-label="6-digit code" data-status={status}>
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
            style={{ "--i": i } as React.CSSProperties}
            className="hl-otp-box"
            data-filled={d !== ""}
            value={d}
            disabled={locked}
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            aria-label={`Digit ${i + 1}`}
            aria-invalid={status === "error" || undefined}
            maxLength={OTP_LENGTH}
            onChange={(e) => {
              const typed = e.target.value.replace(/\D/g, "");
              if (!typed) {
                set(value.slice(0, i) + value.slice(i + 1));
                return;
              }
              // Pasting several digits into one box fills from here on.
              const clean = set(value.slice(0, i) + typed + value.slice(i + typed.length));
              refs.current[Math.min(clean.length, OTP_LENGTH - 1)]?.focus();
            }}
            onKeyDown={(e) => {
              if (e.key === "Backspace" && !digits[i] && i > 0) refs.current[i - 1]?.focus();
              if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
              if (e.key === "ArrowRight" && i < OTP_LENGTH - 1) refs.current[i + 1]?.focus();
            }}
            onPaste={(e) => {
              // "123 456" is 7 characters: read the clipboard ourselves so maxLength can't cut it.
              const pasted = e.clipboardData.getData("text").replace(/\D/g, "");
              if (!pasted) return;
              e.preventDefault();
              const clean = set(value.slice(0, i) + pasted + value.slice(i + pasted.length));
              refs.current[Math.min(clean.length, OTP_LENGTH - 1)]?.focus();
            }}
            onFocus={(e) => e.target.select()}
          />
        ))}
      </div>
      {(canPaste || line) && (
        <div className="hl-otp-tools">
          {canPaste && !locked && (
            <button type="button" className="hl-otp-paste" onClick={() => void pasteFromClipboard()}>
              <ClipboardPasteIcon size={16} /> Paste code
            </button>
          )}
          {line && (
            <span className="hl-otp-msg" data-tone={pasteMiss ? "bad" : tone} role={tone === "bad" || pasteMiss ? "status" : undefined}>
              {line}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
