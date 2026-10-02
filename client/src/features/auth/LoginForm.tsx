import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { z } from "zod";
import AuthLayout from "./AuthLayout";
import { Eye, EyeOff, Mail, Lock } from "lucide-react";
import { HOME_FOR_ROLE, useSessionStore } from "../../stores/sessionStore";
import { ApiError, signInWithPassword } from "../../lib/api";
import { humanizeError } from "../../components/ui/humanizeError";
import type { User as UserType } from "@shared/types";
import { LensGate } from "./LensGate";

const loginSchema = z.object({
  email: z.string().min(1, "Email address is required.").email("Enter a valid email address."),
  password: z.string().min(1, "Password is required.").min(6, "Password must be at least 6 characters."),
  remember: z.boolean().optional(),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export default function LoginForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const signIn = useSessionStore((s) => s.signIn);

  const fromPath = (location.state as { from?: string } | undefined)?.from;
  // Set when a session was ended for the user (e.g. the account no longer
  // exists after a reload, or it was disabled).
  const notice = (location.state as { notice?: string } | undefined)?.notice;

  const {
    register,
    handleSubmit,
    watch,
    // The "✓" lines show while typing, not on blur: a line that appears as the
    // field loses focus moves the Log In button away from under the click.
    formState: { errors, isValid },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    mode: "onChange",
    defaultValues: {
      email: "",
      password: "",
      remember: false,
    },
  });

  const emailValue = watch("email");
  const passwordValue = watch("password");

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
    setIsSubmitting(true);
    try {
      // The server checks the password first, then the account's state
      // (UML 3.2.2), and sets the session cookie.
      const user = await signInWithPassword(values.email, values.password);
      handleSuccessfulLogin(user);
    } catch (err) {
      // Some refusals are a next step, not an error: prove the email, or
      // finish an invited account's setup.
      if (err instanceof ApiError && err.code === "verify-email" && err.data?.email) {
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

  const canSubmit = isValid && !isSubmitting;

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
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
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

        {/* Remember me option */}
        <div className="flex items-center justify-between gap-4 pt-1">
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer select-none text-neutral-300">
            <input
              type="checkbox"
              className="h-4 w-4 rounded transition-all cursor-pointer accent-blue-600 border border-white/10 bg-slate-950/40 text-blue-600"
              {...register("remember")}
            />
            <span>Remember Me</span>
          </label>
        </div>

        {/* Global form errors */}
        {notice && !submitError ? (
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-xs text-amber-400 font-mono tracking-wide leading-relaxed text-left">
            {notice}
          </div>
        ) : null}

        {submitError ? (
          <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-xs text-rose-500 font-mono tracking-wide leading-relaxed text-left">
            ⚠ {submitError}
          </div>
        ) : null}

        {/* Submit button (Log In) */}
        <button
          type="submit"
          disabled={!canSubmit}
          className={`w-full rounded-xl py-3 text-xs font-bold uppercase tracking-widest text-white transition-all duration-300 cursor-pointer flex items-center justify-center gap-2 ${
            canSubmit
              ? "bg-blue-600 hover:bg-blue-500 hover:shadow-[0_4px_20px_rgba(37,99,235,0.4)] active:scale-[0.98]"
              : "bg-blue-600/30 text-white/30 border border-white/5 opacity-40 cursor-not-allowed"
          }`}
        >
          <span>Log In</span>
        </button>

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
