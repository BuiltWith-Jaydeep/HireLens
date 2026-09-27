import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { z } from "zod";
import AuthLayout from "./AuthLayout";
import { Eye, EyeOff, Mail, Lock, Sparkles, User, Briefcase, ShieldCheck } from "lucide-react";
import { DEMO_USERS, HOME_FOR_ROLE, useSessionStore } from "../../stores/sessionStore";
import { mockUsers } from "../../lib/api/mockData";
import { getAccountStatus } from "../../lib/api";
import type { Role, User as UserType } from "../../types";

const loginSchema = z.object({
  email: z.string().min(1, "Email address is required.").email("Enter a valid email address."),
  password: z.string().min(1, "Password is required.").min(6, "Password must be at least 6 characters."),
  remember: z.boolean().optional(),
});

type LoginFormValues = z.infer<typeof loginSchema>;

function findUserByEmail(email: string): UserType | null {
  const norm = email.trim().toLowerCase();
  if (norm === "recruiter@hirelens.com" || norm === "recruiter@example.com" || norm === "amit@hirelens.com") {
    return DEMO_USERS.recruiter;
  }
  if (norm === "admin@hirelens.com" || norm === "admin@example.com" || norm === "neha@hirelens.com") {
    return DEMO_USERS.admin;
  }
  if (
    norm === "candidate@hirelens.com" ||
    norm === "candidate@example.com" ||
    norm === "priya@example.com" ||
    norm === "user@example.com"
  ) {
    return DEMO_USERS.candidate;
  }

  const found = mockUsers.find((u) => u.email.toLowerCase() === norm);
  if (found) return found;

  return null;
}

function mockSignIn(values: LoginFormValues): Promise<UserType> {
  return new Promise<UserType>((resolve, reject) => {
    window.setTimeout(() => {
      const user = findUserByEmail(values.email);
      // Valid if recognized demo email and reasonable password, or legacy mock credential
      if (user && values.password.length >= 6) {
        resolve(user);
      } else if (values.email === "user@example.com" && values.password === "Password1!") {
        resolve(DEMO_USERS.candidate);
      } else {
        reject(new Error("invalid_credentials"));
      }
    }, 450);
  });
}

export default function LoginForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const signIn = useSessionStore((s) => s.signIn);

  const fromPath = (location.state as { from?: string } | undefined)?.from;

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isValid, touchedFields },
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
      const user = await mockSignIn(values);
      // UML 3.2.2: a disabled (or deleted) account can't log in. Checked only
      // after the credentials matched, so status never leaks to a bad guess.
      const status = await getAccountStatus(user.id);
      if (status === "disabled" || status === "deleted") {
        setSubmitError(
          "This account has been disabled, so you can't log in. Contact your HireLens admin to have it re-enabled."
        );
        return;
      }
      handleSuccessfulLogin(user);
    } catch {
      setSubmitError(
        "Invalid credentials. Use one of the demo logins (e.g. amit@hirelens.com / Password1!) or 1-click buttons above."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function quickLogin(role: Role) {
    const user = DEMO_USERS[role];
    setValue("email", user.email, { shouldValidate: true });
    setValue("password", "Password1!", { shouldValidate: true });
    handleSuccessfulLogin(user);
  }

  const canSubmit = isValid && !isSubmitting;

  return (
    <AuthLayout
      title="Welcome back!"
      description="Log in or pick a demo role to explore HireLens."
      brandText="HIRE LENS"
      documentTitle="Log In — HireLens"
    >
      {/* Quick Demo Access Bar */}
      <div className="mb-6 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left">
        <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-neutral-300 uppercase">
          <Sparkles className="h-3.5 w-3.5 text-amber-400" />
          <span>Quick 1-Click Demo Logins</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => quickLogin("candidate")}
            className="flex flex-col items-center justify-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2 text-center transition-all hover:bg-rose-500/20 active:scale-95 cursor-pointer"
            title="Log in as Candidate (Priya Sharma)"
          >
            <User className="h-4 w-4 text-[#f97362]" />
            <span className="text-[11px] font-semibold text-white">Candidate</span>
            <span className="text-[9px] text-neutral-400 truncate max-w-full">Priya</span>
          </button>

          <button
            type="button"
            onClick={() => quickLogin("recruiter")}
            className="flex flex-col items-center justify-center gap-1 rounded-xl border border-purple-500/30 bg-purple-500/10 p-2 text-center transition-all hover:bg-purple-500/20 active:scale-95 cursor-pointer"
            title="Log in as Recruiter (Amit Verma)"
          >
            <Briefcase className="h-4 w-4 text-[#a855f7]" />
            <span className="text-[11px] font-semibold text-white">Recruiter</span>
            <span className="text-[9px] text-neutral-400 truncate max-w-full">Amit</span>
          </button>

          <button
            type="button"
            onClick={() => quickLogin("admin")}
            className="flex flex-col items-center justify-center gap-1 rounded-xl border border-teal-500/30 bg-teal-500/10 p-2 text-center transition-all hover:bg-teal-500/20 active:scale-95 cursor-pointer"
            title="Log in as Admin (Neha Kapoor)"
          >
            <ShieldCheck className="h-4 w-4 text-[#2dd4bf]" />
            <span className="text-[11px] font-semibold text-white">Admin</span>
            <span className="text-[9px] text-neutral-400 truncate max-w-full">Neha</span>
          </button>
        </div>
      </div>

      <div className="relative mb-5 flex items-center justify-center">
        <div className="w-full border-t border-white/10" />
        <span className="absolute bg-[#0b1329] px-3 text-[11px] font-medium uppercase tracking-wider text-neutral-400">
          or sign in with email
        </span>
      </div>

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
              placeholder="e.g. amit@hirelens.com"
              className={`w-full rounded-xl border pl-11 pr-4 py-2.5 text-sm outline-none transition-all duration-300 text-neutral-100 bg-slate-950/40 border-white/10 placeholder-neutral-500 focus:border-blue-500 focus:bg-slate-950/60 focus:ring-4 focus:ring-blue-500/10 ${
                errors.email ? "border-rose-500 focus:border-rose-500 focus:ring-rose-500/10" : ""
              }`}
              {...register("email")}
            />
          </div>
          {errors.email ? (
            <p className="text-xs text-rose-500 font-mono tracking-wide mt-1">⚠ {errors.email.message}</p>
          ) : touchedFields.email && emailValue ? (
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
          ) : touchedFields.password && passwordValue ? (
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
