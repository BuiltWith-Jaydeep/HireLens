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
//
// The code alone never finishes a signup: the password chosen at signup is the
// second proof (audit GA-001), so a stranger who signed up with someone's email
// can't use that person's code. Straight after signup (or a login) the password
// is still in this tab's memory and the field stays hidden; from the email link
// or after a reload the field is shown.

import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CheckCircleIcon as CheckCircle2, HourglassIcon as Hourglass, LockIcon as Lock, MailIcon as Mail, XCircleIcon as XCircle } from "../components/ui/icons";
import AuthLayout from "../features/auth/AuthLayout";
import { OtpInput } from "../features/auth/OtpInput";
import { OTP_LENGTH, useOtpFlow } from "../features/auth/otp";
import {
  forgetApproval,
  heldApprovalDecision,
  heldApprovalTicket,
  holdApprovalDecision,
  holdApprovalTicket,
  type ApprovalDecision,
} from "../features/auth/approvalTicket";
import { forgetSignupPassword, heldSignupPassword } from "../features/auth/signupPassword";
import { humanCheckMessage, useTurnstile } from "../features/auth/Turnstile";
import { humanizeError } from "../components/ui/humanizeError";
import { qk } from "../hooks/queryKeys";
import { getRequestStatus, sendVerificationCode, verifyEmail, type VerifyOutcome } from "../lib/api";
import { HOME_FOR_ROLE, useSessionStore } from "../stores/sessionStore";

/** Poll while the tab is visible (owner decision, BUG-007: shorter than the
 *  60 s notification interval since the user is actively watching this screen). */
