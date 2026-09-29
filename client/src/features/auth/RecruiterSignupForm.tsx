import { useState, useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { Eye, EyeOff, Mail, Lock, Phone, Globe } from "lucide-react";

// Form schemas
const step1Schema = z.object({
  fullName: z.string()
    .min(1, "Full name is required.")
    .regex(/^[a-zA-Z\s]+$/, "Only letters and spaces are allowed."),
  email: z.string().min(1, "Work email is required.").email("Enter a valid email address."),
  mobile: z.string()
    .regex(/^[6-9]\d{9}$/, "Must be a 10-digit number starting with 6, 7, 8, or 9."),
  password: z.string()
    .min(8, "Password must be at least 8 characters.")
    .refine((val) => /[0-9]/.test(val), "Password must contain at least one number.")
    .refine((val) => /[^A-Za-z0-9]/.test(val), "Password must contain at least one symbol."),
});

const step2Schema = z.object({
  companyLogo: z.instanceof(File).optional(),
  companyName: z.string().min(1, "Company name is required."),
  companySize: z.enum(["1-20", "11-50", "51-200", "201-1000", "1000+"]),
  designation: z.enum(["HR", "Recruiter", "Hiring Manager", "Founder", "Talent Acquisition"]),
  industry: z.string().min(1, "Company industry is required."),
  location: z.string().min(1, "Company location is required."),
});

const step3Schema = z.object({
  linkedIn: z.string().url("Enter a valid URL").optional().or(z.literal("")),
  website: z.string().url("Enter a valid URL").optional().or(z.literal("")),
  aboutCompany: z.string().optional(),
  acceptTerms: z.boolean().refine((val) => val === true, {
    message: "You must agree to the terms before continuing."
  }),
});

type Step1Values = z.infer<typeof step1Schema>;
type Step2Values = z.infer<typeof step2Schema>;
type Step3Values = z.infer<typeof step3Schema>;

const passwordRequirements = [
  { label: "8+ char", test: (value: string) => value.length >= 8 },
  { label: "at least 1 num", test: (value: string) => /[0-9]/.test(value) },
  { label: "at least 1 symbol", test: (value: string) => /[^A-Za-z0-9]/.test(value) },
];

export default function RecruiterSignupForm() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [showPassword, setShowPassword] = useState(false);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [submitState, setSubmitState] = useState("idle");
  const [submitMessage, setSubmitMessage] = useState("Creating your account…");
  const [logoError, setLogoError] = useState(false);

  // Set browser tab title
  useEffect(() => {
    document.title = "Recruiter Signup — HireLens";
  }, []);

  // Step 1 Form Hook
  const step1Form = useForm<Step1Values>({
    resolver: zodResolver(step1Schema),
    mode: "onChange",
    defaultValues: {
      fullName: "",
      email: "",
      mobile: "",
      password: "",
    },
  });

  const passwordValue = step1Form.watch("password") || "";
  const requirements = useMemo(() => {
    return passwordRequirements.map((req) => ({
      label: req.label,
      valid: req.test(passwordValue),
    }));
  }, [passwordValue]);

  const isStep1Valid = step1Form.formState.isValid;

  // Step 2 Form Hook
  const step2Form = useForm<Step2Values>({
    resolver: zodResolver(step2Schema),
    mode: "onChange",
    defaultValues: {
      companyName: "",
      companySize: "1-20",
      designation: "HR",
      industry: "",
      location: "",
    },
  });

  const isStep2Valid = step2Form.formState.isValid;

  // Step 3 Form Hook
  const step3Form = useForm<Step3Values>({
    resolver: zodResolver(step3Schema),
    mode: "onChange",
    defaultValues: {
      linkedIn: "",
      website: "",
      aboutCompany: "",
      acceptTerms: false,
    },
  });

  const isStep3Valid = step3Form.formState.isValid;

  // Handle local company logo upload
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      step2Form.setValue("companyLogo", file, { shouldValidate: true });
      const reader = new FileReader();
      reader.onloadend = () => {
        setLogoPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  // Restrict mobile input characters to digits only
  const handleMobileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cleanVal = e.target.value.replace(/[^0-9]/g, "").slice(0, 10);
    step1Form.setValue("mobile", cleanVal, { shouldValidate: true });
  };

  // Submission handler
  // Recruiters never self-register (prd.md §3): an admin creates their
  // account. This wizard only collects details and explains the next step —
  // it creates nothing.
  const onFinalSubmit = async () => {
    setSubmitState("submitting");
    setSubmitMessage("Checking your details…");
    await new Promise((resolve) => window.setTimeout(resolve, 800));
    setSubmitState("requested");
  };

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-[#022c22] via-[#0b1329] to-[#042f2e] flex flex-col items-center justify-between py-10 px-4 overflow-hidden relative font-sans">
      
      {/* Premium glowing light leaks */}
      <div className="absolute top-1/4 left-1/4 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-teal-600/10 blur-[130px] pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 translate-x-1/2 translate-y-1/2 w-[35rem] h-[35rem] rounded-full bg-blue-600/10 blur-[150px] pointer-events-none" />

      {/* Top Header / Brand Logo */}
      <div className="flex flex-col items-center justify-center pt-2 pb-6 z-10">
        <Link to="/" className="flex items-center gap-3 transition hover:opacity-90">
          <img 
            src="/photoes/noBgColor.png" 
            alt="HireLens Logo" 
            className="h-9 w-auto object-contain" 
            onError={(e) => {
              e.currentTarget.style.display = "none";
              setLogoError(true);
            }}
          />
          {logoError && (
            <span className="text-sm font-black tracking-[0.25em] text-white">
              HIRELENS
            </span>
          )}
        </Link>
      </div>

      {/* Step Progress Stepper */}
      <div className="flex items-center justify-center gap-4 mb-6 z-10 select-none">
        <div className={`w-3 h-3 rounded-full transition-all duration-500 ${
          step >= 1 ? "bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.6)] scale-110" : "bg-slate-700"
        }`} />
        <div className={`h-[2px] w-12 transition-colors duration-500 ${
          step >= 2 ? "bg-cyan-400" : "bg-slate-700/50"
        }`} />
        <div className={`w-3 h-3 rounded-full transition-all duration-500 ${
          step >= 2 ? "bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.6)] scale-110" : "bg-slate-700"
        }`} />
        <div className={`h-[2px] w-12 transition-colors duration-500 ${
          step >= 3 ? "bg-cyan-400" : "bg-slate-700/50"
        }`} />
        <div className={`w-3 h-3 rounded-full transition-all duration-500 ${
          step >= 3 ? "bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.6)] scale-110" : "bg-slate-700"
        }`} />
      </div>

      {/* Main Body - Horizontal Carousel of Form Cards */}
      <div className="relative w-full overflow-hidden py-4 flex justify-start items-center">
        <div 
          className="flex transition-transform duration-500 ease-out"
          style={{
            transform: `translateX(calc(50vw - 220px - ${(step - 1) * 464}px))` 
          }}
        >
          
          {/* Card 1: Personal & Login */}
          <div 
            className={`w-[440px] max-w-[88vw] mx-3 shrink-0 rounded-[32px] border p-8 sm:p-10 flex flex-col justify-between shadow-[0_25px_60px_rgba(0,0,0,0.45)] min-h-[580px] transition-all duration-500 ${
              step === 1
                ? "border-white/15 bg-slate-900/80 backdrop-blur-[24px] opacity-100 blur-0 scale-100 pointer-events-auto"
                : "border-white/5 bg-slate-950/40 backdrop-blur-[4px] opacity-20 blur-[2.5px] scale-95 pointer-events-none"
            }`}
          >
            <div>
              <h2 className="text-xl font-bold tracking-tight text-white mb-6">
                Step 1: Recruiter Credentials
              </h2>
              
              <form onSubmit={step1Form.handleSubmit(() => setStep(2))} className="space-y-4">
                <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>Full Name</span>
                  <input
                    {...step1Form.register("fullName")}
                    className="w-full rounded-2xl border bg-slate-950/50 border-white/10 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                  />
                  {step1Form.formState.errors.fullName && (
                    <span className="text-[10px] text-rose-500 font-mono mt-0.5">{step1Form.formState.errors.fullName.message}</span>
                  )}
                </label>

                <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>Work Email</span>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">
                      <Mail className="w-4 h-4" />
                    </span>
                    <input
                      {...step1Form.register("email")}
                      placeholder="name@company.com"
                      className="w-full rounded-2xl border bg-slate-950/50 border-white/10 pl-11 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                    />
                  </div>
                  {step1Form.formState.errors.email && (
                    <span className="text-[10px] text-rose-500 font-mono mt-0.5">{step1Form.formState.errors.email.message}</span>
                  )}
                </label>

                <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>Mobile Number</span>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">
                      <Phone className="w-4 h-4" />
                    </span>
                    <input
                      value={step1Form.watch("mobile")}
                      onChange={handleMobileChange}
                      placeholder="9876543210"
                      className="w-full rounded-2xl border bg-slate-950/50 border-white/10 pl-11 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                    />
                  </div>
                  {step1Form.formState.errors.mobile && (
                    <span className="text-[10px] text-rose-500 font-mono mt-0.5">{step1Form.formState.errors.mobile.message}</span>
                  )}
                </label>

                {/* Password field with validation check container */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold flex flex-col text-slate-300">
                    <span>Password</span>
                  </label>
                  <div className="flex flex-col sm:flex-row gap-3 items-start">
                    <div className="relative flex-grow w-full">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">
                        <Lock className="w-4 h-4" />
                      </span>
                      <input
                        type={showPassword ? "text" : "password"}
                        {...step1Form.register("password")}
                        placeholder="••••••••"
                        className="w-full rounded-2xl border bg-slate-950/50 border-white/10 pl-11 pr-11 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>

                    {/* Dynamic Password Validation Requirements */}
                    <div className="flex flex-row sm:flex-col flex-wrap gap-2 text-[10px] text-slate-400 shrink-0 mt-1 select-none">
                      {requirements.map((req, i) => (
                        <div key={i} className="flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full transition-colors duration-300 ${req.valid ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.6)]" : "bg-slate-600"}`} />
                          <span className={req.valid ? "text-emerald-400 font-semibold" : "text-slate-500"}>
                            {req.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Submit Action */}
                <button
                  type="submit"
                  disabled={!isStep1Valid}
                  className={`w-full mt-6 rounded-2xl py-3 px-6 text-xs font-bold uppercase tracking-widest text-white transition-all duration-300 cursor-pointer ${
                    isStep1Valid
                      ? "bg-blue-700 hover:bg-blue-600 shadow-[0_4px_18px_rgba(29,78,216,0.35)] active:scale-[0.98]"
                      : "bg-slate-800 text-slate-500 border border-white/5 opacity-50 cursor-not-allowed"
                  }`}
                >
                  Continue
                </button>
              </form>
            </div>
            
            {/* Back to Login Centered Link */}
            <div className="text-center pt-4 border-t border-white/5">
              <p className="text-xs text-slate-400">
                Already have an account?{" "}
                <Link to="/login" className="font-bold text-white hover:underline transition-colors">
                  Log In
                </Link>
              </p>
            </div>
          </div>

          {/* Card 2: Company Profile */}
          <div 
            className={`w-[440px] max-w-[88vw] mx-3 shrink-0 rounded-[32px] border p-8 sm:p-10 flex flex-col justify-between shadow-[0_25px_60px_rgba(0,0,0,0.45)] min-h-[580px] transition-all duration-500 ${
              step === 2
                ? "border-white/15 bg-slate-900/80 backdrop-blur-[24px] opacity-100 blur-0 scale-100 pointer-events-auto"
                : "border-white/5 bg-slate-950/40 backdrop-blur-[4px] opacity-20 blur-[2.5px] scale-95 pointer-events-none"
            }`}
          >
            <div>
              <h2 className="text-xl font-bold tracking-tight text-white mb-5">
                Step 2: Company & Role Details
              </h2>

              <form onSubmit={step2Form.handleSubmit(() => setStep(3))} className="space-y-4">
                
                {/* Media Row: Company Logo Upload */}
                <div className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>Company Logo</span>
                  <div className="flex items-center gap-4 bg-slate-950/40 p-2.5 rounded-2xl border border-white/5 w-full">
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-800 border border-white/10 flex items-center justify-center shrink-0 shadow-inner">
                      {logoPreview ? (
                        <img src={logoPreview} alt="Logo Preview" className="w-full h-full object-cover" />
                      ) : (
                        <Globe className="w-5 h-5 text-slate-500" />
                      )}
                    </div>
                    <div className="flex flex-col items-start gap-1">
                      <input
                        id="logo-upload"
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleLogoUpload}
                      />
                      {!logoPreview ? (
                        <button
                          type="button"
                          onClick={() => document.getElementById("logo-upload")?.click()}
                          className="text-xs font-bold text-slate-400 hover:text-white transition-colors bg-transparent border-none p-0 cursor-pointer"
                        >
                          (+) Upload Logo (Optional)
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setLogoPreview(null);
                            step2Form.setValue("companyLogo", undefined, { shouldValidate: true });
                          }}
                          className="text-xs font-bold text-rose-500 hover:text-rose-400 transition-colors bg-transparent border-none p-0 cursor-pointer"
                        >
                          Remove Logo
                        </button>
                      )}
                      {step2Form.watch("companyLogo") && (
                        <span className="text-[10px] text-emerald-400 font-mono truncate max-w-[200px]">
                          {step2Form.watch("companyLogo")?.name}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>Company Name</span>
                  <input
                    {...step2Form.register("companyName")}
                    className="w-full rounded-2xl border bg-slate-950/50 border-white/10 px-4 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                  />
                  {step2Form.formState.errors.companyName && (
                    <span className="text-[10px] text-rose-500 font-mono mt-0.5">{step2Form.formState.errors.companyName.message}</span>
                  )}
                </label>

                <div className="grid gap-3 sm:grid-cols-2">
                  {/* Company Size Dropdown */}
                  <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                    <span>Company Size</span>
                    <select
                      {...step2Form.register("companySize")}
                      className="w-full rounded-2xl border bg-slate-950/80 border-white/10 px-3 py-2 text-sm text-white focus:border-cyan-500 transition outline-none cursor-pointer"
                    >
                      <option value="1-20" className="bg-slate-900 text-white">1-20 employees</option>
                      <option value="11-50" className="bg-slate-900 text-white">11-50 employees</option>
                      <option value="51-200" className="bg-slate-900 text-white">51-200 employees</option>
                      <option value="201-1000" className="bg-slate-900 text-white">201-1000 employees</option>
                      <option value="1000+" className="bg-slate-900 text-white">1000+ employees</option>
                    </select>
                  </label>

                  {/* Designation Dropdown */}
                  <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                    <span>Designation</span>
                    <select
                      {...step2Form.register("designation")}
                      className="w-full rounded-2xl border bg-slate-950/80 border-white/10 px-3 py-2 text-sm text-white focus:border-cyan-500 transition outline-none cursor-pointer"
                    >
                      <option value="HR" className="bg-slate-900 text-white">HR</option>
                      <option value="Recruiter" className="bg-slate-900 text-white">Recruiter</option>
                      <option value="Hiring Manager" className="bg-slate-900 text-white">Hiring Manager</option>
                      <option value="Founder" className="bg-slate-900 text-white">Founder</option>
                      <option value="Talent Acquisition" className="bg-slate-900 text-white">Talent Acquisition</option>
                    </select>
                  </label>
                </div>

                <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>Company Industry</span>
                  <input
                    {...step2Form.register("industry")}
                    className="w-full rounded-2xl border bg-slate-950/50 border-white/10 px-4 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                  />
                  {step2Form.formState.errors.industry && (
                    <span className="text-[10px] text-rose-500 font-mono mt-0.5">{step2Form.formState.errors.industry.message}</span>
                  )}
                </label>

                <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>Company Location</span>
                  <input
                    {...step2Form.register("location")}
                    className="w-full rounded-2xl border bg-slate-950/50 border-white/10 px-4 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                  />
                  {step2Form.formState.errors.location && (
                    <span className="text-[10px] text-rose-500 font-mono mt-0.5">{step2Form.formState.errors.location.message}</span>
                  )}
                </label>

                {/* Card Actions */}
                <div className="flex items-center justify-between gap-4 pt-6 mt-4 border-t border-white/5">
                  <button 
                    type="button" 
                    onClick={() => setStep(1)} 
                    className="rounded-2xl border border-white/10 text-slate-400 hover:text-white hover:bg-slate-900 px-6 py-2.5 text-xs font-bold uppercase tracking-widest transition cursor-pointer"
                  >
                    Back
                  </button>
                  
                  <button
                    type="submit"
                    disabled={!isStep2Valid}
                    className={`rounded-2xl px-6 py-2.5 text-xs font-bold uppercase tracking-widest text-white transition-all duration-300 cursor-pointer ${
                      isStep2Valid
                        ? "bg-blue-700 hover:bg-blue-600 shadow-[0_4px_18px_rgba(29,78,216,0.35)] active:scale-[0.98]"
                        : "bg-slate-800 text-slate-500 border border-white/5 opacity-50 cursor-not-allowed"
                    }`}
                  >
                    Continue
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Card 3: Brand & Preferences */}
          <div 
            className={`w-[440px] max-w-[88vw] mx-3 shrink-0 rounded-[32px] border p-8 sm:p-10 flex flex-col justify-between shadow-[0_25px_60px_rgba(0,0,0,0.45)] min-h-[580px] transition-all duration-500 ${
              step === 3
                ? "border-white/15 bg-slate-900/80 backdrop-blur-[24px] opacity-100 blur-0 scale-100 pointer-events-auto"
                : "border-white/5 bg-slate-950/40 backdrop-blur-[4px] opacity-20 blur-[2.5px] scale-95 pointer-events-none"
            }`}
          >
            <div>
              <h2 className="text-xl font-bold tracking-tight text-white mb-5">
                Step 3: Web Presence & Mission
              </h2>

              <form onSubmit={step3Form.handleSubmit(onFinalSubmit)} className="space-y-4">
                
                {/* URL Links */}
                <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>LinkedIn Profile URL</span>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2">
                      <svg className="h-4.5 w-4.5 text-[#0a66c2]" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.779-1.75-1.75s.784-1.75 1.75-1.75 1.75.779 1.75 1.75-.784 1.75-1.75 1.75zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z" />
                      </svg>
                    </span>
                    <input
                      {...step3Form.register("linkedIn")}
                      placeholder="https://linkedin.com/in/..."
                      className="w-full rounded-2xl border bg-slate-950/50 border-white/10 pl-10 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                    />
                  </div>
                  {step3Form.formState.errors.linkedIn && (
                    <span className="text-[10px] text-rose-500 font-mono mt-0.5">{step3Form.formState.errors.linkedIn.message}</span>
                  )}
                </label>

                <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>Company Website URL</span>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500">
                      <Globe className="h-4.5 w-4.5" />
                    </span>
                    <input
                      {...step3Form.register("website")}
                      placeholder="https://company.com"
                      className="w-full rounded-2xl border bg-slate-950/50 border-white/10 pl-10 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                    />
                  </div>
                  {step3Form.formState.errors.website && (
                    <span className="text-[10px] text-rose-500 font-mono mt-0.5">{step3Form.formState.errors.website.message}</span>
                  )}
                </label>

                {/* About Company TextArea */}
                <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>About Company</span>
                  <textarea
                    {...step3Form.register("aboutCompany")}
                    rows={4}
                    className="w-full rounded-2xl border bg-slate-950/50 border-white/10 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none resize-none"
                  />
                </label>

                {/* Terms agreement checkbox */}
                <div className="space-y-1 pt-2">
                  <label className="flex items-start gap-2.5 text-xs font-semibold cursor-pointer text-slate-300">
                    <input 
                      type="checkbox" 
                      {...step3Form.register("acceptTerms")} 
                      className="mt-0.5 h-4 w-4 rounded accent-cyan-500 cursor-pointer" 
                    />
                    <span className="leading-tight">
                      I agree to the <Link to="/terms" className="text-cyan-400 hover:underline">Terms</Link> and <Link to="/privacy" className="text-cyan-400 hover:underline">Privacy Policy</Link>.
                    </span>
                  </label>
                  {step3Form.formState.errors.acceptTerms && (
                    <p className="text-[10px] text-rose-500 font-mono mt-0.5">{step3Form.formState.errors.acceptTerms.message}</p>
                  )}
                </div>

                {/* Card Actions */}
                <div className="flex items-center justify-between gap-4 pt-5 mt-8 border-t border-white/5">
                  <button 
                    type="button" 
                    onClick={() => setStep(2)} 
                    className="rounded-2xl border border-white/10 text-slate-400 hover:text-white hover:bg-slate-900 px-6 py-2.5 text-xs font-bold uppercase tracking-widest transition cursor-pointer"
                  >
                    Back
                  </button>
                  
                  <button
                    type="submit"
                    disabled={!isStep3Valid}
                    className={`rounded-2xl px-6 py-2.5 text-xs font-bold uppercase tracking-widest text-white transition-all duration-300 cursor-pointer ${
                      isStep3Valid
                        ? "bg-blue-700 hover:bg-blue-600 shadow-[0_4px_18px_rgba(29,78,216,0.35)] active:scale-[0.98]"
                        : "bg-slate-800 text-slate-500 border border-white/5 opacity-50 cursor-not-allowed"
                    }`}
                  >
                    Finish
                  </button>
                </div>
              </form>
            </div>
          </div>

        </div>
      </div>

      {/* Screen Loading Overlay during submission */}
      {submitState === "submitting" && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 backdrop-blur-md">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-cyan-500 border-t-transparent shadow-[0_0_15px_rgba(6,182,212,0.4)]" />
          <p className="mt-4 text-xs font-bold uppercase tracking-widest text-cyan-400 animate-pulse">
            {submitMessage}
          </p>
        </div>
      )}

      {/* Request-access result: recruiter accounts come from an admin */}
      {submitState === "requested" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md px-4">
          <div role="dialog" aria-labelledby="request-access-title" className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0b1329] p-6 text-left">
            <h2 id="request-access-title" className="text-lg font-bold text-white">
              Ask your HireLens admin for access
            </h2>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              Recruiter accounts are created by your company's HireLens admin — no
              account was created here. Share your name and work email with them;
              they'll send you a temporary password to log in with.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setSubmitState("idle")}
                className="rounded-2xl border border-white/10 text-slate-400 hover:text-white hover:bg-slate-900 px-5 py-2.5 text-xs font-bold uppercase tracking-widest transition cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => navigate("/login")}
                className="rounded-2xl bg-blue-700 hover:bg-blue-600 px-5 py-2.5 text-xs font-bold uppercase tracking-widest text-white transition cursor-pointer"
              >
                Go to login
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom spacer */}
      <div className="pb-2 text-center z-10" />
    </div>
  );
}
