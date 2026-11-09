// /setup-account — an invited recruiter's first login. Their company admin
// created the account with a temporary password; the login form checked it
// and sent a code. Here they prove the email and choose their own password,
// and the account becomes active.

import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRightIcon, CheckIcon, EyeIcon as Eye, EyeOffIcon as EyeOff, KeyIcon, LockIcon as Lock } from "../components/ui/icons";
import AuthLayout from "../features/auth/AuthLayout";
import { OtpInput } from "../features/auth/OtpInput";
import { OTP_LENGTH, useOtpFlow } from "../features/auth/otp";
import { NightNote } from "../components/night/NightNote";
import { DAWN_LABEL, playDawn } from "../components/night/dawn";
import { prefersReducedMotion } from "../lib/motion";
import { ApiError, completeAccountSetup, passwordProblem, resendSetupCode } from "../lib/api";
import { HOME_FOR_ROLE, useSessionStore } from "../stores/sessionStore";

const RULES = [
  { label: "8+ characters", test: (v: string) => v.length >= 8 },
  { label: "A number", test: (v: string) => /[0-9]/.test(v) },
  { label: "A symbol", test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

interface Answer {
  kind?: "bad" | "warn";
  title: string;
  text?: string;
  retry?: boolean;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** The server's answer as a titled note (what happened, why, what next). */
function answerFor(err: unknown): Answer {
  if (!(err instanceof ApiError)) {
    return { title: "We can't reach HireLens", text: "Check your internet connection, then try again. Nothing was saved.", retry: true };
  }
  if (err.status === 429) return { title: "Too many tries from this network", text: "Wait a few minutes, then try again." };
  if (/setup/i.test(err.message) && /expired|no longer/i.test(err.message)) {
    return {
      kind: "warn",
      title: "This setup has expired",
      text: "Setup stays open for 30 minutes after you log in. Log in again with your temporary password and we'll email a new code.",
    };
  }
  return { title: err.message, text: err.action };
}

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
  const [error, setError] = useState<Answer | null>(null);
  const [sent, setSent] = useState(false);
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
      <AuthLayout
        title="Set up your account"
        description="Start from the login page."
        documentTitle="Set up your account — HireLens"
        halo={
          <span className="hl-halo" aria-hidden>
            <KeyIcon size={24} />
          </span>
        }
      >
        <div className="hl-stack">
          <p className="hl-lede" style={{ maxWidth: "none", textAlign: "center" }}>
            Log in with the temporary password your company's admin gave you — we'll send a code to your email and bring you back here.
          </p>
          <Link to="/login" className="hl-btn hl-btn--primary hl-btn--block">
            <span>Go to log in</span>
            <ArrowRightIcon size={20} aria-hidden />
          </Link>
        </div>
      </AuthLayout>
    );
  }

  const submit = async () => {
    if (busy) return;
    const gap = missing();
    if (gap) {
      setError({ title: gap.message });
      gap.focus();
      return;
    }
    setBusy(true);
    setError(null);
    setSent(false);
    otp.checking();
    try {
      const user = await completeAccountSetup({ ticket, code, password });
      otp.ok();
      await playDawn({ from: document.querySelector<HTMLElement>(".hl-card"), label: DAWN_LABEL.recruiter, reduce: prefersReducedMotion() });
      signIn(user);
      navigate(HOME_FOR_ROLE[user.role], { replace: true });
      return;
    } catch (err) {
      setError(answerFor(err));
      otp.fail();
    }
    setBusy(false);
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
      setSent(true);
    } catch (err) {
      setError(answerFor(err));
    } finally {
      setResending(false);
    }
  };

  const mismatch = confirm !== "" && confirm !== password;
  const match = confirm !== "" && confirm === password;

  return (
    <AuthLayout
      title="Set up your account"
      description={
        <>
          Your admin created an account for <strong>{email ?? "you"}</strong>. Enter the code we emailed and choose your own password.
        </>
      }
      documentTitle="Set up your account — HireLens"
      role="recruiter"
      topAside={
        <Link to="/login" className="hl-link">
          Back to log in
        </Link>
      }
      footer="Temporary password not working? Your company's admin can reset it."
      halo={
        <span className="hl-halo" aria-hidden>
          <KeyIcon size={24} />
        </span>
      }
    >
      <form
        noValidate
        className="hl-stack"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="hl-field" ref={codeRef}>
          <div className="hl-field-top">
            <span className="hl-label" id="code-label">
              6-digit code
            </span>
            <button type="button" onClick={() => void resend()} disabled={wait > 0 || resending} className="hl-link">
              {wait > 0 ? `Send a new code in ${mmss(wait)}` : "Send a new code"}
            </button>
          </div>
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

        {sent && !error ? (
          <NightNote
            kind="ok"
            title={
              <>
                New code on its way to <strong>{email ?? "your email"}</strong>
              </>
            }
            role="status"
          >
            It can take a minute — check spam or promotions too. Your earlier code no longer works.
          </NightNote>
        ) : null}

        <div className="hl-field">
          <label className="hl-label" htmlFor="setup-password">
            New password
          </label>
          <div className="hl-control">
            <Lock className="hl-ico" size={20} aria-hidden />
            <input
              id="setup-password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="hl-input hl-input--end"
            />
            <button
              type="button"
              className="hl-end-btn"
              onClick={() => setShow((v) => !v)}
              aria-label={show ? "Hide password" : "Show password"}
              title={show ? "Hide password" : "Show password"}
            >
              {show ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
            </button>
          </div>
          <ul className="hl-checks" aria-label="Password rules">
            {rules.map((r) => (
              <li key={r.label} className={r.ok ? "is-met" : undefined}>
                <i aria-hidden>{r.ok ? <CheckIcon size={16} /> : null}</i>
                <span>{r.label}</span>
              </li>
            ))}
          </ul>
          <p className="hl-hint">It can't be your temporary password.</p>
        </div>

        <div className={`hl-field${mismatch ? " is-invalid" : ""}`}>
          <label className="hl-label" htmlFor="setup-confirm">
            Confirm password
          </label>
          <div className="hl-control">
            <Lock className="hl-ico" size={20} aria-hidden />
            <input
              id="setup-confirm"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Type it again"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="hl-input"
            />
          </div>
          {mismatch ? <p className="hl-msg">The passwords don't match.</p> : null}
          {match ? (
            <p className="hl-ok-line" role="status">
              <CheckIcon size={16} aria-hidden />
              <span>Passwords match</span>
            </p>
          ) : null}
        </div>

        {error ? (
          <NightNote
            kind={error.kind ?? "bad"}
            title={error.title}
            role="alert"
            actions={
              error.retry ? (
                <button type="button" className="hl-link" onClick={() => void submit()}>
                  Try again
                </button>
              ) : error.kind === "warn" ? (
                <Link to="/login" className="hl-link">
                  Go to log in
                </Link>
              ) : undefined
            }
          >
            {error.text}
          </NightNote>
        ) : null}

        <button
          type="submit"
          aria-disabled={busy || undefined}
          className={`hl-btn hl-btn--primary hl-btn--block${busy ? " is-loading" : ""}`}
        >
          {busy ? <span className="hl-spinner" aria-hidden /> : null}
          <span>{busy ? "Saving…" : "Save and continue"}</span>
          {busy ? null : <ArrowRightIcon size={20} aria-hidden />}
        </button>
        {import.meta.env.DEV && (
          <p className="hl-hint">
            Local development: no email is sent yet — the code is printed in the <strong>server terminal</strong>.
          </p>
        )}
      </form>
    </AuthLayout>
  );
}
