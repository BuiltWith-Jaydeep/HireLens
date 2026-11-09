// /forgot-password — reset a forgotten password with an email code (phases.md B17).
//
//   1. the email  → the server emails a 6-digit code to an account that can
//                   log in. It answers the same for every address, so this
//                   page never learns (or shows) whether an account exists.
//                   "I already have a code" skips the sending.
//   2. the code + a new password → every session ends; the person logs in
//                   with the new password.
//
// Both steps are behind the "not a robot" check every time: step 1 makes
// HireLens email an address nobody has proved, step 2 is where a code is guessed.

import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRightIcon,
  CheckIcon,
  EyeIcon as Eye,
  EyeOffIcon as EyeOff,
  KeyIcon,
  LockIcon as Lock,
  MailIcon as Mail,
  SendIcon,
} from "../components/ui/icons";
import AuthLayout from "../features/auth/AuthLayout";
import { OtpInput } from "../features/auth/OtpInput";
import { OTP_LENGTH, useOtpFlow } from "../features/auth/otp";
import { humanCheckMessage, useTurnstile } from "../features/auth/Turnstile";
import { NightNote } from "../components/night/NightNote";
import { ApiError, passwordProblem, requestPasswordReset, resetPassword } from "../lib/api";

const RULES = [
  { label: "8+ characters", test: (v: string) => v.length >= 8 },
  { label: "A number", test: (v: string) => /[0-9]/.test(v) },
  { label: "A symbol", test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

interface Answer {
  kind?: "bad" | "info";
  title: string;
  text?: string;
  retry?: boolean;
}

/** An answer as a titled note: what happened, why, what next. */
function answerFor(err: unknown): Answer {
  if (!(err instanceof ApiError)) {
    return { title: "We can't reach HireLens", text: "Check your internet connection, then try again. Nothing was changed.", retry: true };
  }
  if (err.status === 429) return { title: "Too many tries from this network", text: "Wait a few minutes, then try again." };
  return { title: err.message, text: err.action };
}

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const human = useTurnstile();
  const [step, setStep] = useState<"email" | "code">("email");
  // "I already have a code": step 2 without sending (its words differ).
  const [haveCode, setHaveCode] = useState(false);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const otp = useOtpFlow();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Answer | null>(null);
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
      setError({ title: "Enter the email address of your account." });
      setStep("email");
      emailRef.current?.focus();
      return;
    }
    if (!human.ready) {
      setError({ kind: "info", title: "One moment — the robot check", text: humanCheckMessage(human.status) });
      return;
    }
    setBusy(true);
    try {
      const { resendIn } = await requestPasswordReset(address, human.token);
      setWait(resendIn);
      setCode("");
      setHaveCode(false);
      setStep("code");
    } catch (err) {
      setError(answerFor(err));
    } finally {
      // A token works once: the next send needs a new one.
      human.reset();
      setBusy(false);
    }
  };

  /** "I already have a code": needs only an address that looks right. */
  const skipSending = () => {
    setError(null);
    if (!EMAIL.test(address)) {
      setError({ title: "Enter the email address of your account." });
      emailRef.current?.focus();
      return;
    }
    setHaveCode(true);
    setStep("code");
  };

  const save = async () => {
    if (busy) return;
    setError(null);
    // The button stays clickable: say what is missing and go there (rules.md 7.1).
    if (code.length !== OTP_LENGTH) {
      setError({ title: "Enter the 6-digit code from the email." });
      return;
    }
    const problem = passwordProblem(password);
    if (problem) {
      setError({ title: `That password is too weak. ${problem}` });
      passwordRef.current?.focus();
      return;
    }
    if (password !== confirm) {
      setError({ title: "The two passwords don't match." });
      confirmRef.current?.focus();
      return;
    }
    if (!human.ready) {
      setError({ kind: "info", title: "One moment — the robot check", text: humanCheckMessage(human.status) });
      return;
    }
    setBusy(true);
    try {
      otp.checking();
      await resetPassword({ email: address, code, password, turnstileToken: human.token });
      otp.ok();
      navigate("/login", {
        replace: true,
        state: {
          email: address,
          noticeKind: "ok",
          noticeTitle: "Password changed",
          notice: "Log in with your new password. You've been signed out on every device.",
        },
      });
    } catch (err) {
      setError(answerFor(err));
      otp.fail();
      setBusy(false);
      // A token works once: the next try needs a new one.
      human.reset();
    }
  };

  const onEmail = step === "email";
  const mismatch = confirm !== "" && confirm !== password;
  const match = confirm !== "" && confirm === password;

  // One form for both steps: the "not a robot" box keeps its place in the page,
  // so the widget Cloudflare drew into it survives the change of step.
  return (
    <AuthLayout
      title={onEmail ? "Reset your password" : "Choose a new password"}
      description={
        onEmail ? (
          "Enter your account's email address and we'll send you a 6-digit code."
        ) : haveCode ? (
          <>
            Enter the latest code we emailed to <strong>{address}</strong>, then choose a new password.
          </>
        ) : (
          `If ${address} has a HireLens account, a 6-digit code is on its way. Enter it and choose a new password.`
        )
      }
      brandText="HIRE LENS"
      documentTitle="Reset your password — HireLens"
      topAside={
        <Link to="/login" className="hl-link">
          Back to log in
        </Link>
      }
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
          void (onEmail ? send() : save());
        }}
      >
        <div key="top" className="hl-stack">
          {onEmail ? (
            <div className="hl-field">
              <label className="hl-label" htmlFor="forgot-email">
                Email address
              </label>
              <div className="hl-control">
                <Mail className="hl-ico" size={20} aria-hidden />
                <input
                  id="forgot-email"
                  ref={emailRef}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoFocus
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="hl-input"
                />
              </div>
            </div>
          ) : (
            <>
              <div className="hl-field">
                <span className="hl-label" id="code-label">
                  6-digit code
                </span>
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
              </div>
              <div className="hl-row-links">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setHaveCode(false);
                    setStep("email");
                  }}
                  className="hl-link hl-link--quiet"
                >
                  Use a different email
                </button>
                <button type="button" onClick={() => void send()} disabled={wait > 0 || busy} className="hl-link">
                  {wait > 0 ? `Send a new code in ${mmss(wait)}` : "Send a new code"}
                </button>
              </div>
            </>
          )}
        </div>

        <div key="human">{human.widget}</div>

        <div key="bottom" className="hl-stack">
          {!onEmail && (
            <>
              <div className="hl-field">
                <label className="hl-label" htmlFor="reset-password">
                  New password
                </label>
                <div className="hl-control">
                  <Lock className="hl-ico" size={20} aria-hidden />
                  <input
                    id="reset-password"
                    ref={passwordRef}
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
              </div>
              <div className={`hl-field${mismatch ? " is-invalid" : ""}`}>
                <label className="hl-label" htmlFor="reset-confirm">
                  Confirm password
                </label>
                <div className="hl-control">
                  <Lock className="hl-ico" size={20} aria-hidden />
                  <input
                    id="reset-confirm"
                    ref={confirmRef}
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
            </>
          )}

          {error ? (
            <NightNote
              kind={error.kind ?? "bad"}
              title={error.title}
              role="alert"
              actions={
                error.retry ? (
                  <button type="button" className="hl-link" onClick={() => void (onEmail ? send() : save())}>
                    Try again
                  </button>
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
            <span>{onEmail ? (busy ? "Sending…" : "Send code") : busy ? "Saving…" : "Change password"}</span>
            {busy ? null : onEmail ? <SendIcon size={20} aria-hidden /> : <ArrowRightIcon size={20} aria-hidden />}
          </button>

          {onEmail ? (
            <p className="hl-hint-line">
              <button type="button" className="hl-link" onClick={skipSending}>
                I already have a code
              </button>
            </p>
          ) : (
            <p className="hl-hint">
              No email after a few minutes? Check the spam folder and the address above. An account that is waiting for approval, disabled,
              or not set up yet can't be reset here.
              {import.meta.env.DEV && (
                <>
                  {" "}
                  Local development with <strong>EMAIL_MODE=log</strong>: the code is printed in the server terminal.
                </>
              )}
            </p>
          )}
        </div>
      </form>
    </AuthLayout>
  );
}
