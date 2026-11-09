// /signup/recruiter — a recruiter asks to join their company on HireLens.
//
// Night glass (bug/New Design/signup-recruiter.html): three steps on one card (you · your
// company and role · web presence) and a staff badge beside it that builds itself as the
// person types. On submit the API looks the company up among ACTIVE and PENDING companies —
// website first, then name, then LinkedIn page (docs/signup-and-approval-flow.md §4). No
// match: nothing is created, the company's admin must register it first. A match: the badge
// is stamped "Matched by …", the shutter fires, the badge flies to the company's admin and a
// 6-digit code goes to the email; after that the request waits for that company's admin.
//
// What the recruiter types about the company is only used to FIND it and is shown to the
// admin — the company's own profile (the admin's) never changes.

import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { linkedInKey, parseCompanyWebsite } from "@shared/company/normalize";
import { COMPANY_SIZES, COMPANY_SIZE_LABEL, OTHER_INDUSTRY_ID, RECRUITER_DESIGNATIONS, type MatchedBy } from "@shared/types";
import { INDUSTRY_MESSAGE, LABEL_MESSAGE, PLACE_MESSAGE, hasLetter, isLabel, isPlace } from "@shared/validation/fieldRules";
import { PERSON_NAME_MESSAGE, isPersonName } from "@shared/validation/names";
import { NightGlass } from "../../components/night/NightGlass";
import { useLensFocus } from "../../components/night/lensFocus";
import { FormUx } from "../../components/ui/FormUx";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BriefcaseIcon,
  BuildingIcon,
  CheckIcon,
  GlobeIcon,
  HourglassIcon,
  LinkIcon,
  LockIcon,
  MailIcon,
  MapPinIcon,
  PhoneIcon,
  SendIcon,
  TagIcon,
  UserIcon,
} from "../../components/ui/icons";
import { humanizeError } from "../../components/ui/humanizeError";
import { useSignupOptions } from "../../hooks/usePlatform";
import { FORM_MODE } from "../../lib/formUx";
import { ApiError, requestRecruiterAccess, type RecruiterSignupResult } from "../../lib/api";
import { capture, fxReduced, STOP, useLater } from "./signup/signupFx";
import { industryOptions, useWizardPersist } from "./signup/signupHelpers";
import {
  AnswerNote,
  Bound,
  LiveAside,
  LiveCard,
  NightPassword,
  NightSelect,
  NightText,
  NightTick,
  NightArea,
  LinkedInKindLine,
  SignupPage,
  StepHead,
  TermsText,
  Veil,
  WebsiteKeyLine,
  WizardFrame,
  type NoteKind,
} from "./signup/NightWizard";
import { cleanMobile, fraction, invalidWithShake, passwordMessage, stepProgress } from "./signup/nightForm";
import { holdSignupPassword } from "./signupPassword";
import { useTurnstile } from "./Turnstile";

const ABOUT_LIMIT = 1000;

const step1Schema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, "Enter your full name.")
    .max(80, "That name is too long — keep it under 80 characters.")
    .refine(isPersonName, PERSON_NAME_MESSAGE),
  email: z.string().trim().min(1, "Enter your work email.").email("This doesn't look like an email address. Check for a missing @ or domain."),
  mobile: z.string().min(1, "Enter your mobile number.").regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9."),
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
      .refine((v) => v.length <= 120, "That name looks too long.")
      .refine(isLabel, LABEL_MESSAGE),
    companySize: z.enum(COMPANY_SIZES, { error: "Choose the company size." }),
    designation: z.enum(RECRUITER_DESIGNATIONS, { error: "Choose your designation." }),
    industryId: z.string().min(1, "Choose the company's industry."),
    industryOther: z.string().trim().max(60, "Keep it under 60 characters.").refine(hasLetter, INDUSTRY_MESSAGE).optional(),
    location: z.string().trim().min(1, "Enter the city your company is in.").refine(isPlace, PLACE_MESSAGE),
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
  aboutCompany: z.string().max(ABOUT_LIMIT, `Keep it under ${ABOUT_LIMIT.toLocaleString("en-IN")} characters.`).optional(),
  acceptTerms: z.boolean().refine((v) => v === true, { message: "Tick the box to agree to the Terms and Privacy Policy." }),
});

