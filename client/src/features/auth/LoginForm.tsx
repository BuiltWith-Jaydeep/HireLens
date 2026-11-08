import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { z } from "zod";
import AuthLayout from "./AuthLayout";
import { EyeIcon as Eye, EyeOffIcon as EyeOff, MailIcon as Mail, LockIcon as Lock } from "../../components/ui/icons";
import { HOME_FOR_ROLE, useSessionStore } from "../../stores/sessionStore";
import { ApiError, signInWithPassword } from "../../lib/api";
import { humanizeError } from "../../components/ui/humanizeError";
import type { User as UserType } from "@shared/types";
import { LensGate } from "./LensGate";
import { humanCheckMessage, useTurnstile } from "./Turnstile";
import { holdSignupPassword } from "./signupPassword";

// Only what the form itself can know: whether a password is right, long
// enough or expired is the server's answer.
const loginSchema = z.object({
  email: z.string().min(1, "Email address is required.").email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
  remember: z.boolean().optional(),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export default function LoginForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // After three wrong tries the server asks for the "not a robot" check
  // (phases.md B18). Until then nothing of Cloudflare's is loaded or shown.
  const [needsHuman, setNeedsHuman] = useState(false);
  const human = useTurnstile({ enabled: needsHuman });

  const navigate = useNavigate();
  const location = useLocation();
  const signIn = useSessionStore((s) => s.signIn);

  const fromPath = (location.state as { from?: string } | undefined)?.from;
  // Set when a session was ended for the user (e.g. the account no longer
  // exists after a reload, or it was disabled).
  const notice = (location.state as { notice?: string } | undefined)?.notice;
  // BUG-007: approval redirects here with the email already known.
  const prefillEmail = (location.state as { email?: string } | undefined)?.email ?? "";

  const {
    register,
    handleSubmit,
    watch,
    // The "✓" lines show while typing, not on blur: a line that appears as the
    // field loses focus moves the Log In button away from under the click.
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: {
      email: prefillEmail,
      password: "",
      remember: false,
    },
  });

  const emailValue = watch("email");
  const passwordValue = watch("password");
  const rememberValue = watch("remember");

  function handleSuccessfulLogin(user: UserType) {
    signIn(user);
    // If the user was trying to access a specific route for their role, redirect there!
    if (fromPath) {
      const matchesRole =
        (user.role === "candidate" && fromPath.startsWith("/app")) ||
        (user.role === "recruiter" && fromPath.startsWith("/recruiter")) ||
        (user.role === "admin" && fromPath.startsWith("/admin")) ||
        fromPath.startsWith("/jobs");
      if (matchesRole) {
        navigate(fromPath, { replace: true });
        return;
      }
    }
    navigate(HOME_FOR_ROLE[user.role], { replace: true });
  }

  async function onSubmit(values: LoginFormValues) {
    setSubmitError(null);
    if (needsHuman && !human.ready) {
      setSubmitError(humanCheckMessage(human.status));
      return;
    }
    setIsSubmitting(true);
    try {
      // The server checks the password first, then the account's state
      // (UML 3.2.2), and sets the session cookie.
      const user = await signInWithPassword(values.email, values.password, {
        remember: values.remember === true,
        turnstileToken: human.token,
      });
      handleSuccessfulLogin(user);
    } catch (err) {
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
      const { message, action } = humanizeError(err);
      setSubmitError(action ? `${message} ${action}` : message);
    } finally {
      setIsSubmitting(false);
    }
  }


  return (
    <AuthLayout
      title="Welcome back!"
      description="Log in to continue to HireLens."
      brandText="HIRE LENS"
      documentTitle="Log In — HireLens"
      logoGate={(logo) => (
        <LensGate
          onUnlock={(user) => {
            signIn(user);
            navigate(HOME_FOR_ROLE.superadmin, { replace: true });
          }}
        >
          {logo}
        </LensGate>
      )}
    >
      <form noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {/* Email Field */}
        <div className="space-y-1.5 text-left">
          <label
            className="text-xs font-semibold tracking-wider text-neutral-300"
            htmlFor="email"
          >
            Email Address
          </label>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-500">
              <Mail className="h-4 w-4" />
            </span>
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              className={`w-full rounded-xl border pl-11 pr-4 py-2.5 text-sm outline-none transition-all duration-300 text-neutral-100 bg-slate-950/40 border-white/10 placeholder-neutral-500 focus:border-blue-500 focus:bg-slate-950/60 focus:ring-4 focus:ring-blue-500/10 ${
                errors.email ? "border-rose-500 focus:border-rose-500 focus:ring-rose-500/10" : ""
              }`}
              {...register("email")}
            />
          </div>
          {errors.email ? (
            <p className="text-xs text-rose-500 font-mono tracking-wide mt-1">⚠ {errors.email.message}</p>
          ) : emailValue ? (
            <p className="text-xs text-emerald-500 font-mono tracking-wide mt-1">✓ Valid email format.</p>
          ) : null}
        </div>

        {/* Password Field */}
        <div className="space-y-1.5 text-left">
          <div className="flex items-center justify-between gap-4">
            <label
              className="text-xs font-semibold tracking-wider text-neutral-300"
              htmlFor="password"
            >
              Password
            </label>
            <Link
              to="/forgot-password"
              className="text-xs font-semibold text-blue-400 hover:text-blue-300 transition-colors"
            >
              Forgot Password?
            </Link>
          </div>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-500">
              <Lock className="h-4 w-4" />
            </span>
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              className={`w-full rounded-xl border pl-11 pr-12 py-2.5 text-sm outline-none transition-all duration-300 text-neutral-100 bg-slate-950/40 border-white/10 placeholder-neutral-500 focus:border-blue-500 focus:bg-slate-950/60 focus:ring-4 focus:ring-blue-500/10 ${
                errors.password ? "border-rose-500 focus:border-rose-500 focus:ring-rose-500/10" : ""
              }`}
              {...register("password")}
            />
            <button
              type="button"
              onClick={() => setShowPassword((val) => !val)}
              className="absolute right-4 top-1/2 -translate-y-1/2 cursor-pointer transition-colors text-neutral-400 hover:text-neutral-200"
              aria-label={showPassword ? "Hide password" : "Show password"}
              title={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
            </button>
          </div>
          {errors.password ? (
            <p className="text-xs text-rose-500 font-mono tracking-wide mt-1">⚠ {errors.password.message}</p>
          ) : passwordValue ? (
            <p className="text-xs text-emerald-500 font-mono tracking-wide mt-1">✓ Password format satisfied.</p>
          ) : null}
        </div>

        {/* Remember me: unticked, the session ends when the browser closes;
            ticked, it lasts the day (phases.md B18). */}
        <div className="pt-1 text-left">
          <label className="inline-flex cursor-pointer select-none items-center gap-2 py-1 text-xs text-neutral-300">
            <input
              type="checkbox"
              className="h-4 w-4 rounded transition-all cursor-pointer accent-blue-600 border border-white/10 bg-slate-950/40 text-blue-600"
              {...register("remember")}
            />
            <span>Remember me</span>
          </label>
          <p className="pl-6 text-[11px] text-neutral-500">
            {rememberValue ? "You stay signed in on this device for a day." : "You'll be signed out when you close the browser."}
          </p>
        </div>

        {/* "Not a robot" — only after three wrong tries. */}
        {human.widget}

        {/* Global form errors */}
        {notice && !submitError ? (
          <div role="status" className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-xs text-amber-400 font-mono tracking-wide leading-relaxed text-left">
            {notice}
          </div>
        ) : null}

        {submitError ? (
          <div role="alert" className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-xs text-rose-500 font-mono tracking-wide leading-relaxed text-left">
            ⚠ {submitError}
          </div>
        ) : null}

        {/* Submit button (Log In) */}
        {/* Stays clickable: a click with something missing says what, and
            takes the person to it (rules.md 7.1). Only "working on it" disables it. */}
        <button
          type="submit"
          disabled={isSubmitting}
          className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-xs font-bold uppercase tracking-widest text-white transition-all duration-300 hover:bg-blue-500 hover:shadow-[0_4px_20px_rgba(37,99,235,0.4)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 active:scale-[0.98] disabled:cursor-wait disabled:opacity-60"
        >
          {isSubmitting && <span aria-hidden className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
          <span>{isSubmitting ? "Logging in…" : "Log In"}</span>
        </button>
        {needsHuman && human.note}

        {/* Signup Redirect */}
        <p className="text-center text-xs pt-3 text-neutral-400">
          Don't have an account?{" "}
          <Link
            to="/signup"
            className="font-semibold text-blue-400 hover:text-blue-300 hover:underline transition-colors"
          >
            Sign Up
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
