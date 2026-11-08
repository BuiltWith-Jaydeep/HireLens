// /signup/company — a company's CEO / owner / founder registers the company
// and becomes its ONE admin (docs/signup-and-approval-flow.md §3).
//
// Three cards, same design as the other wizards:
//   1 You          full name, work email, mobile, password, designation
//   2 Company      logo (optional), name, industry, size, HQ city, founded year
//   3 Web presence website, LinkedIn, about the company, terms
// Then a 6-digit email code, then a HireLens super-admin reviews the company.
// A website that already has a company on HireLens is refused (one admin per
// company) — the person is pointed to the recruiter signup instead.

import { pick } from "../../lib/utils/pick";
import { Select } from "../../components/ui/Select";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { BuildingIcon as Building2, EyeIcon as Eye, EyeOffIcon as EyeOff, GlobeIcon as Globe, LockIcon as Lock, MailIcon as Mail, PhoneIcon as Phone } from "../../components/ui/icons";
import { ABOUT_MAX, ABOUT_MIN, LOGO_ACCEPT, registerCompany, validateLogo } from "../../lib/api";
import { humanCheckMessage, useTurnstile } from "./Turnstile";
import { humanizeError } from "../../components/ui/humanizeError";
import { useSignupOptions } from "../../hooks/usePlatform";
import { useImageUpload } from "../upload/useImageUpload";
import { UploadProgress } from "../upload/UploadProgress";
import { linkedInKey, parseCompanyWebsite } from "@shared/company/normalize";
import { holdSignupPassword } from "./signupPassword";
import { PERSON_NAME_MESSAGE, isPersonName } from "@shared/validation/names";
import { INDUSTRY_MESSAGE, LABEL_MESSAGE, PLACE_MESSAGE, hasLetter, isLabel, isPlace } from "@shared/validation/fieldRules";
import {
  ADMIN_DESIGNATIONS,
  COMPANY_SIZES,
  COMPANY_SIZE_LABEL,
  OTHER_INDUSTRY_ID,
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

const THIS_YEAR = new Date().getFullYear();

const step1Schema = z.object({
  fullName: z.string().trim().min(1, "Full name is required.").refine(isPersonName, PERSON_NAME_MESSAGE),
  email: z.string().trim().min(1, "Work email is required.").email("Enter a valid email address."),
  mobile: z.string().regex(/^[6-9]\d{9}$/, "Must be a 10-digit number starting with 6, 7, 8, or 9."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .refine((val) => /[0-9]/.test(val), "Password must contain at least one number.")
    .refine((val) => /[^A-Za-z0-9]/.test(val), "Password must contain at least one symbol."),
  designation: z.enum(ADMIN_DESIGNATIONS),
});

const step2Schema = z
  .object({
    companyName: z.string().trim().min(2, "Company name is required.").max(80, "That name looks too long.").refine(isLabel, LABEL_MESSAGE),
    industryId: z.string().min(1, "Pick the company's industry."),
    industryOther: z.string().trim().max(60, "Keep it under 60 characters.").refine(hasLetter, INDUSTRY_MESSAGE).optional(),
    companySize: z.enum(COMPANY_SIZES),
    hqCity: z.string().trim().min(1, "Head-office city is required.").refine(isPlace, PLACE_MESSAGE),
    foundedYear: z
      .string()
      .trim()
      .refine((v) => v === "" || (/^\d{4}$/.test(v) && +v >= 1800 && +v <= THIS_YEAR), `Enter a year between 1800 and ${THIS_YEAR}, or leave it empty.`),
  })
  .refine((v) => v.industryId !== OTHER_INDUSTRY_ID || Boolean(v.industryOther), {
    message: "Type the company's industry.",
    path: ["industryOther"],
  });

const step3Schema = z.object({
  website: z
    .string()
    .trim()
    .min(1, "The company website is required.")
    .refine((v) => Boolean(parseCompanyWebsite(v)), "Enter the company's website, e.g. yourcompany.com (not an IP address)."),
  linkedIn: z
    .string()
    .trim()
    .min(1, "The LinkedIn link is required.")
    .refine((v) => Boolean(linkedInKey(v)), "Paste a LinkedIn company page or profile link."),
  about: z
    .string()
    .trim()
    .min(ABOUT_MIN, `Tell candidates about the company in at least ${ABOUT_MIN} characters.`)
    .max(ABOUT_MAX, `Keep it under ${ABOUT_MAX} characters.`),
  acceptTerms: z.boolean().refine((val) => val === true, { message: "You must agree to the terms before continuing." }),
});

type Step1Values = z.infer<typeof step1Schema>;
type Step2Values = z.infer<typeof step2Schema>;
type Step3Values = z.infer<typeof step3Schema>;

export default function CompanySignupForm() {
  const navigate = useNavigate();
  const options = useSignupOptions();
  const [step, setStep] = useState(1);
  const [showPassword, setShowPassword] = useState(false);
  const logoUpload = useImageUpload("logo");
  const [logo, setLogo] = useState<{ key: string; name: string } | null>(null);
  const human = useTurnstile();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ message: string; action?: string } | null>(null);

  const step1Form = useForm<Step1Values>({
    resolver: zodResolver(step1Schema),
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: { fullName: "", email: "", mobile: "", password: "", designation: "Founder" },
  });
  const step2Form = useForm<Step2Values>({
    resolver: zodResolver(step2Schema),
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: { companyName: "", industryId: "", industryOther: "", companySize: "1-10", hqCity: "", foundedYear: "" },
  });
  const step3Form = useForm<Step3Values>({
    resolver: zodResolver(step3Schema),
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: { website: "", linkedIn: "", about: "", acceptTerms: false },
  });

  const e1 = step1Form.formState.errors;
  const e2 = step2Form.formState.errors;
  const e3 = step3Form.formState.errors;
  const industryId = step2Form.watch("industryId");
  const aboutLength = (step3Form.watch("about") ?? "").length;

  // The logo goes through the shared crop + compress + upload flow (BUG-002):
  // the server checks it (a real image, not too large) once it's picked, and
  // the signup claims that upload by its key (B7).
  const [logoPickError, setLogoPickError] = useState<string | null>(null);
  const onLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const check = validateLogo(file);
    if (!check.ok) {
      setLogoPickError(check.error ?? "Use a PNG, JPG or WebP image.");
      return;
    }
    setLogoPickError(null);
    setLogo(null);
    logoUpload.pick(file);
  };
  const logoError = logoPickError ?? logoUpload.error;
  useEffect(() => {
    if (logoUpload.result) setLogo({ key: logoUpload.result.uploaded.key, name: logoUpload.result.uploaded.fileName });
  }, [logoUpload.result]);

  // Signup data must never drop: a refresh restores step and typed values
  // (never the password) and the uploaded logo's key+name — not the File
  // itself, so a restored logo shows as the Building2 placeholder + its name,
  // never a broken <img>, but is still sent in the final payload below.
  const wizardPersist = useWizardPersist(
    "hirelens-signup-company",
    step,
    [step1Form, step2Form, step3Form],
    { logo: logo ? { key: logo.key, name: logo.name } : null },
    (snapshot) => {
      const [s1, s2, s3] = snapshot.values;
      if (s1) step1Form.reset({ ...step1Form.getValues(), ...s1, password: "" }, { keepDefaultValues: true });
      if (s2) step2Form.reset({ ...step2Form.getValues(), ...s2 }, { keepDefaultValues: true });
      if (s3) step3Form.reset({ ...step3Form.getValues(), ...s3 }, { keepDefaultValues: true });
      if (snapshot.files.logo) {
        setLogo({ key: snapshot.files.logo.key, name: snapshot.files.logo.name });
      }
      if (snapshot.step >= 1 && snapshot.step <= 3) setStep(snapshot.step);
    }
  );

  const onFinalSubmit = async (values: Step3Values) => {
    setSubmitError(null);
    if (logoUpload.isUploading) {
      setSubmitError({ message: "Your logo is still uploading — wait a moment, then register." });
      return;
    }
    if (!human.ready) {
      setSubmitError({ message: humanCheckMessage(human.status) });
      return;
    }
    setSubmitting(true);
    const s1 = step1Form.getValues();
    const s2 = step2Form.getValues();
    try {
      const result = await registerCompany({
        fullName: s1.fullName,
        email: s1.email,
        mobile: s1.mobile,
        password: s1.password,
        designation: s1.designation,
        company: {
          name: s2.companyName,
          industryId: s2.industryId,
          industryOther: s2.industryId === OTHER_INDUSTRY_ID ? s2.industryOther : null,
          size: s2.companySize,
          hqCity: s2.hqCity,
          foundedYear: s2.foundedYear ? Number(s2.foundedYear) : null,
          logoKey: logo?.key ?? null,
          website: values.website,
          linkedInUrl: values.linkedIn,
          about: values.about,
        },
        turnstileToken: human.token,
      });
      holdSignupPassword(result.email, s1.password);
      wizardPersist.clear();
      navigate("/verify-email", { state: { email: result.email, reason: "signup-company", resendIn: result.resendIn } });
    } catch (err) {
      setSubmitError(humanizeError(err));
      human.reset();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SignupShell step={step} documentTitle="Register your company — HireLens">
      {/* Card 1: You */}
      <SignupCard
        active={step === 1}
        title="Step 1: You"
        footer={
          <div className="text-center pt-4 border-t border-white/5">
            <p className="text-xs text-slate-400">
              Already on HireLens?{" "}
              <Link to="/login" className="font-bold text-white hover:underline transition-colors">
                Log In
              </Link>
            </p>
          </div>
        }
      >
        <form noValidate onSubmit={step1Form.handleSubmit(() => setStep(2), jumpToFirstError)} className="space-y-4">
          <p className="text-[11px] leading-relaxed text-slate-400">
            For the company's CEO, owner or founder. You'll be its one admin on HireLens.
          </p>
          <label className={labelCls}>
            <span>Full Name</span>
            <input {...step1Form.register("fullName")} autoComplete="name" className={inputCls} />
            <FieldError message={e1.fullName?.message} />
          </label>
          <label className={labelCls}>
            <span>Work Email</span>
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input {...step1Form.register("email")} type="email" autoComplete="email" placeholder="you@yourcompany.com" className={`${inputCls} pl-11`} />
            </div>
            <FieldError message={e1.email?.message} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={labelCls}>
              <span>Mobile Number</span>
              <div className="relative">
                <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  value={step1Form.watch("mobile")}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, "").slice(0, 10);
                    step1Form.setValue("mobile", v, { shouldValidate: v.length === 0 || v.length === 10 });
                  }}
                  onBlur={() => step1Form.trigger("mobile")}
                  inputMode="numeric"
                  placeholder="9876543210"
                  className={`${inputCls} pl-11`}
                />
              </div>
              <FieldError message={e1.mobile?.message} />
            </label>
            <label className={labelCls}>
              <span>Designation</span>
              <Select tone="dark" {...pick(step1Form, "designation")} className={selectCls}>
                {ADMIN_DESIGNATIONS.map((d) => (
                  <option key={d} value={d} className="bg-slate-900 text-white">
                    {d}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          <div className="space-y-2">
            <label className="text-xs font-semibold flex flex-col text-slate-300" htmlFor="co-password">
              <span>Password</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-3 items-start">
              <div className="relative flex-grow w-full">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  id="co-password"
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
              <PasswordChecks value={step1Form.watch("password") || ""} />
            </div>
            <FieldError message={e1.password?.message} />
          </div>
          <div className="pt-2">
            <PrimaryButton>Continue</PrimaryButton>
          </div>
        </form>
      </SignupCard>

      {/* Card 2: Company */}
      <SignupCard active={step === 2} title="Step 2: Your Company">
        <form noValidate onSubmit={step2Form.handleSubmit(() => setStep(3), jumpToFirstError)} className="space-y-4">
          <div className={labelCls}>
            <span>Company Logo (optional)</span>
            <div className="flex items-center gap-4 bg-slate-950/40 p-2.5 rounded-2xl border border-white/5 w-full">
              <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-800 border border-white/10 flex items-center justify-center shrink-0">
                {logoUpload.result ? (
                  <img src={logoUpload.result.thumbnailUrl} alt="Logo preview" className="w-full h-full object-cover" />
                ) : (
                  <Building2 className="w-5 h-5 text-slate-500" />
                )}
              </div>
              <div className="flex flex-col items-start gap-1">
                <input id="co-logo" type="file" accept={LOGO_ACCEPT} className="hidden" onChange={onLogo} />
                {logo ? (
                  <button
                    type="button"
                    onClick={() => {
                      setLogo(null);
                      logoUpload.reset();
                    }}
                    className="text-xs font-bold text-rose-500 hover:text-rose-400"
                  >
                    Remove logo
                  </button>
                ) : (
                  <button type="button" onClick={() => document.getElementById("co-logo")?.click()} className="text-xs font-bold text-slate-400 hover:text-white">
                    (+) Upload logo
                  </button>
                )}
                {logo && !logoUpload.phase ? (
                  <span className="text-[10px] font-normal text-slate-500 truncate max-w-[200px]">{logo.name}</span>
                ) : !logo ? (
                  <span className="text-[10px] font-normal text-slate-500">PNG, JPG or WebP, up to 1 MB</span>
                ) : null}
              </div>
            </div>
            {logoUpload.phase && (
              <UploadProgress
                phase={logoUpload.phase}
                percent={logoUpload.percent}
                fileName={logoUpload.result?.uploaded.fileName ?? "logo"}
                thumbnailUrl={logoUpload.result?.thumbnailUrl}
                className="mt-1 flex flex-col gap-1"
              />
            )}
            <FieldError message={logoError ?? undefined} />
          </div>
          {logoUpload.cropModal}
          {logoUpload.warningModal}
          <label className={labelCls}>
            <span>Company Name</span>
            <input {...step2Form.register("companyName")} className={inputCls} />
            <FieldError message={e2.companyName?.message} />
          </label>
          <label className={labelCls}>
            <span>Industry</span>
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
              <span>Founded (optional)</span>
              <input
                value={step2Form.watch("foundedYear") ?? ""}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, "").slice(0, 4);
                  step2Form.setValue("foundedYear", v, { shouldValidate: v.length === 0 || v.length === 4, shouldDirty: true });
                }}
                onBlur={() => step2Form.trigger("foundedYear")}
                inputMode="numeric"
                placeholder={`e.g. ${THIS_YEAR - 5}`}
                className={inputCls}
              />
              <FieldError message={e2.foundedYear?.message} />
            </label>
          </div>
          <label className={labelCls}>
            <span>Head-office City</span>
            <input {...step2Form.register("hqCity")} placeholder="e.g. Pune" className={inputCls} />
            <FieldError message={e2.hqCity?.message} />
          </label>
          <div className="flex items-center justify-between gap-4 pt-4 border-t border-white/5">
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
            <FieldHint>One company per website on HireLens — your recruiters are matched by it.</FieldHint>
            <FieldError message={e3.website?.message} />
          </label>
          <label className={labelCls}>
            <span>LinkedIn</span>
            <input {...step3Form.register("linkedIn")} placeholder="https://www.linkedin.com/company/…" className={inputCls} />
            <FieldHint>The company's LinkedIn page (best) or your own profile.</FieldHint>
            <FieldError message={e3.linkedIn?.message} />
          </label>
          <label className={labelCls}>
            <span className="flex justify-between">
              <span>About the Company</span>
              <span className={aboutLength > ABOUT_MAX ? "text-rose-400" : "text-slate-500"}>
                {aboutLength}/{ABOUT_MAX}
              </span>
            </span>
            <textarea
              {...step3Form.register("about")}
              rows={4}
              placeholder="What does the company do, and what's it like to work there?"
              className={`${inputCls} resize-none`}
            />
            <FieldError message={e3.about?.message} />
          </label>
          <div className="space-y-1">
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
            </div>
          )}

          <div className="flex items-center justify-between gap-4 pt-4 border-t border-white/5">
            <BackButton onClick={() => setStep(2)} />
            <PrimaryButton disabled={submitting}>Register</PrimaryButton>
          </div>
        </form>
      </SignupCard>

      {submitting && (
        <SubmittingOverlay
          message="Registering your company…"
          subLabel="We're sending a verification email to your inbox."
        />
      )}
    </SignupShell>
  );
}
