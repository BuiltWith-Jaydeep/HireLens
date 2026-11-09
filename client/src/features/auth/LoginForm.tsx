import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { z } from "zod";
import AuthLayout from "./AuthLayout";
import {
  ArrowRightIcon,
  CheckIcon,
  EyeIcon as Eye,
  EyeOffIcon as EyeOff,
  MailIcon as Mail,
  LockIcon as Lock,
} from "../../components/ui/icons";
import { HOME_FOR_ROLE, useSessionStore } from "../../stores/sessionStore";
import { ApiError, signInWithPassword } from "../../lib/api";
import type { User as UserType } from "@shared/types";
import { LensGate } from "./LensGate";
import { humanCheckMessage, useTurnstile } from "./Turnstile";
import { holdSignupPassword } from "./signupPassword";
import { NightNote } from "../../components/night/NightNote";
import { DAWN_LABEL, playDawn } from "../../components/night/dawn";
import { prefersReducedMotion } from "../../lib/motion";
import { FORM_MODE, reportInvalid, useFieldFixed } from "../../lib/formUx";
import { FormUx } from "../../components/ui/FormUx";
import { loginNote, type LoginNote } from "./loginNotes";

// Only what the form itself can know: whether a password is right, long
// enough or expired is the server's answer.
const loginSchema = z.object({
  email: z
    .string()
    .min(1, "Enter the email you signed up with.")
    .email("This doesn't look like an email address. Check for a missing @ or domain."),
  password: z.string().min(1, "Enter your password."),
  remember: z.boolean().optional(),
});

type LoginFormValues = z.infer<typeof loginSchema>;

/** Where the dawn lands says which words it shows. */
const dawnLabel = (role: UserType["role"]) =>
  role === "recruiter"
    ? DAWN_LABEL.recruiter
    : role === "admin"
      ? DAWN_LABEL.admin
      : role === "superadmin"
        ? DAWN_LABEL.superadmin
        : DAWN_LABEL.candidate;

