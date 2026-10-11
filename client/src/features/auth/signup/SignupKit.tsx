// Shared building blocks of the 3-card signup wizards (recruiter and company
// admin), so both look exactly like the original recruiter wizard: dark
// gradient, logo, dot stepper, and three glass cards sliding sideways.

import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { passwordRequirements } from "./signupHelpers";

export const inputCls =
  "w-full rounded-2xl border bg-slate-950/50 border-white/10 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none";
export const selectCls =
  "w-full rounded-2xl border bg-slate-950/80 border-white/10 px-3 py-2.5 text-sm text-white focus:border-cyan-500 transition outline-none cursor-pointer";
export const labelCls = "space-y-1.5 text-xs font-semibold flex flex-col text-slate-300";

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <span data-field-error className="text-[10px] text-rose-500 font-mono mt-0.5">
      {message}
    </span>
  );
}

/**
 * Rules 7.1 / 15: Continue and Register are never greyed out. When one is
 * pressed with something missing, the errors appear next to their fields and
 * this takes the person to the first one (scroll + focus), so nobody has to
 * hunt for it. Pass it as the second argument of react-hook-form's
 * handleSubmit — it reads the form from the submit event.
 */
export function jumpToFirstError(_errors?: unknown, event?: { target?: unknown }) {
  const form = event?.target instanceof HTMLElement ? event.target : null;
  // The errors are drawn after this failed validation: look one frame later.
  window.requestAnimationFrame(() => {
    const message = form?.querySelector<HTMLElement>("[data-field-error]");
    if (!message) return;
    const field = message
      .closest("label, div")
      ?.querySelector<HTMLElement>("input:not([type=hidden]):not([type=file]), select, [role=combobox], textarea");
    (field ?? message).scrollIntoView?.({ block: "center", behavior: "smooth" });
    field?.focus({ preventScroll: true });
  });
}

export function FieldHint({ children }: { children: ReactNode }) {
  return <span className="text-[10px] font-normal text-slate-500">{children}</span>;
}

/** The page frame: background glows, logo, the 3-dot stepper and the
 *  sideways-sliding row of cards. */
export function SignupShell({ step, documentTitle, children }: { step: number; documentTitle: string; children: ReactNode }) {
  const [logoError, setLogoError] = useState(false);
  useEffect(() => {
    document.title = documentTitle;
  }, [documentTitle]);

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-[#022c22] via-[#0b1329] to-[#042f2e] flex flex-col items-center justify-between py-10 px-4 overflow-hidden relative font-sans">
      <div className="absolute top-1/4 left-1/4 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-teal-600/10 blur-[130px] pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 translate-x-1/2 translate-y-1/2 w-[35rem] h-[35rem] rounded-full bg-blue-600/10 blur-[150px] pointer-events-none" />

      <div className="flex flex-col items-center justify-center pt-2 pb-6 z-10">
        <Link to="/" className="flex items-center gap-3 transition hover:opacity-90">
          <img
            src="/photoes/noBgColor.png"
            alt="HireLens Logo"
            className="h-9 w-auto object-contain"
            onError={(e) => {
              e.currentTarget.style.display = "none";
              setLogoError(true);
            }}
          />
          {logoError && <span className="text-sm font-black tracking-[0.25em] text-white">HIRELENS</span>}
        </Link>
      </div>

      <div className="flex items-center justify-center gap-4 mb-6 z-10 select-none" aria-label={`Step ${step} of 3`}>
        {[1, 2, 3].map((n) => (
          <div key={n} className="flex items-center gap-4">
            {n > 1 && <div className={`h-[2px] w-12 transition-colors duration-500 ${step >= n ? "bg-cyan-400" : "bg-slate-700/50"}`} />}
            <div
              className={`w-3 h-3 rounded-full transition-all duration-500 ${
                step >= n ? "bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.6)] scale-110" : "bg-slate-700"
              }`}
            />
          </div>
        ))}
      </div>

      <div className="relative w-full overflow-hidden py-4 flex justify-start items-center">
        <div
          className="flex transition-transform duration-500 ease-out"
          style={{ transform: `translateX(calc(50vw - 220px - ${(step - 1) * 464}px))` }}
        >
          {children}
        </div>
      </div>

      <div className="pb-2 text-center z-10" />
    </div>
  );
}

/** One card of the wizard; the inactive ones are dimmed and not clickable. */
export function SignupCard({ active, title, children, footer }: { active: boolean; title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div
      aria-hidden={!active}
      className={`w-[440px] max-w-[88vw] mx-3 shrink-0 rounded-[32px] border p-8 sm:p-10 flex flex-col justify-between shadow-[0_25px_60px_rgba(0,0,0,0.45)] min-h-[580px] transition-all duration-500 ${
        active
          ? "border-white/15 bg-slate-900/80 backdrop-blur-[24px] opacity-100 blur-0 scale-100 pointer-events-auto"
          : "border-white/5 bg-slate-950/40 backdrop-blur-[4px] opacity-20 blur-[2.5px] scale-95 pointer-events-none"
      }`}
    >
      <div>
        <h2 className="text-xl font-bold tracking-tight text-white mb-5">{title}</h2>
        {children}
      </div>
      {footer}
    </div>
  );
}

export function PrimaryButton({ disabled, children, type = "submit", onClick }: { disabled?: boolean; children: ReactNode; type?: "submit" | "button"; onClick?: () => void }) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-2xl px-6 py-2.5 text-xs font-bold uppercase tracking-widest text-white transition-all duration-300 cursor-pointer ${
        disabled
          ? "bg-slate-800 text-slate-500 border border-white/5 opacity-50 cursor-not-allowed"
          : "bg-blue-700 hover:bg-blue-600 shadow-[0_4px_18px_rgba(29,78,216,0.35)] active:scale-[0.98]"
      }`}
    >
      {children}
    </button>
  );
}

export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-2xl border border-white/10 text-slate-400 hover:text-white hover:bg-slate-900 px-6 py-2.5 text-xs font-bold uppercase tracking-widest transition cursor-pointer"
    >
      Back
    </button>
  );
}

/** Live password rules, ticked off as they're met (rules.md Rule 7.5). */
export function PasswordChecks({ value }: { value: string }) {
  return (
    <div className="flex flex-row sm:flex-col flex-wrap gap-2 text-[10px] text-slate-400 shrink-0 mt-1 select-none">
      {passwordRequirements.map((req) => {
        const ok = req.test(value);
        return (
          <div key={req.label} className="flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full transition-colors duration-300 ${ok ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.6)]" : "bg-slate-600"}`} />
            <span className={ok ? "text-emerald-400 font-semibold" : "text-slate-500"}>{req.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function TermsLabel() {
  return (
    <span className="leading-tight">
      I agree to the{" "}
      <Link to="/terms" target="_blank" className="text-cyan-400 hover:underline">
        Terms
      </Link>{" "}
      and{" "}
      <Link to="/privacy" target="_blank" className="text-cyan-400 hover:underline">
        Privacy Policy
      </Link>
      .
    </span>
  );
}

/** The full-screen "working on it" overlay while a signup is submitted. */
export function SubmittingOverlay({ message }: { message: string }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 backdrop-blur-md">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-cyan-500 border-t-transparent shadow-[0_0_15px_rgba(6,182,212,0.4)]" />
      <p className="mt-4 text-xs font-bold uppercase tracking-widest text-cyan-400 animate-pulse">{message}</p>
    </div>
  );
}

