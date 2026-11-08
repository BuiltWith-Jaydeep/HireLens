// /signup/recruiter — a recruiter asks to join their company on HireLens.
//
// Three cards (you · your company · web presence). On submit the API looks
// the company up among ACTIVE companies — website first, then name, then
// LinkedIn page (docs/signup-and-approval-flow.md §4). If nothing matches,
// nothing is created: the company's admin (CEO/owner) must register it
// first. If it matches, a 6-digit code goes to the email; after that the
// request waits for that company's admin to approve it.
//
// What the recruiter types about the company is only used to FIND it and is
// shown to the admin — the company's own profile (the admin's) never changes.

import { pick } from "../../lib/utils/pick";
import { Select } from "../../components/ui/Select";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { EyeIcon as Eye, EyeOffIcon as EyeOff, GlobeIcon as Globe, LockIcon as Lock, MailIcon as Mail, PhoneIcon as Phone } from "../../components/ui/icons";
import { ApiError, requestRecruiterAccess } from "../../lib/api";
import { humanCheckMessage, useTurnstile } from "./Turnstile";
import { humanizeError } from "../../components/ui/humanizeError";
import { useSignupOptions } from "../../hooks/usePlatform";
import { linkedInKey, parseCompanyWebsite } from "@shared/company/normalize";
import { holdSignupPassword } from "./signupPassword";
import { PERSON_NAME_MESSAGE, isPersonName } from "@shared/validation/names";
import { INDUSTRY_MESSAGE, LABEL_MESSAGE, PLACE_MESSAGE, hasLetter, isLabel, isPlace } from "@shared/validation/fieldRules";
import {
  COMPANY_SIZES,
  COMPANY_SIZE_LABEL,
  OTHER_INDUSTRY_ID,
  RECRUITER_DESIGNATIONS,
} from "@shared/types";
import {
  BackButton,
  FieldError,
  FieldHint,
  PasswordChecks,
  PrimaryButton,
  SignupCard,
  SignupShell,
  SubmittingOverlay,
  TermsLabel,
  inputCls,
  labelCls,
  selectCls } from "./signup/SignupKit";
import { industryOptions, jumpToFirstError, useWizardPersist } from "./signup/signupHelpers";

