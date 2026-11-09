// /signup/company — a company's CEO / owner / founder registers the company
// and becomes its ONE admin (docs/signup-and-approval-flow.md §3).
//
// Night glass (bug/New Design/signup-company.html): three steps on one card and a company ID
// beside it that builds itself as the person types:
//   1 You          full name, work email, mobile, designation, password
//   2 Company      logo (optional), name, industry, size, founded year, head-office city
//   3 Web presence website, LinkedIn, about the company, terms
// On register the HireLens review seal is stamped on the ID, the shutter fires and the ID
// flies to "HireLens review". Then a 6-digit email code, then a HireLens super-admin reviews
// the company. A website that already has a company on HireLens is refused (one admin per
// company) — the person is pointed to the recruiter signup instead.

import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { linkedInKey, parseCompanyWebsite, websiteKey } from "@shared/company/normalize";
import { ADMIN_DESIGNATIONS, COMPANY_SIZES, COMPANY_SIZE_LABEL, OTHER_INDUSTRY_ID } from "@shared/types";
import { INDUSTRY_MESSAGE, LABEL_MESSAGE, PLACE_MESSAGE, hasLetter, isLabel, isPlace } from "@shared/validation/fieldRules";
import { PERSON_NAME_MESSAGE, isPersonName } from "@shared/validation/names";
import { NightGlass } from "../../components/night/NightGlass";
import { useLensFocus } from "../../components/night/lensFocus";
import { FormUx } from "../../components/ui/FormUx";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BuildingIcon,
  CheckIcon,
  ClockIcon,
  GlobeIcon,
  LinkIcon,
  LockIcon,
  MailIcon,
  MapPinIcon,
  PhoneIcon,
  ShieldIcon,
  TagIcon,
  UserIcon,
} from "../../components/ui/icons";
import { humanizeError } from "../../components/ui/humanizeError";
import { useSignupOptions } from "../../hooks/usePlatform";
import { ABOUT_MAX, ABOUT_MIN, ApiError, LOGO_ACCEPT, registerCompany, validateLogo } from "../../lib/api";
import { FORM_MODE } from "../../lib/formUx";
import { useImageUpload } from "../upload/useImageUpload";
import { LogoDrop } from "./signup/LogoDrop";
import {
  AnswerNote,
  Bound,
  LinkedInKindLine,
  LiveAside,
  LiveCard,
  NightArea,
  NightPassword,
  NightSelect,
  NightText,
  NightTick,
  SignupPage,
  StepHead,
  TermsText,
  Veil,
  WebsiteKeyLine,
  WizardFrame,
  type NoteKind,
} from "./signup/NightWizard";
import { cleanMobile, fraction, invalidWithShake, passwordMessage, stepProgress } from "./signup/nightForm";
import { capture, fxReduced, STOP, useLater } from "./signup/signupFx";
import { industryOptions, useWizardPersist } from "./signup/signupHelpers";
import { holdSignupPassword } from "./signupPassword";
import { useTurnstile } from "./Turnstile";

const THIS_YEAR = new Date().getFullYear();

const step1Schema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, "Enter your full name.")
    .max(80, "That name is too long — keep it under 80 characters.")
    .refine(isPersonName, PERSON_NAME_MESSAGE),
  email: z.string().trim().min(1, "Enter your work email.").email("This doesn't look like an email address. Check for a missing @ or domain."),
  mobile: z.string().min(1, "Enter your mobile number.").regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9."),
  designation: z.enum(ADMIN_DESIGNATIONS, { error: "Choose your designation." }),
  password: z.string().superRefine((v, ctx) => {
    const problem = passwordMessage(v);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  }),
});

