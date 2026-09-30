// Six single-digit boxes for a one-time email code. Typing moves forward,
// Backspace moves back, and pasting "123456" (or "123 456") fills them all
// (rules.md Rule 7.6: forgiving input).

import { useRef } from "react";

export const OTP_LENGTH = 6;

export function OtpInput({
  value,
  onChange,
  onComplete,
  disabled,
}: {
  value: string;
  onChange: (next: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => value[i] ?? "");

  const set = (next: string) => {
    const clean = next.replace(/\D/g, "").slice(0, OTP_LENGTH);
    onChange(clean);
    if (clean.length === OTP_LENGTH) onComplete?.(clean);
    return clean;
  };

  return (
    <div className="flex justify-center gap-2" role="group" aria-label="6-digit code">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={d}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${i + 1}`}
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
          onFocus={(e) => e.target.select()}
          className="h-12 w-10 rounded-xl border border-white/15 bg-slate-950/50 text-center text-lg font-bold text-white outline-none transition focus:border-cyan-400 focus:ring-4 focus:ring-cyan-500/10 disabled:opacity-50 sm:w-11"
        />
      ))}
    </div>
  );
}