const step1Schema = z.object({
  fullName: z.string().trim().min(1, "Full name is required.").refine(isPersonName, PERSON_NAME_MESSAGE),
  email: z.string().trim().min(1, "Work email is required.").email("Enter a valid email address."),
  mobile: z.string().regex(/^[6-9]\d{9}$/, "Must be a 10-digit number starting with 6, 7, 8, or 9."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .refine((val) => /[0-9]/.test(val), "Password must contain at least one number.")
    .refine((val) => /[^A-Za-z0-9]/.test(val), "Password must contain at least one symbol."),
});

const step2Schema = z
  .object({
    companyName: z.string().trim().min(2, "Company name is required.").max(120, "That name looks too long.").refine(isLabel, LABEL_MESSAGE),
    companySize: z.enum(COMPANY_SIZES),
    designation: z.enum(RECRUITER_DESIGNATIONS),
    industryId: z.string().min(1, "Pick the company's industry."),
    industryOther: z.string().trim().max(60, "Keep it under 60 characters.").refine(hasLetter, INDUSTRY_MESSAGE).optional(),
    location: z.string().trim().min(1, "Company location is required.").refine(isPlace, PLACE_MESSAGE),
  })
  .refine((v) => v.industryId !== OTHER_INDUSTRY_ID || Boolean(v.industryOther), {
    message: "Type the company's industry.",
    path: ["industryOther"],
  });

const step3Schema = z.object({
  linkedIn: z
    .string()
    .trim()
    .min(1, "The LinkedIn link is required.")
    .refine((v) => Boolean(linkedInKey(v)), "Paste a LinkedIn company page or profile link."),
  website: z
    .string()
    .trim()
    .min(1, "The company website is required.")
    .refine((v) => Boolean(parseCompanyWebsite(v)), "Enter the company's website, e.g. yourcompany.com (not an IP address)."),
  aboutCompany: z.string().max(1000, "Keep it under 1,000 characters.").optional(),
  acceptTerms: z.boolean().refine((val) => val === true, { message: "You must agree to the terms before continuing." }),
});

type Step1Values = z.infer<typeof step1Schema>;
type Step2Values = z.infer<typeof step2Schema>;
type Step3Values = z.infer<typeof step3Schema>;

export default function RecruiterSignupForm() {
  const navigate = useNavigate();
  const options = useSignupOptions();
  const [step, setStep] = useState(1);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ message: string; action?: string; notFound?: boolean } | null>(null);
  const human = useTurnstile();

  const step1Form = useForm<Step1Values>({
    resolver: zodResolver(step1Schema),
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: { fullName: "", email: "", mobile: "", password: "" },
  });
  const step2Form = useForm<Step2Values>({
    resolver: zodResolver(step2Schema),
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: { companyName: "", companySize: "1-10", designation: "HR", industryId: "", industryOther: "", location: "" },
  });
  const step3Form = useForm<Step3Values>({
    resolver: zodResolver(step3Schema),
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: { linkedIn: "", website: "", aboutCompany: "", acceptTerms: false },
  });

  const passwordValue = step1Form.watch("password") || "";
  const industryId = step2Form.watch("industryId");
  const e1 = step1Form.formState.errors;
  const e2 = step2Form.formState.errors;
  const e3 = step3Form.formState.errors;

  // Signup data must never drop: a refresh restores step and typed values
  // (never the password). This wizard has no file upload.
  const wizardPersist = useWizardPersist(
    "hirelens-signup-recruiter",
    step,
    [step1Form, step2Form, step3Form],
    {},
    (snapshot) => {
      const [s1, s2, s3] = snapshot.values;
      if (s1) step1Form.reset({ ...step1Form.getValues(), ...s1, password: "" }, { keepDefaultValues: true });
      if (s2) step2Form.reset({ ...step2Form.getValues(), ...s2 }, { keepDefaultValues: true });
      if (s3) step3Form.reset({ ...step3Form.getValues(), ...s3 }, { keepDefaultValues: true });
      if (snapshot.step >= 1 && snapshot.step <= 3) setStep(snapshot.step);
    }
  );

  const handleMobileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value.replace(/[^0-9]/g, "").slice(0, 10);
    step1Form.setValue("mobile", v, { shouldValidate: v.length === 0 || v.length === 10 });
  };

  const onFinalSubmit = async (values: Step3Values) => {
    setSubmitError(null);
    if (!human.ready) {
      setSubmitError({ message: humanCheckMessage(human.status) });
      return;
    }
    setSubmitting(true);
    const s1 = step1Form.getValues();
    const s2 = step2Form.getValues();
    try {
      const result = await requestRecruiterAccess({
        fullName: s1.fullName,
        email: s1.email,
        mobile: s1.mobile,
        password: s1.password,
        designation: s2.designation,
        company: {
          name: s2.companyName,
          website: values.website,
          linkedInUrl: values.linkedIn,
          industryId: s2.industryId,
          industryOther: s2.industryId === OTHER_INDUSTRY_ID ? s2.industryOther : null,
          size: s2.companySize,
          hqCity: s2.location,
          about: values.aboutCompany ?? "",
        },
        turnstileToken: human.token,
      });
      holdSignupPassword(result.email, s1.password);
      wizardPersist.clear();
      navigate("/verify-email", { state: { email: result.email, reason: "signup-recruiter", resendIn: result.resendIn } });
    } catch (err) {
      const { message, action } = humanizeError(err);
      setSubmitError({ message, action, notFound: err instanceof ApiError && err.code === "company-not-found" });
      human.reset();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SignupShell step={step} documentTitle="Recruiter Signup — HireLens">
      {/* Card 1: You */}
      <SignupCard
        active={step === 1}
        title="Step 1: Recruiter Credentials"
        footer={
          <div className="text-center pt-4 border-t border-white/5">
            <p className="text-xs text-slate-400">
              Already have an account?{" "}
              <Link to="/login" className="font-bold text-white hover:underline transition-colors">
                Log In
              </Link>
            </p>
          </div>
        }
      >
        <form noValidate onSubmit={step1Form.handleSubmit(() => setStep(2), jumpToFirstError)} className="space-y-4">
          <label className={labelCls}>
            <span>Full Name</span>
            <input {...step1Form.register("fullName")} autoComplete="name" className={inputCls} />
            <FieldError message={e1.fullName?.message} />
          </label>
          <label className={labelCls}>
            <span>Work Email</span>
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input {...step1Form.register("email")} type="email" autoComplete="email" placeholder="name@company.com" className={`${inputCls} pl-11`} />
            </div>
            <FieldError message={e1.email?.message} />
          </label>
          <label className={labelCls}>
            <span>Mobile Number</span>
            <div className="relative">
              <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                value={step1Form.watch("mobile")}
                onChange={handleMobileChange}
                onBlur={() => step1Form.trigger("mobile")}
                inputMode="numeric"
                placeholder="9876543210"
                className={`${inputCls} pl-11`}
              />
            </div>
            <FieldError message={e1.mobile?.message} />
          </label>
          <div className="space-y-2">
            <label className="text-xs font-semibold flex flex-col text-slate-300" htmlFor="rec-password">
              <span>Password</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-3 items-start">
              <div className="relative flex-grow w-full">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  id="rec-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  {...step1Form.register("password")}
                  placeholder="••••••••"
                  className={`${inputCls} pl-11 pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <PasswordChecks value={passwordValue} />
            </div>
            <FieldError message={e1.password?.message} />
          </div>
          <div className="pt-4">
            <PrimaryButton>Continue</PrimaryButton>
          </div>
        </form>
      </SignupCard>

      {/* Card 2: Company */}
      <SignupCard active={step === 2} title="Step 2: Your Company & Role">
        <form noValidate onSubmit={step2Form.handleSubmit(() => setStep(3), jumpToFirstError)} className="space-y-4">
          <p className="text-[11px] leading-relaxed text-slate-400">
            Tell us which company you recruit for. We use this to find your company on HireLens — its profile is managed by
            your company's admin.
          </p>
          <label className={labelCls}>
            <span>Company Name</span>
            <input {...step2Form.register("companyName")} className={inputCls} />
            <FieldError message={e2.companyName?.message} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={labelCls}>
              <span>Company Size</span>
              <Select tone="dark" {...pick(step2Form, "companySize")} className={selectCls}>
                {COMPANY_SIZES.map((s) => (
                  <option key={s} value={s} className="bg-slate-900 text-white">
                    {COMPANY_SIZE_LABEL[s]}
                  </option>
                ))}
              </Select>
            </label>
            <label className={labelCls}>
              <span>Your Designation</span>
              <Select tone="dark" {...pick(step2Form, "designation")} className={selectCls}>
                {RECRUITER_DESIGNATIONS.map((d) => (
                  <option key={d} value={d} className="bg-slate-900 text-white">
                    {d}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          <label className={labelCls}>
            <span>Company Industry</span>
            <Select tone="dark" {...pick(step2Form, "industryId")} className={selectCls} disabled={options.isLoading}>
              <option value="" className="bg-slate-900 text-white">
                {options.isLoading ? "Loading industries…" : options.isError ? "Couldn't load — pick Other" : "Choose an industry"}
              </option>
              {industryOptions(options.data?.industries).map((o) => (
                <option key={o.value} value={o.value} className="bg-slate-900 text-white">
                  {o.label}
                </option>
              ))}
            </Select>
            <FieldError message={e2.industryId?.message} />
          </label>
          {industryId === OTHER_INDUSTRY_ID && (
            <label className={labelCls}>
              <span>Other Industry</span>
              <input {...step2Form.register("industryOther")} placeholder="e.g. Pet care" className={inputCls} />
              <FieldError message={e2.industryOther?.message} />
            </label>
          )}
          <label className={labelCls}>
            <span>Company Location</span>
            <input {...step2Form.register("location")} placeholder="e.g. Pune" className={inputCls} />
            <FieldError message={e2.location?.message} />
          </label>
          <div className="flex items-center justify-between gap-4 pt-5 border-t border-white/5">
            <BackButton onClick={() => setStep(1)} />
            <PrimaryButton>Continue</PrimaryButton>
          </div>
        </form>
      </SignupCard>

      {/* Card 3: Web presence */}
      <SignupCard active={step === 3} title="Step 3: Web Presence">
        <form noValidate onSubmit={step3Form.handleSubmit(onFinalSubmit, jumpToFirstError)} className="space-y-4">
          <label className={labelCls}>
            <span>Company Website</span>
            <div className="relative">
              <Globe className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
              <input {...step3Form.register("website")} placeholder="yourcompany.com" className={`${inputCls} pl-10`} />
            </div>
            <FieldHint>Your company's own website — this is how we find your company first.</FieldHint>
            <FieldError message={e3.website?.message} />
          </label>
          <label className={labelCls}>
            <span>LinkedIn</span>
            <input {...step3Form.register("linkedIn")} placeholder="https://www.linkedin.com/company/…" className={inputCls} />
            <FieldHint>Your company's LinkedIn page (best) or your own profile.</FieldHint>
            <FieldError message={e3.linkedIn?.message} />
          </label>
          <label className={labelCls}>
            <span>About Company (optional)</span>
            <textarea {...step3Form.register("aboutCompany")} rows={3} className={`${inputCls} resize-none`} />
            <FieldError message={e3.aboutCompany?.message} />
          </label>
          <div className="space-y-1 pt-1">
            <label className="flex items-start gap-2.5 text-xs font-semibold cursor-pointer text-slate-300">
              <input type="checkbox" {...step3Form.register("acceptTerms")} className="mt-0.5 h-4 w-4 rounded accent-cyan-500 cursor-pointer" />
              <TermsLabel />
            </label>
            <FieldError message={e3.acceptTerms?.message} />
          </div>

          {human.widget}

          {submitError && (
            <div role="alert" className="rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs leading-relaxed text-rose-300">
              <p className="font-semibold">⚠ {submitError.message}</p>
              {submitError.action && <p className="mt-1 text-rose-200/90">{submitError.action}</p>}
              {submitError.notFound && (
                <p className="mt-2">
                  <Link to="/signup/company" className="font-bold text-cyan-300 hover:underline">
                    Register a company (for its CEO / owner) →
                  </Link>
                </p>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-4 pt-5 border-t border-white/5">
            <BackButton onClick={() => setStep(2)} />
            <PrimaryButton disabled={submitting}>Send request</PrimaryButton>
          </div>
        </form>
      </SignupCard>

      {submitting && (
        <SubmittingOverlay
          message="Finding your company…"
          subLabel="Your request will be reviewed by the company."
        />
      )}
    </SignupShell>
  );
}