const step2Schema = z
  .object({
    companyName: z
      .string()
      .trim()
      .min(1, "Enter your company's name.")
      .refine((v) => v.length !== 1, "Enter the company's full name.")
      .refine((v) => v.length <= 80, "That name looks too long — keep it under 80 characters.")
      .refine(isLabel, LABEL_MESSAGE),
    industryId: z.string().min(1, "Choose the company's industry."),
    industryOther: z.string().trim().max(60, "Keep it under 60 characters.").refine(hasLetter, INDUSTRY_MESSAGE).optional(),
    companySize: z.enum(COMPANY_SIZES, { error: "Choose the company size." }),
    hqCity: z.string().trim().min(1, "Enter the city of your head office.").refine(isPlace, PLACE_MESSAGE),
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
    .min(1, "Enter your company's website.")
    .refine((v) => Boolean(parseCompanyWebsite(v)), "Enter your company's website, like loomcraft.in. Use a web address, not an IP address."),
  linkedIn: z
    .string()
    .trim()
    .min(1, "Paste your company's LinkedIn link.")
    .refine((v) => Boolean(linkedInKey(v)), "Paste a LinkedIn company page or profile link, like linkedin.com/company/loomcraft-textiles."),
  about: z.string().superRefine((raw, ctx) => {
    const n = raw.trim().length;
    if (n === 0) ctx.addIssue({ code: "custom", message: `Tell candidates about the company in at least ${ABOUT_MIN} characters.` });
    else if (n < ABOUT_MIN) ctx.addIssue({ code: "custom", message: `Tell candidates about the company in at least ${ABOUT_MIN} characters — ${ABOUT_MIN - n} more to go.` });
    else if (n > ABOUT_MAX) ctx.addIssue({ code: "custom", message: `Keep it under ${ABOUT_MAX.toLocaleString("en-IN")} characters.` });
  }),
  acceptTerms: z.boolean().refine((v) => v === true, { message: "Tick the box to agree to the Terms and Privacy Policy." }),
});

type Step1Values = z.infer<typeof step1Schema>;
type Step2Values = z.infer<typeof step2Schema>;
type Step3Values = z.infer<typeof step3Schema>;

const issuesOf = (schema: z.ZodType, values: unknown) => {
  const res = schema.safeParse(values);
  return new Set(res.success ? [] : res.error.issues.map((i) => String(i.path[0])));
};

const initials = (name: string) => {
  const p = name.trim().split(/\s+/).filter(Boolean);
  return p.length ? ((p[0][0] ?? "") + (p.length > 1 ? (p[p.length - 1][0] ?? "") : "")).toUpperCase() : "";
};

interface Answer {
  kind: NoteKind;
  title: ReactNode;
  text?: ReactNode;
  next?: "email" | "retry";
  /** The refusal is about the website (marks that field). */
  site?: string;
  loginLink?: boolean;
  recruiterLink?: boolean;
}

const COOLDOWN_RE = /apply again after|registered again after|wasn't approved/i;

/** What the person is told when the server refuses — what happened, why, and what to do next. */
function answerFor(err: unknown): Answer {
  if (!(err instanceof ApiError)) {
    return { kind: "bad", title: "We can't reach HireLens", text: "Check your internet connection, then try again. Nothing was sent.", next: "retry" };
  }
  const { message, action } = humanizeError(err);
  const all = `${message} ${action}`;
  if (/website|already on HireLens/i.test(message) && !/email/i.test(message)) {
    const cool = COOLDOWN_RE.test(all);
    const waiting = /waiting for review/i.test(message);
    return {
      kind: waiting ? "warn" : "bad",
      title: message,
      text: action,
      site: cool ? "This website can be registered again later." : waiting ? "This website is already registered and waiting for review." : "This website already has a company on HireLens.",
      recruiterLink: !cool,
    };
  }
  if (err.status === 409 && /email/i.test(all)) {
    const waiting = /waiting for approval|request/i.test(all);
    return { kind: waiting ? "warn" : "bad", title: message, text: action, next: "email", loginLink: !waiting };
  }
  return { kind: "bad", title: message, text: action };
}

const emailFieldMessage = (message: string) =>
  /candidate account/i.test(message)
    ? "This email has a candidate account. Use a different one."
    : /waiting/i.test(message)
      ? "This email already has a request waiting. Use a different one."
      : /apply again after/i.test(message)
        ? message
        : "This email already has an account. Use a different one.";