const STATUS_POLL_MS = 20_000;
/** Give up after this long so an abandoned tab doesn't poll forever. */
const STATUS_POLL_LIMIT_MS = 60 * 60_000;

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
  const [password, setPassword] = useState(() => heldSignupPassword(state.email ?? params.get("email") ?? ""));
  // Hidden only while the password is the one just typed; shown again after any failure.
  const [showPassword, setShowPassword] = useState(password === "");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const codeRef = useRef<HTMLDivElement>(null);
  const otp = useOtpFlow();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // BUG-017: the address "Wrong email?" just moved away from, shown as a hint.
  const [wrongEmailHint, setWrongEmailHint] = useState<string | null>(null);
  const [wait, setWait] = useState(state.resendIn ?? (state.reason === "login" ? 60 : 0));
  const [done, setDone] = useState<Extract<VerifyOutcome, { outcome: "awaiting-approval" }> | null>(() => {
    // BUG-007: a reload lands here with no router state — sessionStorage is
    // what lets the "awaiting approval" screen survive it.
    const held = heldApprovalTicket();
    return held
      ? { outcome: "awaiting-approval", ticket: held.ticket, companyName: held.companyName, reviewer: held.reviewer }
      : null;
  });
  // Captured once, the first time there's something to wait on (a fresh
  // mount after a reload counts this as "now", not as whenever the request
  // first became pending — that's fine, it only bounds an abandoned tab).
  const [startedWaitingAt] = useState(() => Date.now());
  // BUG-007 follow-up: the server's ticket only answers a decided request
  // ONCE (its hash is cleared on that read), so the client keeps its own copy
  // — otherwise a reload during the approved hand-off, or any reload after a
  // rejected result nobody has acted on yet, would lose the decision for
  // good and fall back to a blank "Check your email" screen.
  const [storedDecision] = useState<ApprovalDecision | null>(() => heldApprovalDecision());
  // Asking for a code makes HireLens send an email, so it needs the check too.
  const human = useTurnstile();

  const statusQuery = useQuery({
    queryKey: qk.requestStatus(done?.ticket ?? ""),
    queryFn: () => getRequestStatus(done!.ticket),
    enabled: Boolean(done) && !storedDecision,
    refetchInterval: (query) => {
      if (query.state.data && query.state.data.status !== "pending") return false;
      return Date.now() - startedWaitingAt < STATUS_POLL_LIMIT_MS ? STATUS_POLL_MS : false;
    },
    refetchOnWindowFocus: true,
    refetchOnMount: "always",
  });

  // Derived, not copied into state during render: once the server has
  // decided, the live query result and the stored copy agree, so either one
  // read now is the same answer. `storedDecision` only exists so a reload
  // can see it too — see the effect below, which just persists it.
  const liveData = statusQuery.data;
  const liveDecision = useMemo<ApprovalDecision | null>(
    () => (liveData && liveData.status !== "pending" && done ? { status: liveData.status, companyName: liveData.companyName, email } : null),
    [liveData, done, email]
  );
  const decided = storedDecision ?? liveDecision;
  const decision = decided?.status ?? null;

  // The query result only ever moves forward (pending → decided, never
  // back), so the moment it decides, persist it — a reload a moment later
  // must still find it, even if the browser closes before the next render.
  // (Not driving `decision` from this: `decided` above already reads the
  // live result directly, so the screen updates the instant the query
  // resolves, not one render later once this effect has run.)
  useEffect(() => {
    if (liveDecision) holdApprovalDecision(liveDecision);
  }, [liveDecision]);

  // Approved: show the brief success state, then hand off to login. Only now
  // has the person actually left this screen, so only now is it forgotten.
  useEffect(() => {
    if (decision !== "approved") return;
    const t = window.setTimeout(() => {
      forgetApproval();
      navigate("/login", { state: { email, notice: "You're approved! Log in to continue." } });
    }, 3000);
    return () => window.clearTimeout(t);
  }, [decision, navigate, email]);

  // Rejected: forgotten once they click away from this screen, or if they
  // close/navigate the tab some other way (unmount) — never while it's still
  // the thing on screen, so a reload keeps showing the same outcome.
  useEffect(() => {
    if (decision !== "rejected") return;
    return () => forgetApproval();
  }, [decision]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  const verify = async (value = code) => {
    if (busy) return;
    // Rules 7.1 / 15: the button stays clickable; say what is missing and go there.
    if (value.length !== OTP_LENGTH) {
      setNotice(null);
      setError(`Enter the ${OTP_LENGTH}-digit code we emailed you.`);
      codeRef.current?.querySelector("input")?.focus();
      return;
    }
    if (!password) {
      setShowPassword(true);
      setError("Enter the password you chose when you signed up — the code alone isn't enough.");
      return;
    }
    setBusy(true);
    setError(null);
    otp.checking();
    try {
      const result = await verifyEmail(email, value, password);
      otp.ok();
      forgetSignupPassword();
      if (result.outcome === "signed-in") {
        signIn(result.user);
        navigate(state.from ?? HOME_FOR_ROLE[result.user.role], { replace: true });
      } else {
        holdApprovalTicket({ ticket: result.ticket, email, companyName: result.companyName, reviewer: result.reviewer });
        setDone(result);
      }
    } catch (err) {
      const { message, action } = humanizeError(err);
      setError(action ? `${message} ${action}` : message);
      setCode("");
      otp.fail();
      // The answer never says which one was wrong: let them check both.
      setShowPassword(true);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    // A double click would send two code emails (audit CL-012).
    if (sending) return;
    setError(null);
    setNotice(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError("Enter the email address you signed up with.");
      document.getElementById("verify-email")?.focus();
      return;
    }
    if (!human.ready) {
      setError(humanCheckMessage(human.status));
      return;
    }
    setSending(true);
    try {
      const { resendIn } = await sendVerificationCode(email, human.token);
      setWait(resendIn);
      otp.fresh();
      setEmailConfirmed(true);
      setNotice(`If ${email} is waiting for verification, a new code is on its way.`);
    } catch (err) {
      const { message, action } = humanizeError(err);
      setError(action ? `${message} ${action}` : message);
    } finally {
      setSending(false);
      human.reset();
    }
  };

  if (done) {
    // BUG-007: approved/rejected replace the "awaiting" copy once the poll (or
    // a focus refetch, or the on-mount check) catches the decision.
    if (decision === "approved") {
      return (
        <AuthLayout title="You're approved" description="Taking you to log in…" documentTitle="Approved — HireLens">
          <div className="flex flex-col items-center gap-4 text-center">
            <CheckCircle2 className="h-10 w-10 text-emerald-400" />
            <p className="text-sm leading-relaxed text-neutral-300">
              <strong className="text-white">{decided!.companyName}</strong> was approved. Taking you to log in…
            </p>
          </div>
        </AuthLayout>
      );
    }
    if (decision === "rejected") {
      return (
        <AuthLayout title="Not approved" description="Your request was not approved." documentTitle="Not approved — HireLens">
          <div className="flex flex-col items-center gap-4 text-center">
            <XCircle className="h-10 w-10 text-rose-400" />
            <p className="text-sm leading-relaxed text-neutral-300">
              <strong className="text-white">{decided!.companyName}</strong>'s request was not approved. You can sign up
              again with corrected details, or contact support if you think this is a mistake.
            </p>
            <Link
              to="/signup"
              onClick={() => forgetApproval()}
              className="mt-2 text-xs font-bold uppercase tracking-widest text-cyan-400 hover:underline"
            >
              Sign up again
            </Link>
          </div>
        </AuthLayout>
      );
    }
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
          <p className="flex items-start gap-1.5 text-xs text-neutral-400">
            <Hourglass className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Unreviewed requests expire after a few days — you can sign up again after that.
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
          <form noValidate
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
              {wrongEmailHint && (
                <span className="text-[11px] font-normal text-neutral-500">
                  Moved away from <span className="text-neutral-400">{wrongEmailHint}</span>. There's no way to edit a signup's
                  email — if that one had a typo, <Link to="/signup" className="text-cyan-400 hover:underline">sign up again</Link>.
                </span>
              )}
            </label>
            <button
              type="submit"
              disabled={sending}
              className="rounded-xl bg-blue-600 py-3 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {sending ? "Sending…" : "Send code"}
            </button>
          </form>
        ) : (
          <>
            <div ref={codeRef}>
              <OtpInput
                value={code}
                onChange={(c) => {
                  setCode(c);
                  otp.clear();
                }}
                // Auto-submit on the 6th digit when the password is already held; otherwise
                // the cursor moves to the password field, the only thing still missing.
                onComplete={(c) => (password ? void verify(c) : document.getElementById("verify-password")?.focus())}
                disabled={busy}
                status={otp.status}
                message={otp.message}
              />
            </div>
            {showPassword && (
              <label className="flex flex-col gap-1.5 text-left text-xs font-semibold text-neutral-300" htmlFor="verify-password">
                Your password
                <span className="relative">
                  <Lock className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
                  <input
                    id="verify-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void verify();
                    }}
                    placeholder="The password you chose at signup"
                    className="w-full rounded-xl border border-white/10 bg-slate-950/40 py-2.5 pl-11 pr-4 text-sm text-neutral-100 outline-none focus:border-blue-500"
                  />
                </span>
                <span className="text-[11px] font-normal text-neutral-400">
                  The code proves the inbox; your password proves it's you. If you didn't sign up, ignore the email.
                </span>
              </label>
            )}
            <button
              type="button"
              onClick={() => void verify()}
              disabled={busy}
              className="rounded-xl bg-blue-600 py-3 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? "Checking…" : "Verify email"}
            </button>
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <button
                type="button"
                onClick={() => {
                  // BUG-017: the field starts blank, not re-filled with the
                  // address they're trying to get away from; the old one is
                  // shown as a hint instead so it isn't simply forgotten.
                  setWrongEmailHint(email);
                  setEmail("");
                  setEmailConfirmed(false);
                }}
                className="hover:text-white"
              >
                Wrong email?
              </button>
              <button
                type="button"
                onClick={() => void resend()}
                disabled={wait > 0 || sending}
                className="font-semibold text-cyan-400 hover:underline disabled:cursor-not-allowed disabled:text-neutral-500 disabled:no-underline"
              >
                {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
              </button>
            </div>
          </>
        )}

        {human.widget}

        {notice && !error && (
          <div className="flex flex-col gap-1 text-left">
            <p className="text-xs text-emerald-400">{notice}</p>
            {/* BUG-017: a permanent next step, since the vague wording above
               (deliberate, to avoid confirming an account exists) looks the
               same whether or not anything was actually sent. */}
            <p className="text-[11px] text-neutral-500">
              Didn't get it? Check your spelling and spam folder, or{" "}
              <Link to="/signup" className="text-cyan-400 hover:underline">
                sign up again
              </Link>{" "}
              if the signup email had a typo.
            </p>
          </div>
        )}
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
