// /forgot-password — reset a forgotten password with an email code (phases.md B17).
//
//   1. the email  → the server emails a 6-digit code to an account that can
//                   log in. It answers the same for every address, so this
//                   page never learns (or shows) whether an account exists.
//   2. the code + a new password → every session ends; the person logs in
//                   with the new password.
//
// Both steps are behind the "not a robot" check every time: step 1 makes
// HireLens email an address nobody has proved, step 2 is where a code is guessed.

import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { EyeIcon as Eye, EyeOffIcon as EyeOff, LockIcon as Lock, MailIcon as Mail } from "../components/ui/icons";
import AuthLayout from "../features/auth/AuthLayout";
import { OtpInput } from "../features/auth/OtpInput";
import { OTP_LENGTH, useOtpFlow } from "../features/auth/otp";
import { humanCheckMessage, useTurnstile } from "../features/auth/Turnstile";
import { humanizeError } from "../components/ui/humanizeError";
import { passwordProblem, requestPasswordReset, resetPassword } from "../lib/api";

const RULES = [
  { label: "8+ characters", test: (v: string) => v.length >= 8 },
  { label: "a number", test: (v: string) => /[0-9]/.test(v) },
  { label: "a symbol", test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INPUT =
  "w-full rounded-xl border border-white/10 bg-slate-950/40 py-2.5 text-sm text-neutral-100 outline-none transition placeholder-neutral-500 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10";
const SUBMIT =
  "rounded-xl bg-blue-600 py-3 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-blue-500 active:scale-[0.98] disabled:cursor-wait disabled:opacity-60";

const said = (err: unknown) => {
  const { message, action } = humanizeError(err);
  return action ? `${message} ${action}` : message;
};

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const human = useTurnstile();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const otp = useOtpFlow();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  const rules = useMemo(() => RULES.map((r) => ({ ...r, ok: r.test(password) })), [password]);
  const address = email.trim().toLowerCase();

  /** Step 1, and "send a new code" on step 2. */
  const send = async () => {
    if (busy) return;
    setError(null);
    if (!EMAIL.test(address)) {
      setError("Enter the email address of your account.");
      setStep("email");
      emailRef.current?.focus();
      return;
    }
    if (!human.ready) {
      setError(humanCheckMessage(human.status));
      return;
    }
    setBusy(true);
    try {
      const { resendIn } = await requestPasswordReset(address, human.token);
      setWait(resendIn);
      setCode("");
      setStep("code");
    } catch (err) {
      setError(said(err));
    } finally {
      // A token works once: the next send needs a new one.
      human.reset();
      setBusy(false);
    }
  };

  const save = async () => {
    if (busy) return;
    setError(null);
    // The button stays clickable: say what is missing and go there (rules.md 7.1).
    if (code.length !== OTP_LENGTH) {
      setError("Enter the 6-digit code from the email.");
      return;
    }
    const problem = passwordProblem(password);
    if (problem) {
      setError(`That password is too weak. ${problem}`);
      passwordRef.current?.focus();
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don't match.");
      confirmRef.current?.focus();
      return;
    }
    if (!human.ready) {
      setError(humanCheckMessage(human.status));
      return;
    }
    setBusy(true);
    try {
      otp.checking();
      await resetPassword({ email: address, code, password, turnstileToken: human.token });
      otp.ok();
      navigate("/login", { replace: true, state: { notice: "Your password was changed. Log in with the new one." } });
    } catch (err) {
      setError(said(err));
      otp.fail();
      setBusy(false);
      // A token works once: the next try needs a new one.
      human.reset();
    }
  };

  const onEmail = step === "email";

  // One form for both steps: the "not a robot" box keeps its place in the page,
  // so the widget Cloudflare drew into it survives the change of step.
  return (
    <AuthLayout
      title={onEmail ? "Reset Password" : "Choose a new password"}
      description={
        onEmail
          ? "Enter your account's email address and we'll send you a 6-digit code."
          : `If ${address} has a HireLens account, a 6-digit code is on its way. Enter it and choose a new password.`
      }
      brandText="HIRE LENS"
      documentTitle="Reset Password — HireLens"
    >
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void (onEmail ? send() : save());
        }}
      >
        <div key="top" className="flex flex-col gap-5">
          {onEmail ? (
            <label className="flex flex-col gap-1.5 text-left text-xs font-semibold tracking-wider text-neutral-300" htmlFor="forgot-email">
              Email Address
              <span className="relative">
                <Mail className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
                <input
                  id="forgot-email"
                  ref={emailRef}
                  type="email"
                  autoComplete="email"
                  autoFocus
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={`${INPUT} pl-11 pr-4`}
                />
              </span>
            </label>
          ) : (
            <>
              <OtpInput
                value={code}
                onChange={(c) => {
                  setCode(c);
                  otp.clear();
                }}
                // The code is one of several fields here: the 6th digit moves on to the new password.
                onComplete={() => passwordRef.current?.focus()}
                disabled={busy}
                status={otp.status}
                message={otp.message}
              />
              <div className="flex items-center justify-between gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStep("email");
                  }}
                  className="font-semibold text-neutral-400 hover:text-white hover:underline"
                >
                  Wrong email?
                </button>
                <button
                  type="button"
                  onClick={() => void send()}
                  disabled={wait > 0 || busy}
                  className="font-semibold text-cyan-400 hover:underline disabled:cursor-not-allowed disabled:text-neutral-500 disabled:no-underline"
                >
                  {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
                </button>
              </div>
            </>
          )}
        </div>

        <div key="human">{human.widget}</div>

        <div key="bottom" className="flex flex-col gap-5">
          {!onEmail && (
            <>
              <label className="flex flex-col gap-1.5 text-left text-xs font-semibold text-neutral-300" htmlFor="reset-password">
                New password
                <span className="relative">
                  <Lock className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
                  <input
                    id="reset-password"
                    ref={passwordRef}
                    type={show ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={`${INPUT} pl-11 pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShow((v) => !v)}
                    aria-label={show ? "Hide password" : "Show password"}
                    className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center text-neutral-400 hover:text-white"
                  >
                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </span>
              </label>
              <ul className="flex flex-wrap gap-3 text-[11px]">
                {rules.map((r) => (
                  <li key={r.label} className={r.ok ? "text-emerald-400" : "text-neutral-500"}>
                    {r.ok ? "✓" : "○"} {r.label}
                  </li>
                ))}
              </ul>
              <label className="flex flex-col gap-1.5 text-left text-xs font-semibold text-neutral-300" htmlFor="reset-confirm">
                Confirm password
                <input
                  id="reset-confirm"
                  ref={confirmRef}
                  type={show ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className={`${INPUT} px-4`}
                />
                {confirm && confirm !== password && <span className="text-[11px] text-rose-400">The passwords don't match.</span>}
              </label>
            </>
          )}

          {error && (
            <p role="alert" className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-left text-xs text-rose-400">
              ⚠ {error}
            </p>
          )}
          <button type="submit" disabled={busy} className={SUBMIT}>
            {onEmail ? (busy ? "Sending…" : "Send the code") : busy ? "Saving…" : "Save the new password"}
          </button>
          {!onEmail && (
            <p className="text-left text-[11px] text-neutral-500">
              No email after a few minutes? Check the spam folder and the address above. An account that is waiting for
              approval, disabled, or not set up yet can't be reset here.
              {import.meta.env.DEV && (
                <>
                  {" "}
                  Local development with <strong className="text-neutral-300">EMAIL_MODE=log</strong>: the code is printed in
                  the server terminal.
                </>
              )}
            </p>
          )}
          <p className="pt-1 text-center">
            <Link to="/login" className="text-xs font-semibold text-blue-400 transition-colors hover:text-blue-300 hover:underline">
              Back to Login
            </Link>
          </p>
        </div>
      </form>
    </AuthLayout>
  );
}