type Step1Values = z.infer<typeof step1Schema>;
type Step2Values = z.infer<typeof step2Schema>;
type Step3Values = z.infer<typeof step3Schema>;

/** The fields of a step whose value the schema refuses right now (for the progress meter). */
const issuesOf = (schema: z.ZodType, values: unknown) => {
  const res = schema.safeParse(values);
  return new Set(res.success ? [] : res.error.issues.map((i) => String(i.path[0])));
};

const initials = (name: string) => {
  const p = name.trim().split(/\s+/).filter(Boolean);
  return p.length ? ((p[0][0] ?? "") + (p.length > 1 ? (p[p.length - 1][0] ?? "") : "")).toUpperCase() : "";
};

const BY_LABEL: Record<MatchedBy, string> = { website: "website", name: "name", linkedin: "LinkedIn page" };

interface Answer {
  kind: NoteKind;
  title: ReactNode;
  text?: ReactNode;
  /** Which links the note carries. */
  next?: "register" | "email" | "retry";
  loginLink?: boolean;
}

/** What the person is told when the server refuses — what happened, why, and what to do next. */
function answerFor(err: unknown, typed: string): Answer {
  if (err instanceof ApiError && err.code === "company-not-found") {
    return {
      kind: "bad",
      title: `We couldn't find “${typed}” on HireLens`,
      text: "Your company's admin (its CEO or owner) has to register it first. Nothing was created — once your company is on HireLens, send your request again.",
      next: "register",
    };
  }
  if (err instanceof ApiError && err.code === "company-ambiguous") {
    return {
      kind: "bad",
      title: `More than one company is called “${typed}”`,
      text: "Check the website address — it must be your company's own website.",
    };
  }
  if (err instanceof ApiError) {
    const { message, action } = humanizeError(err);
    if (err.status === 409 && /email/i.test(`${message} ${action}`)) {
      return { kind: /waiting for approval|request/i.test(message + action) ? "warn" : "bad", title: message, text: action, next: "email", loginLink: !/waiting/i.test(message + action) };
    }
    return { kind: "bad", title: message, text: action };
  }
  return { kind: "bad", title: "We can't reach HireLens", text: "Check your internet connection, then try again. Nothing was sent.", next: "retry" };
}

const emailFieldMessage = (message: string) =>
  /candidate account/i.test(message)
    ? "This email has a candidate account. Use a different one."
    : /waiting/i.test(message)
      ? "This email already has a request waiting. Use a different one."
      : /apply again after/i.test(message)
        ? message
        : "This email already has an account. Use a different one.";