export default function LoginForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [note, setNote] = useState<LoginNote | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [slow, setSlow] = useState("");
  // After three wrong tries the server asks for the "not a robot" check
  // (phases.md B18). Until then nothing of Cloudflare's is loaded or shown.
  const [needsHuman, setNeedsHuman] = useState(false);
  const human = useTurnstile({ enabled: needsHuman });
  const slowTimers = useRef<number[]>([]);
  const passwordBox = useRef<HTMLDivElement>(null);

  const navigate = useNavigate();
  const location = useLocation();
  const signIn = useSessionStore((s) => s.signIn);

  const fromPath = (location.state as { from?: string } | undefined)?.from;
  // Set when a session was ended for the user (e.g. the account no longer
  // exists after a reload, or it was disabled).
  const notice = (location.state as { notice?: string } | undefined)?.notice;
  // A page that sends people here with good news (password changed, approved) names it.
  const noticeTone = (location.state as { noticeTitle?: string; noticeKind?: "ok" | "info" } | undefined) ?? {};
  // BUG-007: approval redirects here with the email already known.
  const prefillEmail = (location.state as { email?: string } | undefined)?.email ?? "";

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    ...FORM_MODE,
    defaultValues: { email: prefillEmail, password: "", remember: false },
  });

  const rememberValue = watch("remember");
  const emailFixed = useFieldFixed("email");

  useEffect(() => () => slowTimers.current.forEach((t) => window.clearTimeout(t)), []);

  function clearSlow() {
    slowTimers.current.forEach((t) => window.clearTimeout(t));
    slowTimers.current = [];
    setSlow("");
  }

  /** Light opens from the card, then the dashboard: the one place a login ends. */
  async function arrive(user: UserType, label: string, to?: string) {
    await playDawn({ from: document.querySelector<HTMLElement>(".hl-card"), label, reduce: prefersReducedMotion() });
    signIn(user);
    navigate(to ?? HOME_FOR_ROLE[user.role], { replace: true });
  }

  function handleSuccessfulLogin(user: UserType) {
    // If the user was trying to access a specific route for their role, redirect there!
    if (fromPath) {
      const matchesRole =
        (user.role === "candidate" && fromPath.startsWith("/app")) ||
        (user.role === "recruiter" && fromPath.startsWith("/recruiter")) ||
        (user.role === "admin" && fromPath.startsWith("/admin")) ||
        fromPath.startsWith("/jobs");
      if (matchesRole) return arrive(user, dawnLabel(user.role), fromPath);
    }
    return arrive(user, dawnLabel(user.role));
  }

  async function onSubmit(values: LoginFormValues) {
    setNote(null);
    if (needsHuman && !human.ready) {
      setNote({ kind: "info", title: "Confirm you're human to continue", text: humanCheckMessage(human.status) });
      return;
    }
    setIsSubmitting(true);
    slowTimers.current.push(window.setTimeout(() => setSlow("Still working on it…"), 5000));
    slowTimers.current.push(window.setTimeout(() => setSlow("This is taking longer than usual. Hang on a moment."), 8000));
    try {
      // The server checks the password first, then the account's state
      // (UML 3.2.2), and sets the session cookie.
      const user = await signInWithPassword(values.email, values.password, {
        remember: values.remember === true,
        turnstileToken: human.token,
      });
      clearSlow();
      // The button stays "Logging in…" through the dawn.
      await handleSuccessfulLogin(user);
      return;
    } catch (err) {
      clearSlow();
      // A token works once: the next try needs a new one.
      human.reset();
      // From the third wrong try on, the next one must come with the check.
      if (err instanceof ApiError && err.code === "human-check") setNeedsHuman(true);
      // Some refusals are a next step, not an error: prove the email, or
      // finish an invited account's setup.
      if (err instanceof ApiError && err.code === "verify-email" && err.data?.email) {
        // The password was right (the server only says this after it matched).
        holdSignupPassword(err.data.email, values.password);
        navigate("/verify-email", { state: { email: err.data.email, reason: "login", from: fromPath } });
        return;
      }
      if (err instanceof ApiError && err.code === "setup-account" && err.data?.ticket) {
        navigate("/setup-account", { state: { email: err.data.email, ticket: err.data.ticket } });
        return;
      }
      setNote(loginNote(err));
      // A wrong password: the field shakes and its text is selected, ready to retype.
      if (err instanceof ApiError && err.status === 401) {
        const box = passwordBox.current;
        if (box) {
          box.classList.remove("is-shake");
          void box.offsetWidth;
          box.classList.add("is-shake");
        }
        const input = document.getElementById("password") as HTMLInputElement | null;
        input?.focus();
        input?.select();
      }
    }
    setIsSubmitting(false);
  }

  return (
    <AuthLayout
      title="Welcome back"
      description="Log in to pick up where you left off."
      brandText="HIRE LENS"
      documentTitle="Log in — HireLens"
      topAside={
        <>
          <span className="hl-long">New to HireLens?</span>{" "}
          <Link to="/signup" className="hl-link">
            Create an account
          </Link>
        </>
      }
      footer={
        <>
          New to HireLens?{" "}
          <Link to="/signup" className="hl-link">
            Create an account
          </Link>
        </>
      }
      logoGate={(logo) => (
        <LensGate
          onUnlock={(user) => {
            void arrive(user, DAWN_LABEL.superadmin, HOME_FOR_ROLE.superadmin);
          }}
        >
          {logo}
        </LensGate>
      )}
    >
      {notice && !note ? (
        <div className="hl-stack" style={{ marginBottom: "var(--space-4)" }}>
          <NightNote kind={noticeTone.noticeKind ?? "info"} title={noticeTone.noticeTitle ?? "You've been signed out"} role="status">
            {notice}
          </NightNote>
        </div>
      ) : null}

      <FormUx errors={errors}>
        <form noValidate onSubmit={handleSubmit(onSubmit, reportInvalid)} className="hl-stack">
          {/* Email */}
          <div className={`hl-field${errors.email ? " is-invalid" : ""}${emailFixed ? " is-valid" : ""}`} data-tick>
            <label className="hl-label" htmlFor="email">
              Email address
            </label>
            <div className="hl-control">
              <Mail className="hl-ico" size={20} aria-hidden />
              <input
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="you@example.com"
                className="hl-input"
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={errors.email ? "email-error" : undefined}
                {...register("email")}
              />
              <CheckIcon className="hl-valid-tick" size={20} aria-hidden />
            </div>
            {errors.email ? (
              <p className="hl-msg" id="email-error">
                {errors.email.message}
              </p>
            ) : null}
          </div>

          {/* Password */}
          <div ref={passwordBox} className={`hl-field${errors.password ? " is-invalid" : ""}`}>
            <div className="hl-field-top">
              <label className="hl-label" htmlFor="password">
                Password
              </label>
              <Link to="/forgot-password" className="hl-link">
                Forgot password?
              </Link>
            </div>
            <div className="hl-control">
              <Lock className="hl-ico" size={20} aria-hidden />
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Your password"
                className="hl-input hl-input--end"
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={errors.password ? "password-error" : undefined}
                {...register("password")}
              />
              <button
                type="button"
                onClick={() => setShowPassword((val) => !val)}
                className="hl-end-btn"
                aria-label={showPassword ? "Hide password" : "Show password"}
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
              </button>
            </div>
            {errors.password ? (
              <p className="hl-msg" id="password-error">
                {errors.password.message}
              </p>
            ) : null}
          </div>

          {/* Keep me signed in: unticked, the session ends when the browser closes;
              ticked, it lasts the day (phases.md B18). */}
          <div>
            <label className="hl-tick" htmlFor="remember">
              <input id="remember" type="checkbox" {...register("remember")} />
              <span className="hl-box">
                <CheckIcon size={16} aria-hidden />
              </span>
              <span>Keep me signed in</span>
            </label>
            <p className="hl-remember-hint">
              {rememberValue ? "You'll stay signed in on this device for a day." : "You'll be signed out when you close the browser."}
            </p>
          </div>

          {/* "Not a robot" — only after three wrong tries. */}
          {human.widget}

          {note ? (
            <NightNote
              kind={note.kind}
              title={note.title}
              role="alert"
              actions={
                note.resetLink || note.retry ? (
                  <>
                    {note.resetLink ? (
                      <Link to="/forgot-password" className="hl-link">
                        Reset password
                      </Link>
                    ) : null}
                    {note.retry ? (
                      <button type="button" className="hl-link" onClick={() => void handleSubmit(onSubmit, reportInvalid)()}>
                        Try again
                      </button>
                    ) : null}
                  </>
                ) : undefined
              }
            >
              {note.text}
            </NightNote>
          ) : null}

          {/* Stays clickable: a click with something missing says what, and
              takes the person to it (rules.md 7.1). While working it only
              ignores a second click. */}
          <button
            type="submit"
            aria-disabled={isSubmitting || undefined}
            onClick={(e) => isSubmitting && e.preventDefault()}
            className={`hl-btn hl-btn--primary hl-btn--block${isSubmitting ? " is-loading" : ""}`}
          >
            {isSubmitting ? <span className="hl-spinner" aria-hidden /> : null}
            <span>{isSubmitting ? "Logging in…" : "Log in"}</span>
            {isSubmitting ? null : <ArrowRightIcon size={20} aria-hidden />}
          </button>
          <p className="hl-hint-line" aria-live="polite">
            {slow}
          </p>
          {needsHuman && human.note}
        </form>
      </FormUx>
    </AuthLayout>
  );
}
