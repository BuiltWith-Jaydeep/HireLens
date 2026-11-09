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
import {
  ArrowRightIcon,
  ArrowLeftIcon,
  CheckIcon,
  EyeIcon as Eye,
  EyeOffIcon as EyeOff,
  HourglassIcon as Hourglass,
  InfoIcon,
  LockIcon as Lock,
  MailIcon as Mail,
  SendIcon,
} from "../components/ui/icons";
import { NightNote } from "../components/night/NightNote";
import { ApiError } from "../lib/api";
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
import { qk } from "../hooks/queryKeys";
import { getRequestStatus, sendVerificationCode, verifyEmail, type VerifyOutcome } from "../lib/api";
import { HOME_FOR_ROLE, useSessionStore } from "../stores/sessionStore";

/** Poll while the tab is visible (owner decision, BUG-007: shorter than the
 *  60 s notification interval since the user is actively watching this screen). */
const STATUS_POLL_MS = 20_000;
/** Give up after this long so an abandoned tab doesn't poll forever. */
const STATUS_POLL_LIMIT_MS = 60 * 60_000;

/** What the person sees after a failure: a titled note (what happened, why, what next). */
interface AnswerNote {
  kind?: "bad" | "info";
  title: string;
  text?: string;
  retry?: "verify" | "send";
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** The server gives ONE answer for every wrong code or password (audit GA-018); this words it (design-spec section 7). */
function answerFor(err: unknown, what: "verify" | "send"): AnswerNote {
  if (!(err instanceof ApiError)) {
    return {
      title: "We can't reach HireLens",
      text: `Check your internet connection, then try again. ${what === "verify" ? "Nothing was sent." : "No code was sent."}`,
      retry: what,
    };
  }
  if (err.status === 429) {
    return what === "verify"
      ? { title: "Too many tries from this network", text: "Wait a few minutes, then try again." }
      : { title: "Too many code requests from this network", text: "Wait an hour, then try again. Codes already sent still work until they expire." };
  }
  if (what === "verify" && /code or password/i.test(err.message)) {
    return {
      title: "That code or password isn't right",
      text: "The code may also have expired. Check the latest email and the password you chose at signup, or send a new code.",
    };
  }
  return { title: err.message, text: err.action };
}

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
  const [error, setError] = useState<AnswerNote | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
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
      navigate("/login", { state: { email, noticeTitle: "You're approved", noticeKind: "ok", notice: "Log in to continue." } });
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
      setError({ title: `Enter the ${OTP_LENGTH}-digit code we emailed you.` });
      codeRef.current?.querySelector("input")?.focus();
      return;
    }
    if (!password) {
      setShowPassword(true);
      setError({ title: "Enter the password you chose when you signed up — the code alone isn't enough." });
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
      setError(answerFor(err, "verify"));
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
      setError({ title: "Enter the email address you signed up with." });
      document.getElementById("verify-email")?.focus();
      return;
    }
    if (!human.ready) {
      setError({ kind: "info", title: "One moment — the robot check", text: humanCheckMessage(human.status) });
      return;
    }
    setSending(true);
    try {
      const { resendIn } = await sendVerificationCode(email, human.token);
      setWait(resendIn);
      otp.fresh();
      setEmailConfirmed(true);
      setNotice(email);
    } catch (err) {
      setError(answerFor(err, "send"));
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
        <AuthLayout
          title="You're approved"
          description="Taking you to log in…"
          documentTitle="Approved — HireLens"
          halo={
            <span className="hl-halo hl-halo--ok" aria-hidden>
              <CheckIcon size={24} />
            </span>
          }
        >
          <NightNote kind="ok" title={decided!.companyName} role="status">
            was approved. Taking you to log in…
          </NightNote>
        </AuthLayout>
      );
    }
    if (decision === "rejected") {
      return (
        <AuthLayout title="Not approved" description="Your request was not approved." documentTitle="Not approved — HireLens">
          <div className="hl-stack">
            <NightNote
              kind="bad"
              title={`${decided!.companyName}'s request was not approved`}
              actions={
                <Link to="/signup" onClick={() => forgetApproval()} className="hl-link">
                  Sign up again
                </Link>
              }
            >
              You can sign up again with corrected details, or contact support if you think this is a mistake.
            </NightNote>
          </div>
        </AuthLayout>
      );
    }
    // Email verified, but nobody can log in until the request is approved: a 3-step tracker.
    const company = done.companyName;
    const admin = company + (/s$/.test(company) ? "’ admin" : "’s admin");
    const steps: { state: "done" | "now" | "todo"; title: string; sub: string }[] =
      done.reviewer === "hirelens"
        ? [
            { state: "done", title: "Email verified", sub: email },
            { state: "now", title: `HireLens reviews ${company}`, sub: "We'll email you the decision." },
            { state: "todo", title: "You log in as the company's admin", sub: "With the email and password you chose." },
          ]
        : done.companyPending
          ? [
              { state: "done", title: "Email verified", sub: email },
              { state: "now", title: `HireLens reviews ${company}`, sub: `${company} is new on HireLens, so it's checked first.` },
              { state: "todo", title: `${admin} reviews your request`, sub: "We'll email you as soon as they decide." },
              { state: "todo", title: "You log in as a recruiter", sub: "With the email and password you chose." },
            ]
          : [
              { state: "done", title: "Email verified", sub: email },
              { state: "now", title: `${admin} reviews your request`, sub: "We'll email you as soon as they decide." },
              { state: "todo", title: "You log in as a recruiter", sub: "With the email and password you chose." },
            ];
    return (
      <AuthLayout
        title="Email verified"
        description={
          done.reviewer === "hirelens" ? (
            <>
              <strong>{company}</strong> is in the review queue.
            </>
          ) : done.companyPending ? (
            <>
              Your request goes to <strong>{admin}</strong> as soon as HireLens approves the company.
            </>
          ) : (
            <>
              Your request is with <strong>{admin}</strong>.
            </>
          )
        }
        documentTitle="Email verified — HireLens"
        halo={
          <span className="hl-halo hl-halo--ok" aria-hidden>
            <CheckIcon size={24} />
          </span>
        }
      >
        <div className="hl-wait">
          <div className="hl-panel">
            <ol className="hl-tracker" aria-label="What happens next">
              {steps.map((st) => (
                <li key={st.title} className={`is-${st.state}`}>
                  <span className="hl-dot" aria-hidden>
                    {st.state === "done" ? <CheckIcon size={16} /> : <i />}
                  </span>
                  <div>
                    <b>{st.title}</b>
                    <small>{st.sub}</small>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <p className="hl-fine">
            <Hourglass size={16} aria-hidden />
            <span>Requests nobody reviews expire after 5 days. You can sign up again after that.</span>
          </p>
          <Link to="/" className="hl-btn hl-btn--ghost hl-btn--block">
            <ArrowLeftIcon size={20} aria-hidden />
            <span>Back to home</span>
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Check your inbox"
      eyebrow={
        state.reason === "signup-candidate"
          ? "Candidate signup"
          : state.reason === "signup-recruiter"
            ? "Recruiter signup"
            : state.reason === "signup-company"
              ? "Company signup"
              : state.reason === "login"
                ? "Before you log in"
                : undefined
      }
      description={
        emailConfirmed ? (
          <>
            We sent a 6-digit code to <strong>{email}</strong>. It works for 10 minutes.
          </>
        ) : (
          "Enter the email you signed up with and we'll send you a code."
        )
      }
      documentTitle="Verify your email — HireLens"
      topAside={
        <Link to="/login" className="hl-link">
          Back to log in
        </Link>
      }
      footer="Didn't sign up? Ignore the email — an unfinished signup is deleted after 24 hours."
      halo={
        <span className="hl-halo" aria-hidden>
          <Mail size={24} />
        </span>
      }
    >
      <div className="hl-stack">
        {!emailConfirmed ? (
          <form
            noValidate
            className="hl-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void resend();
            }}
          >
            <div className="hl-field">
              <label className="hl-label" htmlFor="verify-email">
                Email address
              </label>
              <div className="hl-control">
                <Mail className="hl-ico" size={20} aria-hidden />
                <input
                  id="verify-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="hl-input"
                />
              </div>
              {wrongEmailHint && (
                <p className="hl-hint hl-was">
                  <span>
                    Was <b>{wrongEmailHint}</b>
                  </span>
                  <button
                    type="button"
                    className="hl-link"
                    onClick={() => {
                      setEmail(wrongEmailHint);
                      setWrongEmailHint(null);
                    }}
                  >
                    Keep this one
                  </button>
                </p>
              )}
            </div>
            <p className="hl-fine">
              <InfoIcon size={16} aria-hidden />
              <span>
                A code only reaches an address with a signup waiting. Made a typo when you signed up?{" "}
                <Link to="/signup" className="hl-link">
                  Sign up again
                </Link>{" "}
                with the right address.
              </span>
            </p>
            <button
              type="submit"
              aria-disabled={sending || undefined}
              className={`hl-btn hl-btn--primary hl-btn--block${sending ? " is-loading" : ""}`}
            >
              {sending ? <span className="hl-spinner" aria-hidden /> : null}
              <span>{sending ? "Sending…" : "Send code"}</span>
              {sending ? null : <SendIcon size={20} aria-hidden />}
            </button>
          </form>
        ) : (
          <form
            noValidate
            className="hl-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void verify();
            }}
          >
            <div className="hl-field" ref={codeRef}>
              <span className="hl-label" id="code-label">
                6-digit code
              </span>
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
              <div className="hl-field">
                <label className="hl-label" htmlFor="verify-password">
                  Your password
                </label>
                <div className="hl-control">
                  <Lock className="hl-ico" size={20} aria-hidden />
                  <input
                    id="verify-password"
                    type={revealed ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="The password you chose at signup"
                    className="hl-input hl-input--end"
                  />
                  <button
                    type="button"
                    className="hl-end-btn"
                    onClick={() => setRevealed((v) => !v)}
                    aria-label={revealed ? "Hide password" : "Show password"}
                    title={revealed ? "Hide password" : "Show password"}
                  >
                    {revealed ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
                  </button>
                </div>
                <p className="hl-hint">The code proves the inbox; your password proves it's you. If you didn't sign up, ignore the email.</p>
              </div>
            )}

            {human.widget}

            {error ? (
              <NightNote
                kind={error.kind ?? "bad"}
                title={error.title}
                role="alert"
                actions={
                  error.retry ? (
                    <button type="button" className="hl-link" onClick={() => (error.retry === "verify" ? void verify() : void resend())}>
                      Try again
                    </button>
                  ) : undefined
                }
              >
                {error.text}
              </NightNote>
            ) : null}
            {notice && !error ? (
              <NightNote
                kind="ok"
                title={
                  <>
                    New code on its way to <strong>{notice}</strong>
                  </>
                }
                role="status"
                actions={
                  <Link to="/signup" className="hl-link">
                    Sign up again
                  </Link>
                }
              >
                It can take a minute — check spam or promotions too. Your earlier code no longer works. A code only reaches an address with a
                signup waiting, so check the spelling.
              </NightNote>
            ) : null}

            <button
              type="submit"
              aria-disabled={busy || undefined}
              className={`hl-btn hl-btn--primary hl-btn--block${busy ? " is-loading" : ""}`}
            >
              {busy ? <span className="hl-spinner" aria-hidden /> : null}
              <span>{busy ? "Checking…" : "Verify email"}</span>
              {busy ? null : <ArrowRightIcon size={20} aria-hidden />}
            </button>

            <div className="hl-row-links">
              <button
                type="button"
                className="hl-link hl-link--quiet"
                onClick={() => {
                  // BUG-017: the field starts blank, not re-filled with the
                  // address they're trying to get away from; the old one is
                  // shown as a hint instead so it isn't simply forgotten.
                  setWrongEmailHint(email);
                  setEmail("");
                  setEmailConfirmed(false);
                  setNotice(null);
                  setError(null);
                }}
              >
                Use a different email
              </button>
              <button type="button" onClick={() => void resend()} disabled={wait > 0 || sending} className="hl-link">
                {wait > 0 ? `Send a new code in ${mmss(wait)}` : "Send a new code"}
              </button>
            </div>
          </form>
        )}
        {!emailConfirmed && human.widget}
        {!emailConfirmed && error ? (
          <NightNote kind={error.kind ?? "bad"} title={error.title} role="alert">
            {error.text}
          </NightNote>
        ) : null}
      </div>
    </AuthLayout>
  );
}