export default function CompanySignupForm() {
  const navigate = useNavigate();
  const options = useSignupOptions();
  const later = useLater();
  const human = useTurnstile();
  const sealId = useId();
  const logoUpload = useImageUpload("logo");
  const [logo, setLogo] = useState<{ key: string; name: string } | null>(null);
  const [logoPickError, setLogoPickError] = useState<string | null>(null);
  const [step, setStep] = useState(1);
  const [phase, setPhase] = useState<{ at: number; failAt: number | null; sub: ReactNode } | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [stamped, setStamped] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [hit, setHit] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  const [thud, setThud] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLSpanElement>(null);

  const step1Form = useForm<Step1Values>({
    resolver: zodResolver(step1Schema),
    ...FORM_MODE,
    defaultValues: { fullName: "", email: "", mobile: "", designation: "" as unknown as Step1Values["designation"], password: "" },
  });
  const step2Form = useForm<Step2Values>({
    resolver: zodResolver(step2Schema),
    ...FORM_MODE,
    defaultValues: { companyName: "", industryId: "", industryOther: "", companySize: "" as unknown as Step2Values["companySize"], hqCity: "", foundedYear: "" },
  });
  const step3Form = useForm<Step3Values>({
    resolver: zodResolver(step3Schema),
    ...FORM_MODE,
    defaultValues: { website: "", linkedIn: "", about: "", acceptTerms: false },
  });

  const v1 = step1Form.watch();
  const v2 = step2Form.watch();
  const v3 = step3Form.watch();

  const progress = fraction([
    stepProgress(v1, ["fullName", "email", "mobile", "designation", "password"], issuesOf(step1Schema, v1)),
    stepProgress(
      v2,
      v2.industryId === OTHER_INDUSTRY_ID ? ["companyName", "industryId", "industryOther", "companySize", "hqCity"] : ["companyName", "industryId", "companySize", "hqCity"],
      issuesOf(step2Schema, v2)
    ),
    stepProgress(v3, ["website", "linkedIn", "about", "acceptTerms"], issuesOf(step3Schema, v3)),
  ]);
  useLensFocus(progress);
  const pct = Math.round(progress * 100);

  // The logo goes through the shared crop + compress + upload flow (BUG-002): the server checks
  // it once it's picked, and the signup claims that upload by its key (B7).
  const onLogoFile = (file: File) => {
    const check = validateLogo(file);
    if (!check.ok) {
      setLogoPickError(check.error ?? "Use a PNG, JPG or WebP image.");
      return;
    }
    setLogoPickError(null);
    setLogo(null);
    logoUpload.pick(file);
  };
  useEffect(() => {
    if (logoUpload.result) setLogo({ key: logoUpload.result.uploaded.key, name: logoUpload.result.uploaded.fileName });
  }, [logoUpload.result]);
  const logoError = logoPickError ?? logoUpload.error;

  // Signup data must never drop: a refresh restores step, typed values (never the password) and
  // the uploaded logo's key + name — not the File, so a restored logo shows without a thumbnail.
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
      if (snapshot.files.logo) setLogo({ key: snapshot.files.logo.key, name: snapshot.files.logo.name });
      if (snapshot.step >= 1 && snapshot.step <= 3) setStep(snapshot.step);
    }
  );

  const industryList = options.isError ? industryOptions([]).filter((o) => o.value === OTHER_INDUSTRY_ID) : industryOptions(options.data?.industries);
  const industryPlaceholder = options.isLoading ? "Loading industries…" : options.isError ? "Couldn't load the list — choose Other and type it" : "Choose an industry";

  const goToEmail = () => {
    setAnswer(null);
    setStep(1);
    window.setTimeout(() => document.getElementById("co-email")?.focus(), fxReduced() ? 0 : 450);
  };

  const register = async (values: Step3Values) => {
    if (phase || sending) return;
    setAnswer(null);
    if (logoUpload.isUploading) {
      setAnswer({ kind: "info", title: "Your logo is still uploading", text: "Wait a moment, then register." });
      return;
    }
    if (!human.ready) {
      setAnswer(
        human.status === "failed"
          ? { kind: "bad", title: "The robot check didn't work", text: "Press Try again in the check above, then register again." }
          : { kind: "info", title: "The robot check is still running", text: "Wait for the “not a robot” check above to finish, then register again." }
      );
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setAnswer({ kind: "bad", title: "We can't reach HireLens", text: "Check your internet connection, then try again. Nothing was sent.", next: "retry" });
      return;
    }
    const s1 = step1Form.getValues();
    const s2 = step2Form.getValues();
    const key = websiteKey(values.website, options.data?.websiteLists ?? { sharedHosts: [], secondLevelSuffixes: [] })?.key ?? "your website";
    setPhase({ at: 0, failAt: null, sub: "This takes a few seconds — please keep this page open." });
    const nudge = window.setTimeout(
      () => setPhase((p) => (p && p.failAt == null && p.at < 1 ? { at: 1, failAt: null, sub: (<>One company per website — making sure <strong>{key}</strong> is free.</>) } : p)),
      fxReduced() ? 0 : 900
    );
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
      window.clearTimeout(nudge);
      holdSignupPassword(result.email, s1.password);
      setPhase({
        at: 2,
        failAt: null,
        sub: (
          <>
            <strong>{key}</strong> is yours. Check your inbox in a moment — the code goes to <strong>{result.email}</strong>.
          </>
        ),
      });
      await later(1500);
      setPhase((p) => p && { ...p, at: 3 });
      await later(450);
      setPhase(null);
      await later(320);
      // The review seal is stamped on the ID, then the ID is taken: shutter → it flies to HireLens review.
      setStamped(true);
      setLiveOpen(true);
      setThud(true);
      await later(1300);
      setSending(true);
      await later(480);
      setSent(true);
      const host = cardRef.current?.closest<HTMLElement>(".hl-night");
      if (host && cardRef.current) {
        await capture(host, cardRef.current, () => {
          const r = targetRef.current?.getBoundingClientRect();
          return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
        });
      }
      setHit(true);
      await later(750);
      wizardPersist.clear();
      navigate("/verify-email", { state: { email: result.email, reason: "signup-company", resendIn: result.resendIn } });
    } catch (err) {
      window.clearTimeout(nudge);
      if (err === STOP) return;
      const a = answerFor(err);
      setPhase({ at: a.site ? 1 : 0, failAt: a.site ? 1 : 0, sub: "Something needs your attention." });
      try {
        await later(1200);
      } catch {
        return;
      }
      setPhase(null);
      setAnswer(a);
      if (a.next === "email" && typeof a.title === "string") step1Form.setError("email", { type: "server", message: emailFieldMessage(a.title) });
      if (a.site) step3Form.setError("website", { type: "server", message: a.site });
      human.reset();
    }
  };

  const submitStep3 = step3Form.handleSubmit(register, invalidWithShake);

  // ---- the company ID ----
  const co = v2.companyName.trim();
  const mono = initials(co);
  const person = v1.fullName.trim();
  const thumb = logoUpload.result?.thumbnailUrl ?? null;
  const industryName = v2.industryId === OTHER_INDUSTRY_ID ? v2.industryOther?.trim() || "Other industry" : (options.data?.industries.find((i) => i.id === v2.industryId)?.name ?? "");
  const year = v2.foundedYear.trim();
  const yearOk = /^\d{4}$/.test(year) && +year >= 1800 && +year <= THIS_YEAR;
  const siteKey = v3.website.trim() ? websiteKey(v3.website, options.data?.websiteLists ?? { sharedHosts: [], secondLevelSuffixes: [] }) : null;
  const li = v3.linkedIn.trim() ? linkedInKey(v3.linkedIn) : null;
  const aboutLeft = Math.max(0, ABOUT_MIN - v3.about.trim().length);

  return (
    <SignupPage role="company" documentTitle="Register your company — HireLens" sending={sending}>
      <WizardFrame
        step={step}
        labels={["You", "Company", "Web presence"]}
        eyebrow="Company admin"
        title="Bring your company to HireLens"
        lede={
          <>
            <strong>HireLens reviews every company</strong> before its team can log in. One admin per company, one company per website.
          </>
        }
        foot={
          <>
            <span>
              Your company is already here?{" "}
              <Link to="/signup/recruiter" className="hl-link">
                Sign up as a recruiter
              </Link>
            </span>
            <Link to="/signup" className="hl-link hl-link--quiet">
              Other account types
            </Link>
          </>
        }
      >
        {/* ---------------------------------------------------------- step 1: you */}
        <FormUx errors={step1Form.formState.errors} key="s1">
          <form noValidate className="hl-stepform" aria-labelledby="co-t1" onSubmit={step1Form.handleSubmit(() => setStep(2), invalidWithShake)}>
            <StepHead id="co-t1" title="About you" hint="For the company's CEO, owner or founder. You'll be its one admin on HireLens." />
            <NightText form={step1Form} name="fullName" id="co-name" label="Full name" icon={UserIcon} placeholder="e.g. Kiran Patel" autoComplete="name" />
            <NightText
              form={step1Form}
              name="email"
              id="co-email"
              label="Work email"
              icon={MailIcon}
              type="email"
              placeholder="you@yourcompany.com"
              autoComplete="email"
              inputMode="email"
              hint="We'll send a 6-digit code here to confirm it's yours."
            />
            <div className="hl-grid-2">
              <NightText form={step1Form} name="mobile" id="co-mobile" label="Mobile number" icon={PhoneIcon} placeholder="9876543210" inputMode="numeric" autoComplete="tel-national" sanitize={cleanMobile} />
              <NightSelect
                form={step1Form}
                name="designation"
                id="co-desig"
                label="Designation"
                placeholder="Choose your designation"
                options={ADMIN_DESIGNATIONS.map((d) => ({ value: d, label: d }))}
              />
            </div>
            <NightPassword form={step1Form} name="password" id="co-password" icon={LockIcon} />
            <div className="hl-actions">
              <button type="submit" className="hl-btn hl-btn--primary">
                <span>Continue</span>
                <ArrowRightIcon size={16} aria-hidden />
              </button>
            </div>
          </form>
        </FormUx>

        {/* ------------------------------------------------------------ step 2: company */}
        <FormUx errors={step2Form.formState.errors} key="s2">
          <form noValidate className="hl-stepform" aria-labelledby="co-t2" onSubmit={step2Form.handleSubmit(() => setStep(3), invalidWithShake)}>
            <StepHead id="co-t2" title="Your company" hint="This becomes your company's profile on HireLens. Candidates see it on every job you post." />
            <LogoDrop
              accept={LOGO_ACCEPT}
              logo={logo ? { name: logo.name, thumbnailUrl: thumb } : null}
              phase={logoUpload.phase}
              percent={logoUpload.percent}
              error={logoError}
              onFile={onLogoFile}
              onRemove={() => {
                setLogo(null);
                setLogoPickError(null);
                logoUpload.reset();
              }}
            />
            {logoUpload.cropModal}
            {logoUpload.warningModal}
            <NightText form={step2Form} name="companyName" id="co-company" label="Company name" icon={BuildingIcon} placeholder="e.g. Loomcraft Textiles" autoComplete="organization" />
            <NightSelect
              form={step2Form}
              name="industryId"
              id="co-industry"
              label="Industry"
              placeholder={industryPlaceholder}
              options={industryList}
              disabled={options.isLoading}
              hint={
                options.isError ? (
                  <p className="hl-hint hl-ind-hint" aria-live="polite">
                    <span>The list didn't load.</span>
                    <button type="button" className="hl-link" onClick={() => options.refetch()}>
                      Try loading it again
                    </button>
                  </p>
                ) : null
              }
            />
            <NightText form={step2Form} name="industryOther" id="co-other" label="Other industry" icon={TagIcon} placeholder="e.g. Pet care" hidden={v2.industryId !== OTHER_INDUSTRY_ID} />
            <div className="hl-grid-2">
              <NightSelect
                form={step2Form}
                name="companySize"
                id="co-size"
                label="Company size"
                placeholder="Choose a size"
                options={COMPANY_SIZES.map((s) => ({ value: s, label: COMPANY_SIZE_LABEL[s] }))}
              />
              <NightText
                form={step2Form}
                name="foundedYear"
                id="co-founded"
                label="Year founded"
                optional
                icon={ClockIcon}
                placeholder={`e.g. ${THIS_YEAR - 5}`}
                inputMode="numeric"
                maxLength={4}
                autoComplete="off"
                sanitize={(v) => v.replace(/\D/g, "").slice(0, 4)}
              />
            </div>
            <NightText form={step2Form} name="hqCity" id="co-city" label="Head-office city" icon={MapPinIcon} placeholder="e.g. Surat" autoComplete="address-level2" />
            <div className="hl-actions">
              <button type="button" className="hl-btn hl-btn--ghost" onClick={() => setStep(1)}>
                <ArrowLeftIcon size={16} aria-hidden />
                <span>Back</span>
              </button>
              <button type="submit" className="hl-btn hl-btn--primary">
                <span>Continue</span>
                <ArrowRightIcon size={16} aria-hidden />
              </button>
            </div>
          </form>
        </FormUx>

        {/* ------------------------------------------------------ step 3: web presence */}
        <FormUx errors={step3Form.formState.errors} key="s3">
          <form noValidate className="hl-stepform" aria-labelledby="co-t3" onSubmit={submitStep3}>
            <StepHead id="co-t3" title="Your company online" hint="Your website is your company's key on HireLens — your recruiters are matched to you by it." />
            <NightText
              form={step3Form}
              name="website"
              id="co-site"
              label="Company website"
              icon={GlobeIcon}
              placeholder="yourcompany.com"
              inputMode="url"
              autoComplete="url"
              inputProps={{ autoCapitalize: "off", spellCheck: false }}
              hint={
                <>
                  Any form works, like <span className="hl-mono">loomcraft.in</span> or <span className="hl-mono">https://www.loomcraft.in/about</span>.
                </>
              }
              after={<WebsiteKeyLine value={v3.website} lists={options.data?.websiteLists} label="Your company's key:" suffix="· one admin per website" sharedNote="Shared host — the HireLens reviewer will be told." />}
            />
            <NightText
              form={step3Form}
              name="linkedIn"
              id="co-li"
              label="LinkedIn"
              icon={LinkIcon}
              placeholder="linkedin.com/company/…"
              inputMode="url"
              inputProps={{ autoCapitalize: "off", spellCheck: false }}
              hint="The company's LinkedIn page is best. Your own profile works too."
              after={<LinkedInKindLine value={v3.linkedIn} companyHint="The best link — it helps your recruiters find your company." />}
            />
            <NightArea
              form={step3Form}
              name="about"
              id="co-about"
              label="About the company"
              rows={4}
              max={ABOUT_MAX}
              tick
              placeholder="What does the company do, and what's it like to work there?"
              hint={`${ABOUT_MIN} to ${ABOUT_MAX.toLocaleString("en-IN")} characters. Candidates read this on your jobs.`}
              counterNote={aboutLeft > 0 && v3.about.trim() ? ` · ${aboutLeft} more needed` : ""}
            />
            <NightTick form={step3Form} name="acceptTerms" id="co-terms">
              <TermsText />
            </NightTick>

            {human.widget}

            {answer ? (
              <AnswerNote
                kind={answer.kind}
                title={answer.title}
                text={answer.text}
                actions={
                  <>
                    {answer.recruiterLink ? (
                      <Link to="/signup/recruiter" className="hl-link">
                        Sign up as a recruiter
                      </Link>
                    ) : null}
                    {answer.loginLink ? (
                      <Link to="/login" className="hl-link">
                        Log in
                      </Link>
                    ) : null}
                    {answer.next === "email" ? (
                      <button type="button" className="hl-link" onClick={goToEmail}>
                        Use a different email
                      </button>
                    ) : null}
                    {answer.next === "retry" ? (
                      <button type="button" className="hl-link" onClick={() => void submitStep3()}>
                        Try again
                      </button>
                    ) : null}
                  </>
                }
              />
            ) : null}

            <div className="hl-actions">
              <button type="button" className="hl-btn hl-btn--ghost" onClick={() => setStep(2)}>
                <ArrowLeftIcon size={16} aria-hidden />
                <span>Back</span>
              </button>
              <button type="submit" className="hl-btn hl-btn--primary">
                <span>Register company</span>
                <ArrowRightIcon size={16} aria-hidden />
              </button>
            </div>
          </form>
        </FormUx>
      </WizardFrame>

      {/* --------------------------------------------------- the live card: the company ID */}
      <LiveAside
        label="Live preview of your company ID"
        stripAvatar={thumb ? <img src={thumb} alt="" /> : mono || <BuildingIcon size={16} aria-hidden />}
        stripName={co || "Your company ID"}
        pct={pct}
        open={liveOpen}
        onToggle={() => setLiveOpen((o) => !o)}
        sent={sent}
        stage={
          <LiveCard cardRef={cardRef} className={`hl-cert${thud ? " is-thud" : ""}`}>
            <div className="hl-card__top">
              <img src="/photoes/logo.webp" width={1200} height={310} alt="" />
              <span className="hl-card__kind">Company ID</span>
            </div>
            <div className="hl-cert__id">
              <div className={`hl-cert__logo${!thumb && !mono ? " is-empty" : ""}${thumb ? " has-img" : ""}`} aria-hidden>
                {thumb ? <img src={thumb} alt="" /> : mono || <BuildingIcon size={24} />}
              </div>
              <div className="hl-cert__head">
                <Bound as="div" className="hl-cert__name" value={co} ghost="9em" />
                <Bound as="div" className="hl-cert__ind" value={industryName} ghost="7em" />
              </div>
            </div>
            <div className="hl-cert__facts">
              <div className="hl-fact">
                <small>Size</small>
                <Bound value={v2.companySize ? COMPANY_SIZE_LABEL[v2.companySize] : ""} ghost="5em" />
              </div>
              <div className="hl-fact">
                <small>Head office</small>
                <Bound value={v2.hqCity.trim()} ghost="4em" />
              </div>
              <div className="hl-fact">
                <small>Since</small>
                <Bound value={yearOk ? year : year ? "" : "—"} ghost="3em" />
              </div>
            </div>
            <div className="hl-cert__keys">
              <div className="hl-cert__key">
                <GlobeIcon size={16} aria-hidden />
                <Bound value={siteKey && siteKey.key.includes(".") ? siteKey.key : ""} ghost="8em" />
              </div>
              <div className="hl-cert__key">
                <LinkIcon size={16} aria-hidden />
                <Bound value={li ? li.key : ""} ghost="11em" />
              </div>
            </div>
            <div className="hl-cert__foot">
              <div>
                <Bound as="p" className="hl-cert__about" value={v3.about.trim()} ghost="100%" />
                <div className="hl-cert__admin">
                  <UserIcon size={16} aria-hidden />
                  <span>{person ? <>Admin: <b>{person}</b> · {v1.designation}</> : <span className="hl-ghost" style={{ width: "12em" }} />}</span>
                </div>
              </div>
              <div className={`hl-seal${stamped ? " is-stamped" : ""}`} role="img" aria-label={stamped ? "HireLens review: under review" : "HireLens review: not submitted"}>
                {/* token-ok: the review seal is drawn artwork */}
                <svg viewBox="0 0 120 120" aria-hidden>
                  <defs>
                    <path id={sealId} d="M60,60 m-45,0 a45,45 0 1,1 90,0 a45,45 0 1,1 -90,0" />
                  </defs>
                  <circle className="hl-seal__ring" cx="60" cy="60" r="57" />
                  <circle className="hl-seal__inner" cx="60" cy="60" r="35" />
                  <text className="hl-seal__text">
                    <textPath href={`#${sealId}`} textLength="280" lengthAdjust="spacing">
                      HIRELENS REVIEW · HIRELENS REVIEW ·
                    </textPath>
                  </text>
                </svg>
                <div className="hl-seal__core">
                  {stamped ? (
                    <>
                      <ShieldIcon size={16} aria-hidden />
                      <b>
                        Under
                        <br />
                        review
                      </b>
                    </>
                  ) : (
                    <b>
                      Not
                      <br />
                      submitted
                    </b>
                  )}
                </div>
              </div>
            </div>
          </LiveCard>
        }
        caption={
          <>
            <p>Your company ID builds itself as you type. When you register, HireLens reviews it.</p>
            {stamped ? (
              <p className="hl-live__match">Your team can log in once HireLens approves the company. A request that nobody reviews expires after 5 days.</p>
            ) : null}
          </>
        }
      />

      {phase ? (
        <Veil
          title="Registering your company"
          sub={phase.sub}
          steps={["Checking your details", `Reserving ${siteKey?.key ?? "your website"} for your company`, "Sending your 6-digit code"]}
          at={phase.at}
          failAt={phase.failAt}
        />
      ) : null}

      {sending ? (
        <NightGlass className={`hl-target${hit ? " is-hit" : ""}`} aria-hidden>
          <span className="hl-target__text">
            <b>HireLens review</b>
          </span>
          <span className="hl-target__av" ref={targetRef}>
            {hit ? <CheckIcon size={16} aria-hidden /> : <ShieldIcon size={16} aria-hidden />}
          </span>
        </NightGlass>
      ) : null}
    </SignupPage>
  );
}
