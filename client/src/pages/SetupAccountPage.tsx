// /setup-account — an invited recruiter's first login. Their company admin
// created the account with a temporary password; the login form checked it
// and sent a code. Here they prove the email and choose their own password,
// and the account becomes active.

import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { EyeIcon as Eye, EyeOffIcon as EyeOff, LockIcon as Lock } from "../components/ui/icons";
import AuthLayout from "../features/auth/AuthLayout";
import { OtpInput } from "../features/auth/OtpInput";
import { OTP_LENGTH, useOtpFlow } from "../features/auth/otp";
import { humanizeError } from "../components/ui/humanizeError";
import { completeAccountSetup, passwordProblem, resendSetupCode } from "../lib/api";
import { HOME_FOR_ROLE, useSessionStore } from "../stores/sessionStore";

const RULES = [
  { label: "8+ characters", test: (v: string) => v.length >= 8 },
  { label: "a number", test: (v: string) => /[0-9]/.test(v) },
  { label: "a symbol", test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

export default function SetupAccountPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { email, ticket } = (location.state ?? {}) as { email?: string; ticket?: string };
  const signIn = useSessionStore((s) => s.signIn);

  const [code, setCode] = useState("");
  const otp = useOtpFlow();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(60);
  const [resending, setResending] = useState(false);
  const codeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  const rules = useMemo(() => RULES.map((r) => ({ ...r, ok: r.test(password) })), [password]);

  /** What is still missing, and where to take the person (Rules 7.1 / 15: the
   *  button stays clickable and says so instead of greying out). */
  const missing = (): { message: string; focus: () => void } | null => {
    if (code.length !== OTP_LENGTH) {
      return {
        message: `Enter the ${OTP_LENGTH}-digit code we emailed you.`,
        focus: () => codeRef.current?.querySelector("input")?.focus(),
      };
    }
    const problem = passwordProblem(password);
    if (problem) return { message: problem, focus: () => document.getElementById("setup-password")?.focus() };
    if (password !== confirm) {
      return { message: "The two passwords don't match.", focus: () => document.getElementById("setup-confirm")?.focus() };
    }
    return null;
  };

  if (!ticket) {
    return (
      <AuthLayout title="Set up your account" description="Start from the login page." documentTitle="Set up your account — HireLens">
        <p className="text-sm text-neutral-300">
          Log in with the temporary password your company's admin gave you — we'll send a code to your email and bring you
          back here.
        </p>
        <Link to="/login" className="mt-6 block text-center text-xs font-bold uppercase tracking-widest text-cyan-400 hover:underline">
          Go to log in
        </Link>
      </AuthLayout>
    );
  }

  const submit = async () => {
    if (busy) return;
    const gap = missing();
    if (gap) {
      setError(gap.message);
      gap.focus();
      return;
    }
    setBusy(true);
    setError(null);
    otp.checking();
    try {
      const user = await completeAccountSetup({ ticket, code, password });
      otp.ok();
      signIn(user);
      navigate(HOME_FOR_ROLE[user.role], { replace: true });
    } catch (err) {
      const { message, action } = humanizeError(err);
      setError(action ? `${message} ${action}` : message);
      otp.fail();
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    // A double click would send two code emails (audit CL-012).
    if (resending) return;
    setResending(true);
    setError(null);
    try {
      const { resendIn } = await resendSetupCode(ticket);
      setWait(resendIn);
      otp.fresh();
    } catch (err) {
      const { message, action } = humanizeError(err);
      setError(action ? `${message} ${action}` : message);
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout
      title="Set up your account"
      description={`Enter the code we sent to ${email ?? "your email"}, then choose your own password.`}
      documentTitle="Set up your account — HireLens"
    >
      <form noValidate
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div ref={codeRef}>
          <OtpInput
            value={code}
            onChange={(c) => {
              setCode(c);
              otp.clear();
            }}
            // The code is one of several fields here: the 6th digit moves on to the new password.
            onComplete={() => document.getElementById("setup-password")?.focus()}
            disabled={busy}
            status={otp.status}
            message={otp.message}
          />
        </div>
        <div className="flex justify-end text-xs">
          <button
            type="button"
            onClick={() => void resend()}
            disabled={wait > 0 || resending}
            className="font-semibold text-cyan-400 hover:underline disabled:cursor-not-allowed disabled:text-neutral-500 disabled:no-underline"
          >
            {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
          </button>
        </div>

        <label className="flex flex-col gap-1.5 text-left text-xs font-semibold text-neutral-300" htmlFor="setup-password">
          New password
          <span className="relative">
            <Lock className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
            <input
              id="setup-password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-slate-950/40 py-2.5 pl-11 pr-11 text-sm text-neutral-100 outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              aria-label={show ? "Hide password" : "Show password"}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white"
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
        <label className="flex flex-col gap-1.5 text-left text-xs font-semibold text-neutral-300" htmlFor="setup-confirm">
          Confirm password
          <input
            id="setup-confirm"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-slate-950/40 px-4 py-2.5 text-sm text-neutral-100 outline-none focus:border-blue-500"
          />
          {confirm && confirm !== password && <span className="text-[11px] text-rose-400">The passwords don't match.</span>}
        </label>

        {error && (
          <p role="alert" className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-left text-xs text-rose-400">
            ⚠ {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="rounded-xl bg-blue-600 py-3 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? "Saving…" : "Finish setup"}
        </button>
        {import.meta.env.DEV && (
          <p className="text-left text-[11px] text-neutral-500">
            Local development: no email is sent yet — the code is printed in the <strong className="text-neutral-300">server terminal</strong>.
          </p>
        )}
      </form>
    </AuthLayout>
  );
}
