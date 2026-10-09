// /verify-email — the 6-digit email code every signup must enter (S1).
//
//   candidate  → signed in straight after the code.
//   company    → the registration goes to a HireLens super-admin.
//   recruiter  → the request goes to the company's admin.
//   login      → an account that still has to prove its email.
//
// The email comes from the page that sent the person here (router state) or
// from ?email= in the link. Codes last a few minutes; "Send a new code" is
// allowed again after the cooldown shown on the button.

import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Hourglass, Mail } from "lucide-react";
import AuthLayout from "../features/auth/AuthLayout";
import { OTP_LENGTH, OtpInput } from "../features/auth/OtpInput";
import { humanCheckMessage, useTurnstile } from "../features/auth/Turnstile";
import { humanizeError } from "../components/ui/humanizeError";
import { sendVerificationCode, verifyEmail, type VerifyOutcome } from "../lib/api";
import { HOME_FOR_ROLE, useSessionStore } from "../stores/sessionStore";

interface VerifyState {
  email?: string;
  reason?: "signup-candidate" | "signup-company" | "signup-recruiter" | "login";
  resendIn?: number;
  from?: string;
}

export default function VerifyEmailPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const state = (location.state ?? {}) as VerifyState;
  const signIn = useSessionStore((s) => s.signIn);

  const [email, setEmail] = useState(state.email ?? params.get("email") ?? "");
  const [emailConfirmed, setEmailConfirmed] = useState(Boolean(state.email ?? params.get("email")));
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [wait, setWait] = useState(state.resendIn ?? (state.reason === "login" ? 60 : 0));
  const [done, setDone] = useState<Extract<VerifyOutcome, { outcome: "awaiting-approval" }> | null>(null);
  // Asking for a code makes HireLens send an email, so it needs the check too.
  const human = useTurnstile();

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  const verify = async (value = code) => {
    if (value.length !== OTP_LENGTH || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await verifyEmail(email, value);
      if (result.outcome === "signed-in") {
        signIn(result.user);
        navigate(state.from ?? HOME_FOR_ROLE[result.user.role], { replace: true });
      } else {
        setDone(result);
      }
    } catch (err) {
      const { message, action } = humanizeError(err);
      setError(action ? `${message} ${action}` : message);
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setError(null);
    setNotice(null);
    if (!human.ready) {
      setError(humanCheckMessage(human.status));
      return;
    }
    try {
      const { resendIn } = await sendVerificationCode(email, human.token);
      setWait(resendIn);
      setEmailConfirmed(true);
      setNotice(`If ${email} is waiting for verification, a new code is on its way.`);
    } catch (err) {
      const { message, action } = humanizeError(err);
      setError(action ? `${message} ${action}` : message);
    } finally {
      human.reset();
    }
  };

  if (done) {
    return (
      <AuthLayout
        title="Email verified"
        description={done.reviewer === "hirelens" ? "Your company is in the review queue." : "Your request is with your company's admin."}
        documentTitle="Email verified — HireLens"
      >
        <div className="flex flex-col items-center gap-4 text-center">
          <CheckCircle2 className="h-10 w-10 text-emerald-400" />
          <p className="text-sm leading-relaxed text-neutral-300">
            {done.reviewer === "hirelens" ? (
              <>
                A HireLens admin will review <strong className="text-white">{done.companyName}</strong>. You'll get an email
                with the decision, and then you can log in as the company's admin.
              </>
            ) : (
              <>
                <strong className="text-white">{done.companyName}</strong>'s admin will review your request
                {done.companyPending ? " as soon as HireLens has approved the company" : ""}. You'll get an email as soon as
                they decide — then log in with the email and password you chose.
              </>
            )}
          </p>
          <p className="flex items-center gap-1.5 text-xs text-neutral-400">
            <Hourglass className="h-3.5 w-3.5" /> Unreviewed requests expire after a few days — you can sign up again after that.
          </p>
          <Link to="/" className="mt-2 text-xs font-bold uppercase tracking-widest text-cyan-400 hover:underline">
            Back to home
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Check your email"
      description={
        emailConfirmed
          ? `Enter the 6-digit code we sent to ${email}.`
          : "Enter the email you signed up with and we'll send you a code."
      }
      documentTitle="Verify your email — HireLens"
    >
      <div className="flex flex-col gap-5">
        {!emailConfirmed ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void resend();
            }}
          >
            <label className="flex flex-col gap-1.5 text-left text-xs font-semibold text-neutral-300" htmlFor="verify-email">
              Email address
              <span className="relative">
                <Mail className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
                <input
                  id="verify-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-slate-950/40 py-2.5 pl-11 pr-4 text-sm text-neutral-100 outline-none focus:border-blue-500"
                />
              </span>
            </label>
            <button
              type="submit"
              disabled={!/^\S+@\S+\.\S+$/.test(email)}
              className="rounded-xl bg-blue-600 py-3 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Send code
            </button>
          </form>
        ) : (
          <>
            <OtpInput value={code} onChange={setCode} onComplete={(c) => void verify(c)} disabled={busy} />
            <button
              type="button"
              onClick={() => void verify()}
              disabled={code.length !== OTP_LENGTH || busy}
              className="rounded-xl bg-blue-600 py-3 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? "Checking…" : "Verify email"}
            </button>
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <button type="button" onClick={() => setEmailConfirmed(false)} className="hover:text-white">
                Wrong email?
              </button>
              <button
                type="button"
                onClick={() => void resend()}
                disabled={wait > 0}
                className="font-semibold text-cyan-400 hover:underline disabled:cursor-not-allowed disabled:text-neutral-500 disabled:no-underline"
              >
                {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
              </button>
            </div>
          </>
        )}

        {human.widget}

        {notice && !error && <p className="text-left text-xs text-emerald-400">{notice}</p>}
        {error && (
          <p role="alert" className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-left text-xs text-rose-400">
            ⚠ {error}
          </p>
        )}
        <p className="text-center text-xs text-neutral-400">
          <Link to="/login" className="font-semibold text-blue-400 hover:underline">
            Back to log in
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