export default function RecruiterSignupForm() {
  const navigate = useNavigate();
  const options = useSignupOptions();
  const later = useLater();
  const human = useTurnstile();
  const [step, setStep] = useState(1);
  const [phase, setPhase] = useState<{ at: number; failAt: number | null; sub: ReactNode } | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [matched, setMatched] = useState<RecruiterSignupResult["matched"] | null>(null);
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
    defaultValues: { fullName: "", email: "", mobile: "", password: "" },
  });
  // Size and designation start empty ("Choose…"): nobody is preselected for you.
  const step2Form = useForm<Step2Values>({
    resolver: zodResolver(step2Schema),
    ...FORM_MODE,
    defaultValues: {
      companyName: "",
      companySize: "" as unknown as Step2Values["companySize"],
      designation: "" as unknown as Step2Values["designation"],
      industryId: "",
      industryOther: "",
      location: "",
    },
  });
  const step3Form = useForm<Step3Values>({
    resolver: zodResolver(step3Schema),
    ...FORM_MODE,
    defaultValues: { website: "", linkedIn: "", aboutCompany: "", acceptTerms: false },
  });

  const v1 = step1Form.watch();
  const v2 = step2Form.watch();
  const v3 = step3Form.watch();

  // Lens focus: the sky sharpens as the required fields become right.
  const progress = fraction([
    stepProgress(v1, ["fullName", "email", "mobile", "password"], issuesOf(step1Schema, v1)),
    stepProgress(v2, v2.industryId === OTHER_INDUSTRY_ID ? ["companyName", "companySize", "designation", "industryId", "industryOther", "location"] : ["companyName", "companySize", "designation", "industryId", "location"], issuesOf(step2Schema, v2)),
    stepProgress(v3, ["website", "linkedIn", "acceptTerms"], issuesOf(step3Schema, v3)),
  ]);
  useLensFocus(progress);
  const pct = Math.round(progress * 100);

  // Signup data must never drop: a refresh restores step and typed values (never the password).
  const wizardPersist = useWizardPersist("hirelens-signup-recruiter", step, [step1Form, step2Form, step3Form], {}, (snapshot) => {
    const [s1, s2, s3] = snapshot.values;
    if (s1) step1Form.reset({ ...step1Form.getValues(), ...s1, password: "" }, { keepDefaultValues: true });
    if (s2) step2Form.reset({ ...step2Form.getValues(), ...s2 }, { keepDefaultValues: true });
    if (s3) step3Form.reset({ ...step3Form.getValues(), ...s3 }, { keepDefaultValues: true });
    if (snapshot.step >= 1 && snapshot.step <= 3) setStep(snapshot.step);
  });

  // ---- the industries: loading, failed (choose Other), ready ----
  const industryList = options.isError ? industryOptions([]).filter((o) => o.value === OTHER_INDUSTRY_ID) : industryOptions(options.data?.industries);
  const industryPlaceholder = options.isLoading ? "Loading industries…" : options.isError ? "Couldn't load the list — choose Other and type it" : "Choose an industry";

  const typedCompany = v2.companyName.trim();
  const goToEmail = () => {
    setAnswer(null);
    setStep(1);
    window.setTimeout(() => document.getElementById("rec-email")?.focus(), fxReduced() ? 0 : 450);
  };

  const send = async (values: Step3Values) => {
    if (phase || sending) return;
    setAnswer(null);
    if (!human.ready) {
      setAnswer(
        human.status === "failed"
          ? { kind: "bad", title: "The robot check didn't work", text: "Press Try again in the check above, then send your request again." }
          : { kind: "info", title: "The robot check is still running", text: "Wait for the “not a robot” check above to finish, then send your request again." }
      );
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setAnswer({ kind: "bad", title: "We can't reach HireLens", text: "Check your internet connection, then try again. Nothing was sent.", next: "retry" });
      return;
    }
    const s1 = step1Form.getValues();
    const s2 = step2Form.getValues();
    setPhase({ at: 0, failAt: null, sub: "This takes a few seconds — please keep this page open." });
    const nudge = window.setTimeout(
      () => setPhase((p) => (p && p.failAt == null && p.at < 1 ? { at: 1, failAt: null, sub: `Looking for “${s2.companyName.trim()}” — by its website first.` } : p)),
      fxReduced() ? 0 : 900
    );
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
      window.clearTimeout(nudge);
      holdSignupPassword(result.email, s1.password);
      setPhase({
        at: 2,
        failAt: null,
        sub: (
          <>
            Found <strong>{result.matched.name}</strong>.{result.matched.pending ? " It's still in HireLens review, so your request will wait for it." : ""} Check your inbox in a moment — the code goes to{" "}
            <strong>{result.email}</strong>.
          </>
        ),
      });
      await later(1500);
      setPhase((p) => p && { ...p, at: 3 });
      await later(450);
      setPhase(null);
      await later(320);
      // The badge is stamped, then taken: shutter → it flies to the company's admin.
      setMatched(result.matched);
      setLiveOpen(true);
      setThud(true);
      await later(1250);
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
      navigate("/verify-email", { state: { email: result.email, reason: "signup-recruiter", resendIn: result.resendIn } });
    } catch (err) {
      window.clearTimeout(nudge);
      if (err === STOP) return;
      const a = answerFor(err, s2.companyName.trim());
      const matching = err instanceof ApiError && (err.code === "company-not-found" || err.code === "company-ambiguous");
      setPhase({ at: matching ? 1 : 0, failAt: matching ? 1 : 0, sub: "Something needs your attention." });
      try {
        await later(1200);
      } catch {
        return;
      }
      setPhase(null);
      setAnswer(a);
      if (a.next === "email" && typeof a.title === "string") step1Form.setError("email", { type: "server", message: emailFieldMessage(a.title) });
      if (err instanceof ApiError && err.code === "company-ambiguous") {
        step3Form.setError("website", { type: "server", message: "Use your company's own website, so we can tell which company is yours." });
      }
      human.reset();
    }
  };

  const issueSend = step3Form.handleSubmit(send, invalidWithShake);

  // ---- the staff badge ----
  const name = v1.fullName.trim();
  const ini = initials(name);
  const mobile = cleanMobile(v1.mobile);
  const industryName = v2.industryId === OTHER_INDUSTRY_ID ? v2.industryOther?.trim() || "Other industry" : (options.data?.industries.find((i) => i.id === v2.industryId)?.name ?? "");
  const meta = [v2.companySize ? COMPANY_SIZE_LABEL[v2.companySize] : "", industryName, v2.location.trim()].filter(Boolean).join(" · ");
  const coInitials = matched ? initials(matched.name) : "";

  return (
    <SignupPage role="recruiter" documentTitle="Recruiter Signup — HireLens" sending={sending}>
      <WizardFrame
        step={step}
        labels={["You", "Company & role", "Web presence"]}
        eyebrow="Recruiter account"
        title="Join your company's hiring team"
        lede={
          <>
            Tell us who you are and where you work. <strong>Your company's admin approves your request</strong> before you can log in.
          </>
        }
        foot={
          <>
            <span>
              Registering your company?{" "}
              <Link to="/signup/company" className="hl-link">
                Sign up as its admin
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
          <form noValidate className="hl-stepform" aria-labelledby="rec-t1" onSubmit={step1Form.handleSubmit(() => setStep(2), invalidWithShake)}>
            <StepHead id="rec-t1" title="About you" hint="You'll log in with these. Your company's admin sees your name, email and mobile with your request." />
            <NightText form={step1Form} name="fullName" id="rec-name" label="Full name" icon={UserIcon} placeholder="e.g. Raj Kumar" autoComplete="name" />
            <NightText
              form={step1Form}
              name="email"
              id="rec-email"
              label="Work email"
              icon={MailIcon}
              type="email"
              placeholder="name@company.com"
              autoComplete="email"
              inputMode="email"
              hint="We'll send a 6-digit code here to confirm it's yours."
            />
            <NightText form={step1Form} name="mobile" id="rec-mobile" label="Mobile number" icon={PhoneIcon} placeholder="9876543210" inputMode="numeric" autoComplete="tel-national" sanitize={cleanMobile} />
            <NightPassword form={step1Form} name="password" id="rec-password" icon={LockIcon} />
            <div className="hl-actions">
              <button type="submit" className="hl-btn hl-btn--primary">
                <span>Continue</span>
                <ArrowRightIcon size={16} aria-hidden />
              </button>
            </div>
          </form>
        </FormUx>

        {/* ---------------------------------------------------- step 2: company and role */}
        <FormUx errors={step2Form.formState.errors} key="s2">
          <form noValidate className="hl-stepform" aria-labelledby="rec-t2" onSubmit={step2Form.handleSubmit(() => setStep(3), invalidWithShake)}>
            <StepHead
              id="rec-t2"
              title="Your company and role"
              hint="We use this only to find your company on HireLens. Its profile belongs to your company's admin — nothing you type here changes it."
            />
            <NightText form={step2Form} name="companyName" id="rec-company" label="Company name" icon={BuildingIcon} placeholder="e.g. Loomcraft Textiles" autoComplete="organization" />
            <div className="hl-grid-2">
              <NightSelect
                form={step2Form}
                name="companySize"
                id="rec-size"
                label="Company size"
                placeholder="Choose a size"
                options={COMPANY_SIZES.map((s) => ({ value: s, label: COMPANY_SIZE_LABEL[s] }))}
              />
              <NightSelect
                form={step2Form}
                name="designation"
                id="rec-desig"
                label="Your designation"
                placeholder="Choose your designation"
                options={RECRUITER_DESIGNATIONS.map((d) => ({ value: d, label: d }))}
              />
            </div>
            <NightSelect
              form={step2Form}
              name="industryId"
              id="rec-industry"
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
            <NightText form={step2Form} name="industryOther" id="rec-other" label="Other industry" icon={TagIcon} placeholder="e.g. Pet care" hidden={v2.industryId !== OTHER_INDUSTRY_ID} />
            <NightText form={step2Form} name="location" id="rec-city" label="Company location" icon={MapPinIcon} placeholder="e.g. Surat" autoComplete="address-level2" />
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
          <form noValidate className="hl-stepform" aria-labelledby="rec-t3" onSubmit={issueSend}>
            <StepHead id="rec-t3" title="Your company online" hint="We look for your company by its website first, then its name, then its LinkedIn page." />
            <NightText
              form={step3Form}
              name="website"
              id="rec-site"
              label="Company website"
              icon={GlobeIcon}
              placeholder="yourcompany.com"
              inputMode="url"
              autoComplete="url"
              inputProps={{ autoCapitalize: "off", spellCheck: false }}
              hint={
                <>
                  Your company's own website — any form works, like <span className="hl-mono">loomcraft.in</span>.
                </>
              }
              after={<WebsiteKeyLine value={v3.website} lists={options.data?.websiteLists} />}
            />
            <NightText
              form={step3Form}
              name="linkedIn"
              id="rec-li"
              label="LinkedIn"
              icon={LinkIcon}
              placeholder="linkedin.com/company/…"
              inputMode="url"
              inputProps={{ autoCapitalize: "off", spellCheck: false }}
              hint="Your company's LinkedIn page is best. Your own profile works too."
              after={<LinkedInKindLine value={v3.linkedIn} />}
            />
            <NightArea
              form={step3Form}
              name="aboutCompany"
              id="rec-about"
              label="About the company"
              optional
              rows={3}
              max={ABOUT_LIMIT}
              placeholder="What does the company do, and what's your part in its hiring?"
              hint="Only your company's admin sees this, with your request."
            />
            <NightTick form={step3Form} name="acceptTerms" id="rec-terms">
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
                    {answer.next === "register" ? (
                      <Link to="/signup/company" className="hl-link">
                        Register your company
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
                      <button type="button" className="hl-link" onClick={() => void issueSend()}>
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
                <span>Send request</span>
                <SendIcon size={16} aria-hidden />
              </button>
            </div>
          </form>
        </FormUx>
      </WizardFrame>

      {/* ------------------------------------------------ the live card: a staff access badge */}
      <LiveAside
        label="Live preview of your staff badge"
        stripAvatar={ini || <UserIcon size={16} aria-hidden />}
        stripName={name || "Your staff badge"}
        pct={pct}
        open={liveOpen}
        onToggle={() => setLiveOpen((o) => !o)}
        sent={sent}
        stage={
          <>
            <div className="hl-lanyard" aria-hidden>
              <span className="hl-lanyard__strap" />
              <span className="hl-lanyard__clip" />
            </div>
            <LiveCard cardRef={cardRef} className={`hl-badge${thud ? " is-thud" : ""}`}>
              <div className="hl-badge__slot" aria-hidden />
              <div className="hl-card__top">
                <img src="/photoes/logo.webp" width={1200} height={310} alt="" />
                <span className="hl-card__kind">Staff access</span>
              </div>
              <div className="hl-badge__who">
                <div className={`hl-badge__av${ini ? "" : " is-empty"}`} aria-hidden>
                  {ini || <UserIcon size={24} />}
                </div>
                <Bound as="div" className="hl-badge__name" value={name} ghost="9em" />
                <Bound as="div" className="hl-badge__role" value={v2.designation} ghost="6em" />
                <span className="hl-chip hl-chip--role">
                  <BriefcaseIcon size={16} aria-hidden />
                  Recruiter
                </span>
              </div>
              <div className="hl-badge__rows">
                <div className="hl-badge__row">
                  <MailIcon size={16} aria-hidden />
                  <Bound value={v1.email.trim()} ghost="13em" />
                </div>
                <div className="hl-badge__row">
                  <PhoneIcon size={16} aria-hidden />
                  <Bound className="hl-mono" value={mobile ? (mobile.length > 5 ? `+91 ${mobile.slice(0, 5)} ${mobile.slice(5)}` : `+91 ${mobile}`) : ""} ghost="8em" />
                </div>
              </div>
              <div className={`hl-co${matched ? " is-matched" : ""}`}>
                <div className="hl-co__head">
                  <span className="hl-co__label">Company</span>
                  <span className="hl-co__tag">
                    {matched ? <CheckIcon size={16} aria-hidden /> : null}
                    {matched ? "Matched" : "Not matched yet"}
                  </span>
                </div>
                <div className="hl-co__body">
                  <span className="hl-co__logo" aria-hidden>
                    {matched ? coInitials : <BuildingIcon size={20} />}
                  </span>
                  <div className="hl-co__text">
                    <Bound as="b" value={typedCompany} ghost="9em" />
                    <Bound value={meta} ghost="13em" />
                  </div>
                </div>
              </div>
              <div className="hl-badge__foot">
                <HourglassIcon size={16} aria-hidden />
                <span>
                  {!matched ? (
                    "Access: waits for your company's admin"
                  ) : matched.pending ? (
                    <>
                      Access: waits for HireLens to approve <b>{matched.name}</b>, then for its admin
                    </>
                  ) : (
                    <>
                      Access: waits for the admin of <b>{matched.name}</b>
                    </>
                  )}
                </span>
              </div>
              {matched ? (
                <div className="hl-stamp is-in" role="img" aria-label={`Matched by ${BY_LABEL[matched.by]}: ${matched.name}`}>
                  <span className="hl-stamp__top">Matched by {BY_LABEL[matched.by]}</span>
                  <span className="hl-stamp__name">{matched.name}</span>
                </div>
              ) : null}
            </LiveCard>
          </>
        }
        caption={
          <>
            <p>Your badge builds itself as you type. When you send it, it goes to your company's admin.</p>
            {matched ? <p className="hl-live__match">Only your company's admin sees the details of the match.</p> : null}
          </>
        }
      />

      {phase ? (
        <Veil
          title="Finding your company"
          sub={phase.sub}
          steps={["Checking your details", "Matching website → name → LinkedIn", "Sending your 6-digit code"]}
          at={phase.at}
          failAt={phase.failAt}
        />
      ) : null}

      {sending ? (
        <NightGlass className={`hl-target${hit ? " is-hit" : ""}`} aria-hidden>
          <span className="hl-target__text">
            <b>{matched?.name ?? typedCompany}</b>
            <span> · admin</span>
          </span>
          <span className="hl-target__av" ref={targetRef}>
            {hit ? <CheckIcon size={16} aria-hidden /> : <UserIcon size={16} aria-hidden />}
          </span>
        </NightGlass>
      ) : null}
    </SignupPage>
  );
}
