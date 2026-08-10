import { useState, useRef, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "react-router-dom";
import { z } from "zod";
import AuthLayout from "../features/auth/AuthLayout";
import { Mail, Info, X } from "lucide-react";

const resetSchema = z.object({
  email: z.string().min(1, "Email address is required.").email("Enter a valid email address."),
});

type ResetFormValues = z.infer<typeof resetSchema>;

export default function ForgotPasswordPage() {
  const [showToast, setShowToast] = useState(false);
  const timerRef = useRef<number | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isValid, touchedFields },
    reset,
  } = useForm<ResetFormValues>({
    resolver: zodResolver(resetSchema),
    mode: "onChange",
    defaultValues: {
      email: "",
    },
  });

  const emailValue = watch("email");

  const onSubmit = (values: ResetFormValues) => {
    // Show toast banner
    setShowToast(true);
    console.log("Resetting password for:", values.email);
    
    // Clear any active timer to prevent overlaps
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
    }
    
    // Auto close toast after 5 seconds
    timerRef.current = window.setTimeout(() => {
      setShowToast(false);
    }, 5000);
    
    // Reset form field inputs
    reset();
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const canSubmit = isValid;

  return (
    <AuthLayout
      title="Reset Password"
      description="Enter your email address to receive instructions to reset your password."
      brandText="HIRE LENS"
      documentTitle="Reset Password — HireLens"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        
        {/* Informational Toast Alert Banner */}
        {showToast && (
          <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-blue-500/10 border border-blue-500/30 text-blue-400 text-xs font-semibold animate-fade-in text-left">
            <div className="flex items-center gap-2">
              <Info className="h-4.5 w-4.5 flex-shrink-0 text-blue-400" />
              <span>An email with reset instructions has been sent.</span>
            </div>
            <button
              type="button"
              onClick={() => setShowToast(false)}
              className="text-blue-400 hover:text-white transition-colors cursor-pointer flex-shrink-0"
              title="Close notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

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
              placeholder="hello@hirelens.com"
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

        {/* Primary Action Button (Reset Password) */}
        <button
          type="submit"
          disabled={!canSubmit}
          className={`w-full rounded-xl py-3 text-xs font-bold uppercase tracking-widest text-white transition-all duration-300 cursor-pointer flex items-center justify-center gap-2 ${
            canSubmit
              ? "bg-gradient-to-r from-blue-600 to-blue-500 hover:shadow-[0_4px_20px_rgba(37,99,235,0.4)] active:scale-[0.98]"
              : "bg-blue-600/30 text-white/30 border border-white/5 opacity-40 cursor-not-allowed"
          }`}
        >
          <span>Reset Password</span>
        </button>

        {/* Navigation Link back to login */}
        <p className="text-center pt-2">
          <Link
            to="/login"
            className="text-xs font-semibold text-blue-400 hover:text-blue-300 hover:underline transition-colors"
          >
            Back to Login
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
