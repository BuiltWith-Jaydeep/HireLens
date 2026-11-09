import { useState, useEffect, useMemo, useRef, type CSSProperties } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  EyeIcon as Eye,
  EyeOffIcon as EyeOff,
  FileTextIcon as FileText,
  LinkIcon,
  LockIcon as Lock,
  MailIcon as Mail,
  MapPinIcon,
  PhoneIcon as Phone,
  UserIcon as User,
  XIcon,
} from "../../components/ui/icons";
import { NightGlass } from "../../components/night/NightGlass";
import { NightNote } from "../../components/night/NightNote";
import { NightPage } from "../../components/night/NightPage";
import { useLensFocus } from "../../components/night/lensFocus";
import { prefersReducedMotion } from "../../lib/motion";
import { FORM_MODE, errorNames, reportInvalid } from "../../lib/formUx";
import { SignupResumeScore } from "../ai/SignupResumeScore";
import { RESUME_ACCEPT, registerCandidate, validateResume, type UploadedFile } from "../../lib/api";
import { useFileUpload } from "../upload/useFileUpload";
import { useImageUpload } from "../upload/useImageUpload";
import { UploadProgress } from "../upload/UploadProgress";
import { humanizeError } from "../../components/ui/humanizeError";
import { PERSON_NAME_MESSAGE, isPersonName } from "@shared/validation/names";
import { JOB_TITLE_MESSAGE, LABEL_MESSAGE, PLACE_MESSAGE, isLabel, isPlace, isTitle } from "@shared/validation/fieldRules";
import { MAX_EXPECTED_SALARY } from "@shared/types";
import { photoProblem } from "@shared/validation/upload";
import { humanCheckMessage, useTurnstile } from "./Turnstile";
import { holdSignupPassword } from "./signupPassword";
import { useWizardPersist, wizardDetails } from "./signup/signupHelpers";

import { usePageMeta } from "../../hooks/usePageMeta";
// Form schemas
const step1Schema = z.object({
  // Real names: letters in any language plus apostrophes, hyphens and dots
  // (D'Souza, Anne-Marie, José) — lib/validation/names.ts.
  firstName: z.string()
    .min(1, "Enter your first name.")
    .refine(isPersonName, PERSON_NAME_MESSAGE),
  fatherName: z.string()
    .optional()
    .refine((val) => !val || isPersonName(val), {
      message: PERSON_NAME_MESSAGE
    }),
  surname: z.string()
    .min(1, "Enter your surname.")
    .refine(isPersonName, PERSON_NAME_MESSAGE),
  email: z.string().min(1, "Enter your email address.").email("This doesn't look like an email address. Check for a missing @ or domain."),
  mobile: z.string()
    .regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9."),
  password: z.string().superRefine((val, ctx) => {
    const miss: string[] = [];
    if (val.length < 8) miss.push("8 characters");
    if (!/[0-9]/.test(val)) miss.push("a number");
    if (!/[^A-Za-z0-9]/.test(val)) miss.push("a symbol");
    if (miss.length) ctx.addIssue({ code: "custom", message: `Add ${miss.join(", ").replace(/, ([^,]*)$/, " and $1")}.` });
  }),
});

const step2Schema = z.object({
  // Same limits and character rules as the profile and the server (BUG-011).
  location: z.string().trim().min(1, "Enter where you live now, like Pune or Surat.").max(60, "That location looks too long.").refine(isPlace, PLACE_MESSAGE),
  jobTitle: z.string().trim().max(80, "Keep your job title under 80 characters.").refine(isTitle, JOB_TITLE_MESSAGE).optional(),
  experienceLevel: z.enum(["Fresher", "1-2 Year", "3-5 Year", "5+ Year"]),
  skills: z.array(z.string().refine(isLabel, LABEL_MESSAGE)).min(1, "Add at least one skill.").max(20, "Keep it to 20 skills."),
});

const step3Schema = z.object({
  profilePhoto: z.instanceof(File).optional(),
  resume: z.instanceof(File)
    .optional()
    .refine((file) => !file || validateResume(file).ok, {
      message: "Upload your resume as a PDF of up to 5 MB."
    }),
  linkedIn: z.string().regex(/^https?:\/\/\S+$/i, "Paste the full link, starting with https://").optional().or(z.literal("")),
  portfolio: z.string().regex(/^https?:\/\/\S+$/i, "Paste the full link, starting with https://").optional().or(z.literal("")),
  preferredLocation: z.string().max(120, "That location looks too long.").refine(isPlace, PLACE_MESSAGE).optional(),
  // Whole rupees a year (B19, D4): digits only (Rule 19), up to one crore.
  expectedSalary: z
    .string()
    .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) <= MAX_EXPECTED_SALARY), "Enter whole rupees a year, up to ₹1,00,00,000.")
    .optional(),
  workPreference: z.enum(["Remote", "Hybrid", "Onsite"]),
  acceptTerms: z.boolean().refine((val) => val === true, {
    message: "Tick the box to agree to the Terms and Privacy Policy."
  }),
});

type Step1Values = z.infer<typeof step1Schema>;
type Step2Values = z.infer<typeof step2Schema>;
type Step3Values = z.infer<typeof step3Schema>;

const passwordRequirements = [
  { label: "8+ characters", test: (value: string) => value.length >= 8 },
  { label: "A number", test: (value: string) => /[0-9]/.test(value) },
  { label: "A symbol", test: (value: string) => /[^A-Za-z0-9]/.test(value) },
];

const EXPERIENCE_LABEL: Record<"Fresher" | "1-2 Year" | "3-5 Year" | "5+ Year", string> = {
  Fresher: "Fresher",
  "1-2 Year": "1–2 years",
  "3-5 Year": "3–5 years",
  "5+ Year": "5+ years",
};
const SUBMIT_STEPS = ["Checking your details", "Creating your account", "Sending your 6-digit code"];
const rupees = (digits: string) => `₹${Number(digits).toLocaleString("en-IN")}`;
const mobileShow = (d: string) => (d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : d);
const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/** Field names that were wrong and are now right ("fixed": they turn green). Same rule as FormUx. */
function useFixedFields(...errorSets: Parameters<typeof errorNames>[0][]) {
  const wrong = useRef(new Set<string>());
  const [fixed, setFixed] = useState<Record<string, true>>({});
  const key = errorSets.map((e) => errorNames(e).join("|")).join("#");
  useEffect(() => {
    const current = new Set(key.split(/[|#]/).filter(Boolean));
    setFixed((prev) => {
      const next = { ...prev };
      current.forEach((n) => delete next[n]);
      wrong.current.forEach((n) => {
        if (!current.has(n)) next[n] = true;
      });
      wrong.current = current;
      return Object.keys(next).length === Object.keys(prev).length && Object.keys(next).every((k) => k in prev) ? prev : next;
    });
  }, [key]);
  return fixed;
}

function formatFileSize(bytes: number) {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

export default function CandidateSignupForm() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [showPassword, setShowPassword] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [resumePreviewUrl, setResumePreviewUrl] = useState<string | null>(null);
  // The resume goes to storage and is checked by the server as soon as it is
  // picked (B6); the signup then claims that upload by its key (B7). It gets
  // the shared phased progress UI (BUG-002) but no crop — PDFs aren't images.
  const { upload: uploadFile, warningModal, isUploading: checkingResume } = useFileUpload("resume");
  const [resumePhase, setResumePhase] = useState<"uploading" | "checking" | "done" | null>(null);
  const [resumePercent, setResumePercent] = useState(0);
  const [uploadedResume, setUploadedResume] = useState<UploadedFile | null>(null);
  // The photo goes through the shared crop + compress + upload flow (B19,
  // D4; BUG-002): checked as soon as it's picked.
  const photoUpload = useImageUpload("photo", { round: true });
  const [uploadedPhoto, setUploadedPhoto] = useState<UploadedFile | null>(null);
  const checkingPhoto = photoUpload.isUploading;
  const human = useTurnstile();
  const [submitState, setSubmitState] = useState("idle");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [liveOpen, setLiveOpen] = useState(false);
  const [captured, setCaptured] = useState(false);
  const [shutter, setShutter] = useState<null | "start" | "closed" | "flash" | "open">(null);
  const [irisStyle, setIrisStyle] = useState<CSSProperties>({});
  const [submitStep, setSubmitStep] = useState(0);
  const [waitingUpload, setWaitingUpload] = useState(false);
  const viewRef = useRef<HTMLDivElement>(null);
  const stepEls = useRef<(HTMLElement | null)[]>([]);
  const [viewHeight, setViewHeight] = useState<number | null>(null);
  // What the submit reads after it has waited for an upload (state captured at click time would be stale).
  const latest = useRef<{ resume: UploadedFile | null; photo: UploadedFile | null; busy: boolean }>({ resume: null, photo: null, busy: false });

  usePageMeta("Candidate Signup — HireLens");

  // Cleanup object URL on unmount or preview changes
  useEffect(() => {
    return () => {
      if (resumePreviewUrl) {
        URL.revokeObjectURL(resumePreviewUrl);
      }
    };
  }, [resumePreviewUrl]);

  // Step 1 Form Hook
  const step1Form = useForm<Step1Values>({
    resolver: zodResolver(step1Schema),
    ...FORM_MODE,
    defaultValues: {
      firstName: "",
      fatherName: "",
      surname: "",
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


  // Step 2 Form Hook
  const step2Form = useForm<Step2Values>({
    resolver: zodResolver(step2Schema),
    ...FORM_MODE,
    defaultValues: {
      location: "",
      jobTitle: "",
      experienceLevel: "Fresher",
      skills: [],
    },
  });

  // Step 3 Form Hook
  const step3Form = useForm<Step3Values>({
    resolver: zodResolver(step3Schema),
    ...FORM_MODE,
    defaultValues: {
      profilePhoto: undefined,
      resume: undefined,
      linkedIn: "",
      portfolio: "",
      preferredLocation: "",
      expectedSalary: "",
      workPreference: "Remote",
      acceptTerms: false,
    },
  });

  // Signup data must never drop: a refresh restores step, typed values (never
  // the password) and the uploaded photo/resume's key+name — not the File
  // object itself (and so no thumbnail either), since that can't survive a
  // reload. A restored file is shown by name/icon and is still sent in the
  // final payload below.
  const wizardPersist = useWizardPersist(
    "hirelens-signup-candidate",
    step,
    [step1Form, step2Form, step3Form],
    {
      photo: uploadedPhoto ? { key: uploadedPhoto.key, name: uploadedPhoto.fileName } : null,
      resume: uploadedResume ? { key: uploadedResume.key, name: uploadedResume.fileName } : null,
    },
    (snapshot) => {
      const [s1, s2, s3] = snapshot.values;
      if (s1) step1Form.reset({ ...step1Form.getValues(), ...s1, password: "" }, { keepDefaultValues: true });
      if (s2) step2Form.reset({ ...step2Form.getValues(), ...s2 }, { keepDefaultValues: true });
      if (s3) {
        const rest = { ...(s3 as Record<string, unknown>) };
        delete rest.profilePhoto;
        delete rest.resume;
        step3Form.reset({ ...step3Form.getValues(), ...rest }, { keepDefaultValues: true });
      }
      if (snapshot.files.photo) {
        setUploadedPhoto({ key: snapshot.files.photo.key, fileName: snapshot.files.photo.name, sizeBytes: 0, warning: null });
      }
      if (snapshot.files.resume) {
        setUploadedResume({ key: snapshot.files.resume.key, fileName: snapshot.files.resume.name, sizeBytes: 0, warning: null });
      }
      if (snapshot.step >= 1 && snapshot.step <= 3) setStep(snapshot.step);
    }
  );

  const clearPhoto = () => {
    setPhotoPreview(null);
    setUploadedPhoto(null);
    photoUpload.reset();
    step3Form.setValue("profilePhoto", undefined, { shouldValidate: true });
    const input = document.getElementById("photo-upload") as HTMLInputElement | null;
    if (input) input.value = "";
  };

  // The photo: validated, then run through crop + compress + upload (BUG-002).
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const problem = photoProblem(file);
    if (problem) {
      clearPhoto();
      step3Form.setError("profilePhoto", { message: problem });
      return;
    }
    step3Form.setValue("profilePhoto", file, { shouldValidate: true });
    photoUpload.pick(file);
  };

  // The crop/compress/upload result lands here once "Use this crop" finishes.
  useEffect(() => {
    if (!photoUpload.result) return;
    setUploadedPhoto(photoUpload.result.uploaded);
    setPhotoPreview(photoUpload.result.thumbnailUrl);
  }, [photoUpload.result]);
  useEffect(() => {
    if (!photoUpload.error) return;
    clearPhoto();
    step3Form.setError("profilePhoto", { message: photoUpload.error });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoUpload.error]);

  // Handle local resume file preview/validation
  const clearResume = () => {
    if (resumePreviewUrl) URL.revokeObjectURL(resumePreviewUrl);
    setResumePreviewUrl(null);
    setUploadedResume(null);
    setResumePhase(null);
    setResumePercent(0);
    step3Form.setValue("resume", undefined, { shouldValidate: true });
    const resInput = document.getElementById("resume-upload") as HTMLInputElement | null;
    if (resInput) resInput.value = "";
  };

  const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateResume(file);
    if (!check.ok) {
      clearResume();
      step3Form.setError("resume", { message: check.error });
      return;
    }
    step3Form.setValue("resume", file, { shouldValidate: true });
    if (resumePreviewUrl) URL.revokeObjectURL(resumePreviewUrl);
    setResumePreviewUrl(URL.createObjectURL(file));
    // The server's checks: refused → why; doubtful → "upload anyway?".
    setResumePhase("uploading");
    setResumePercent(0);
    try {
      const uploaded = await uploadFile(file, (p) => {
        setResumePercent(p);
        if (p >= 99) setResumePhase("checking");
      });
      if (!uploaded) clearResume();
      else {
        setUploadedResume(uploaded);
        setResumePhase("done");
      }
    } catch (err) {
      const { message, action } = humanizeError(err);
      clearResume();
      step3Form.setError("resume", { message: `${message} ${action ?? ""}`.trim() });
    }
  };

  // Restrict mobile input characters to digits only
  const handleMobileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cleanVal = e.target.value.replace(/[^0-9]/g, "").slice(0, 10);
    step1Form.setValue("mobile", cleanVal, { shouldValidate: cleanVal.length === 0 || cleanVal.length === 10 });
  };

  // Fields that were wrong and are right now turn green.
  const fixedSets = useFixedFields(step1Form.formState.errors, step2Form.formState.errors, step3Form.formState.errors);

  // The step in view sets the height of the view (it animates); jsdom has no ResizeObserver.
  useEffect(() => {
    const el = stepEls.current[step];
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setViewHeight(el.offsetHeight + 8));
    ro.observe(el);
    return () => ro.disconnect();
  }, [step]);

  // Uploads still running, and what finished: read by the submit after it has waited.
  useEffect(() => {
    latest.current = {
      resume: uploadedResume,
      photo: uploadedPhoto,
      busy: checkingResume || checkingPhoto || resumePhase === "uploading" || resumePhase === "checking",
    };
  });

  /** A typed skill becomes a chip on Enter, and also when the person leaves the box. */
  const addSkill = (input: HTMLInputElement) => {
    const value = input.value.trim();
    const current = step2Form.getValues("skills") || [];
    if (value && !current.includes(value)) {
      step2Form.setValue("skills", [...current, value], { shouldValidate: true });
    }
    if (value) input.value = "";
  };

  /** A failed Continue / Create account: the error count (toast), the cursor on the first bad field, and its shake. */
  const onInvalid = (errors: Parameters<typeof reportInvalid>[0]) => {
    reportInvalid(errors);
    window.setTimeout(() => {
      const bad = document.querySelector<HTMLElement>('[aria-invalid="true"]')?.closest<HTMLElement>(".hl-field");
      if (!bad) return;
      bad.classList.remove("is-shake");
      void bad.offsetWidth;
      bad.classList.add("is-shake");
    }, 0);
  };

  /** The shutter on the live card: the iris closes (300 ms), a flash (70 ms), it opens (420 ms). None under reduced motion. */
  const playShutter = async () => {
    if (prefersReducedMotion()) return;
    const card = document.querySelector<HTMLElement>(".hl-lcard") ?? document.querySelector<HTMLElement>(".hl-signup-form");
    const r = card?.getBoundingClientRect();
    setIrisStyle({ ["--ix" as string]: `${r ? r.left + r.width / 2 : window.innerWidth / 2}px`, ["--iy" as string]: `${r ? r.top + r.height / 2 : window.innerHeight / 2}px` });
    setShutter("start");
    await sleep(30);
    setShutter("closed");
    await sleep(300);
    setShutter("flash");
    await sleep(70);
    setShutter("open");
    setCaptured(true);
    await sleep(420);
    setShutter(null);
  };

  // Submission handler
  const onFinalSubmit = async (values: Step3Values) => {
    setSubmitError(null);
    // "Create account" waits while a photo or the resume is still uploading, then goes on (up to 90 s).
    if (latest.current.busy) {
      setWaitingUpload(true);
      const t0 = Date.now();
      while (latest.current.busy && Date.now() - t0 < 90_000) await sleep(150);
      setWaitingUpload(false);
      // A refused upload clears itself and shows why: stop so the person sees it.
      if (step3Form.getFieldState("resume").error || step3Form.getFieldState("profilePhoto").error) return;
    }
    if (!human.ready) {
      setSubmitError(humanCheckMessage(human.status));
      return;
    }
    setSubmitState("submitting");
    setSubmitStep(1);
    const stepTimer = window.setTimeout(() => setSubmitStep(2), 1200);
    const shutterDone = playShutter();

    const step1 = step1Form.getValues();
    const step2 = step2Form.getValues();
    try {
      // Creates the candidate account, unverified, and emails a 6-digit
      // code; the account is usable once the code is entered.
      const [result] = await Promise.all([
        registerCandidate({
          firstName: step1.firstName,
          surname: step1.surname,
          email: step1.email,
          mobile: step1.mobile,
          password: step1.password,
          location: step2.location,
          jobTitle: step2.jobTitle,
          skills: step2.skills,
          linkedIn: values.linkedIn,
          portfolio: values.portfolio,
          resumeKey: latest.current.resume?.key ?? null,
          // The rest of what this wizard asks (B19, D4) — stored, never sent to the AI.
          ...wizardDetails({
            fatherName: step1.fatherName,
            experienceLabel: step2.experienceLevel,
            preferredLocation: values.preferredLocation,
            expectedSalary: values.expectedSalary,
            workPreferenceLabel: values.workPreference,
          }),
          photoKey: latest.current.photo?.key ?? null,
          turnstileToken: human.token,
        }),
        shutterDone,
      ]);
      setSubmitStep(3);
      holdSignupPassword(result.email, step1.password);
      wizardPersist.clear();
      navigate("/verify-email", {
        state: { email: result.email, reason: "signup-candidate", resendIn: result.resendIn },
      });
    } catch (err) {
      await shutterDone.catch(() => undefined);
      const { message, action } = humanizeError(err);
      setSubmitError(action ? `${message} ${action}` : message);
      setSubmitState("idle");
      setShutter(null);
      human.reset();
    } finally {
      window.clearTimeout(stepTimer);
    }
  };

  const s1 = step1Form.watch();
  const s2 = step2Form.watch();
  const s3 = step3Form.watch();
  const fullName = [s1.firstName, s1.surname].map((v) => v?.trim()).filter(Boolean).join(" ");
  const initials = (fullName || "?")
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const skillList = s2.skills ?? [];
  const salaryDigits = s3.expectedSalary ?? "";

  // Required things that are right so far: the lens focuses as this grows (0..1).
  const requiredDone = [
    s1.firstName?.trim() && isPersonName(s1.firstName),
    s1.surname?.trim() && isPersonName(s1.surname),
    /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s1.email ?? ""),
    /^[6-9]\d{9}$/.test(s1.mobile ?? ""),
    (s1.password ?? "").length >= 8 && /[0-9]/.test(s1.password ?? "") && /[^A-Za-z0-9]/.test(s1.password ?? ""),
    s2.location?.trim() && isPlace(s2.location),
    skillList.length > 0,
    s3.acceptTerms === true,
  ];
  const focusP = requiredDone.filter(Boolean).length / requiredDone.length;
  useLensFocus(focusP);
  // The card's own meter also counts the optional things people add.
  const strengthParts = [...requiredDone, !!s1.fatherName?.trim(), !!s2.jobTitle?.trim(), !!photoPreview || !!uploadedPhoto, !!uploadedResume || !!s3.resume, !!s3.linkedIn, !!s3.portfolio];
  const strength = Math.round((strengthParts.filter(Boolean).length / strengthParts.length) * 100);

  const steps = [
    { n: 1, label: "You" },
    { n: 2, label: "Experience" },
    { n: 3, label: "Profile" },
  ];

  const err1 = step1Form.formState.errors;
  const err2 = step2Form.formState.errors;
  const err3 = step3Form.formState.errors;
  const fixed = (name: string) => fixedSets[name] === true;

  const field = (name: string, bad: unknown) => `hl-field${bad ? " is-invalid" : ""}${fixed(name) ? " is-valid" : ""}`;
  const msg = (m?: string) => (m ? <p className="hl-msg" data-field-error>{m}</p> : null);

  const stepper = (
    <ol className="hl-stepper" aria-label={`Step ${step} of 3`}>
      {steps.map((st) => (
        <li key={st.n} className={step === st.n ? "is-now" : step > st.n ? "is-done" : undefined}>
          <span data-n={st.n}>{st.label}</span>
        </li>
      ))}
    </ol>
  );

  const submitting = submitState === "submitting";
  const headTitle = step === 1 ? "About you" : step === 2 ? "Your experience" : "Finish your profile";

  return (
    <NightPage role="candidate">
      <div className="hl-frame">
        <header className="hl-topbar">
          <Link to="/signup" className="hl-btn hl-btn--quiet">
            <ArrowLeftIcon size={20} aria-hidden />
            <span>All sign-up options</span>
          </Link>
          <span className="hl-topbar-aside">
            <span className="hl-long">Already on HireLens?</span>{" "}
            <Link to="/login" className="hl-link">
              Log in
            </Link>
          </span>
        </header>

        <main className="hl-signup">
          <NightGlass className="hl-signup-form hl-enter" aria-labelledby="hl-title">
            <div className="hl-wz-head">
              <p className="hl-eyebrow">Candidate signup</p>
              <h1 className="hl-title" id="hl-title">
                {headTitle}
              </h1>
              <p className="hl-lede">
                {step === 1
                  ? "Your name and the login you'll use. It takes about two minutes."
                  : step === 2
                    ? "Where you are and what you do, so jobs can find you."
                    : "A photo, your resume and what you're looking for. All optional except the terms."}
              </p>
            </div>
            {stepper}

            <div className="hl-wz-view" ref={viewRef} style={viewHeight ? { height: viewHeight } : undefined}>
              <div className="hl-wz-track" style={{ transform: `translateX(-${(step - 1) * 100}%)` }}>
                {/* ---------------- Step 1: You ---------------- */}
                <section className={`hl-wz-step${step === 1 ? " is-active" : ""}`} aria-hidden={step !== 1} inert={step !== 1} ref={(el) => void (stepEls.current[1] = el)}>
                  <>
                    <form noValidate onSubmit={step1Form.handleSubmit(() => setStep(2), onInvalid)} className="hl-stack">
                      <div className="hl-grid-2">
                        <div className={field("firstName", err1.firstName)}>
                          <label className="hl-label" htmlFor="c-first">
                            First name
                          </label>
                          <input id="c-first" autoComplete="given-name" placeholder="First name" className="hl-input" aria-invalid={err1.firstName ? true : undefined} {...step1Form.register("firstName")} />
                          {msg(err1.firstName?.message)}
                        </div>
                        <div className={field("fatherName", err1.fatherName)}>
                          <label className="hl-label" htmlFor="c-father">
                            Father's / middle name <span className="hl-opt">(optional)</span>
                          </label>
                          <input id="c-father" placeholder="Optional" className="hl-input" aria-invalid={err1.fatherName ? true : undefined} {...step1Form.register("fatherName")} />
                          {msg(err1.fatherName?.message)}
                        </div>
                      </div>
                      <div className={field("surname", err1.surname)}>
                        <label className="hl-label" htmlFor="c-surname">
                          Surname
                        </label>
                        <input id="c-surname" autoComplete="family-name" placeholder="Surname" className="hl-input" aria-invalid={err1.surname ? true : undefined} {...step1Form.register("surname")} />
                        {msg(err1.surname?.message)}
                      </div>
                      <div className={field("email", err1.email)} data-tick>
                        <label className="hl-label" htmlFor="c-email">
                          Email address
                        </label>
                        <div className="hl-control">
                          <Mail className="hl-ico" size={20} aria-hidden />
                          <input id="c-email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" className="hl-input" aria-invalid={err1.email ? true : undefined} {...step1Form.register("email")} />
                          <CheckIcon className="hl-valid-tick" size={20} aria-hidden />
                        </div>
                        {msg(err1.email?.message)}
                      </div>
                      <div className={field("mobile", err1.mobile)} data-tick>
                        <label className="hl-label" htmlFor="c-mobile">
                          Mobile number
                        </label>
                        <div className="hl-control">
                          <Phone className="hl-ico" size={20} aria-hidden />
                          <input
                            id="c-mobile"
                            name="mobile"
                            inputMode="numeric"
                            autoComplete="tel-national"
                            placeholder="9876543210"
                            className="hl-input"
                            aria-invalid={err1.mobile ? true : undefined}
                            value={s1.mobile ?? ""}
                            onChange={handleMobileChange}
                            onBlur={() => step1Form.trigger("mobile")}
                          />
                          <CheckIcon className="hl-valid-tick" size={20} aria-hidden />
                        </div>
                        {msg(err1.mobile?.message)}
                      </div>
                      <div className={field("password", err1.password)}>
                        <label className="hl-label" htmlFor="c-password">
                          Password
                        </label>
                        <div className="hl-control">
                          <Lock className="hl-ico" size={20} aria-hidden />
                          <input
                            id="c-password"
                            type={showPassword ? "text" : "password"}
                            autoComplete="new-password"
                            placeholder="At least 8 characters"
                            className="hl-input hl-input--end"
                            aria-invalid={err1.password ? true : undefined}
                            {...step1Form.register("password")}
                          />
                          <button type="button" className="hl-end-btn" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"} title={showPassword ? "Hide password" : "Show password"}>
                            {showPassword ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
                          </button>
                        </div>
                        <ul className="hl-checks" aria-label="Password rules">
                          {requirements.map((req) => (
                            <li key={req.label} className={req.valid ? "is-met" : undefined}>
                              <i aria-hidden>{req.valid ? <CheckIcon size={16} /> : null}</i>
                              <span>{req.label}</span>
                            </li>
                          ))}
                        </ul>
                        {msg(err1.password?.message)}
                      </div>
                      <div className="hl-wz-actions">
                        <button type="submit" className="hl-btn hl-btn--primary">
                          <span>Continue</span>
                          <ArrowRightIcon size={20} aria-hidden />
                        </button>
                      </div>
                    </form>
                  </>
                </section>

                {/* ---------------- Step 2: Experience ---------------- */}
                <section className={`hl-wz-step${step === 2 ? " is-active" : ""}`} aria-hidden={step !== 2} inert={step !== 2} ref={(el) => void (stepEls.current[2] = el)}>
                  <>
                    <form noValidate onSubmit={step2Form.handleSubmit(() => setStep(3), onInvalid)} className="hl-stack">
                      <div className={field("location", err2.location)}>
                        <label className="hl-label" htmlFor="c-location">
                          Current location
                        </label>
                        <div className="hl-control">
                          <MapPinIcon className="hl-ico" size={20} aria-hidden />
                          <input id="c-location" autoComplete="address-level2" placeholder="Pune, Maharashtra" className="hl-input" aria-invalid={err2.location ? true : undefined} {...step2Form.register("location")} />
                        </div>
                        {msg(err2.location?.message)}
                      </div>
                      <div className={field("jobTitle", err2.jobTitle)}>
                        <label className="hl-label" htmlFor="c-title">
                          Current job title <span className="hl-opt">(optional for freshers)</span>
                        </label>
                        <input id="c-title" placeholder="Frontend developer" className="hl-input" aria-invalid={err2.jobTitle ? true : undefined} {...step2Form.register("jobTitle")} />
                        {msg(err2.jobTitle?.message)}
                      </div>
                      <div className="hl-field">
                        <span className="hl-label" id="c-exp-label">
                          Experience level
                        </span>
                        <div className="hl-seg" role="radiogroup" aria-labelledby="c-exp-label">
                          {(["Fresher", "1-2 Year", "3-5 Year", "5+ Year"] as const).map((option) => (
                            <button key={option} type="button" role="radio" aria-checked={s2.experienceLevel === option} onClick={() => step2Form.setValue("experienceLevel", option, { shouldValidate: true })}>
                              {EXPERIENCE_LABEL[option]}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className={field("skills", err2.skills)}>
                        <div className="hl-field-top">
                          <label className="hl-label" htmlFor="c-skill">
                            Skills
                          </label>
                          <span className={`hl-counter${skillList.length > 20 ? " is-over" : ""}`}>{skillList.length} / 20</span>
                        </div>
                        <div className="hl-chips-box" onClick={() => document.getElementById("c-skill")?.focus()}>
                          {skillList.map((skill: string, index: number) => (
                            <span className="hl-chip" key={`${skill}-${index}`}>
                              {skill}
                              <button type="button" aria-label={`Remove ${skill}`} onClick={() => step2Form.setValue("skills", skillList.filter((_, idx: number) => idx !== index), { shouldValidate: true })}>
                                <XIcon size={16} aria-hidden />
                              </button>
                            </span>
                          ))}
                          <input
                            id="c-skill"
                            placeholder="Type a skill, then press Enter"
                            aria-invalid={err2.skills ? true : undefined}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault();
                                addSkill(event.currentTarget);
                              }
                            }}
                            // A skill typed but not added is added when the person leaves the box.
                            onBlur={(event) => addSkill(event.currentTarget)}
                          />
                        </div>
                        {msg(err2.skills?.message)}
                      </div>
                      <div className="hl-wz-actions">
                        <button type="button" className="hl-btn hl-btn--ghost" onClick={() => setStep(1)}>
                          <ArrowLeftIcon size={20} aria-hidden />
                          <span>Back</span>
                        </button>
                        <button type="submit" className="hl-btn hl-btn--primary">
                          <span>Continue</span>
                          <ArrowRightIcon size={20} aria-hidden />
                        </button>
                      </div>
                    </form>
                  </>
                </section>

                {/* ---------------- Step 3: Profile ---------------- */}
                <section className={`hl-wz-step${step === 3 ? " is-active" : ""}`} aria-hidden={step !== 3} inert={step !== 3} ref={(el) => void (stepEls.current[3] = el)}>
                  <>
                    <form noValidate onSubmit={step3Form.handleSubmit(onFinalSubmit, onInvalid)} className="hl-stack">
                      {/* Photo */}
                      <div className={field("profilePhoto", err3.profilePhoto)}>
                        <span className="hl-label">
                          Profile photo <span className="hl-opt">(optional)</span>
                        </span>
                        <div className={`hl-dropzone${photoPreview || uploadedPhoto ? " is-done" : ""}`} role="button" tabIndex={0} onClick={() => !photoPreview && !uploadedPhoto && document.getElementById("photo-upload")?.click()} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !photoPreview && !uploadedPhoto && (e.preventDefault(), document.getElementById("photo-upload")?.click())}>
                          <span className="hl-dropzone-ico">{photoPreview ? <img src={photoPreview} alt="Profile preview" /> : <User size={20} aria-hidden />}</span>
                          <span className="hl-dropzone-text">
                            <b>{s3.profilePhoto?.name ?? uploadedPhoto?.fileName ?? "Add a photo"}</b>
                            <span>PNG, JPG or WebP, under 1 MB</span>
                          </span>
                          <span className="hl-dropzone-end">
                            {photoPreview || uploadedPhoto ? (
                              <button type="button" className="hl-btn hl-btn--quiet" onClick={clearPhoto}>
                                Remove photo
                              </button>
                            ) : (
                              <span className="hl-link">Upload photo</span>
                            )}
                          </span>
                          <input id="photo-upload" className="hl-file-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={handlePhotoUpload} tabIndex={-1} />
                        </div>
                        {photoUpload.phase && <UploadProgress phase={photoUpload.phase} percent={photoUpload.percent} fileName={photoUpload.result?.uploaded.fileName ?? "photo"} thumbnailUrl={photoUpload.result?.thumbnailUrl} />}
                        {msg(err3.profilePhoto?.message)}
                      </div>

                      {/* Resume */}
                      <div className={field("resume", err3.resume)}>
                        <span className="hl-label">
                          Resume <span className="hl-opt">(optional)</span>
                        </span>
                        <div className={`hl-dropzone${s3.resume || uploadedResume ? " is-done" : ""}`} role="button" tabIndex={0} onClick={() => !s3.resume && !uploadedResume && document.getElementById("resume-upload")?.click()} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !s3.resume && !uploadedResume && (e.preventDefault(), document.getElementById("resume-upload")?.click())}>
                          <span className="hl-dropzone-ico">
                            <FileText size={20} aria-hidden />
                          </span>
                          <span className="hl-dropzone-text">
                            <b>{s3.resume?.name ?? uploadedResume?.fileName ?? "Upload your resume"}</b>
                            <span>{s3.resume ? formatFileSize(s3.resume.size || 0) : "PDF, up to 5 MB"}</span>
                          </span>
                          <input id="resume-upload" className="hl-file-input" type="file" accept={RESUME_ACCEPT} onChange={(e) => void handleResumeUpload(e)} tabIndex={-1} />
                          {resumePhase && <UploadProgress phase={resumePhase} percent={resumePercent} fileName={s3.resume?.name ?? "resume"} />}
                        </div>
                        {msg(err3.resume?.message)}
                        {!err3.resume && <SignupResumeScore file={s3.resume} />}
                        {(s3.resume || uploadedResume) && !err3.resume && (
                          <div className="hl-row-links" style={{ justifyContent: "flex-start", gap: "var(--space-4)" }}>
                            {resumePreviewUrl && (
                              <>
                                <a href={resumePreviewUrl} target="_blank" rel="noreferrer" className="hl-link">
                                  Preview
                                </a>
                                <a href={resumePreviewUrl} download={s3.resume?.name} className="hl-link">
                                  Download
                                </a>
                              </>
                            )}
                            <button type="button" className="hl-link hl-link--quiet" onClick={clearResume}>
                              Remove
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="hl-grid-2">
                        <div className={field("linkedIn", err3.linkedIn)}>
                          <label className="hl-label" htmlFor="c-linkedin">
                            LinkedIn <span className="hl-opt">(optional)</span>
                          </label>
                          <div className="hl-control">
                            <LinkIcon className="hl-ico" size={20} aria-hidden />
                            <input id="c-linkedin" placeholder="linkedin.com/in/your-name" className="hl-input" aria-invalid={err3.linkedIn ? true : undefined} {...step3Form.register("linkedIn")} />
                          </div>
                          {msg(err3.linkedIn?.message)}
                        </div>
                        <div className={field("portfolio", err3.portfolio)}>
                          <label className="hl-label" htmlFor="c-portfolio">
                            Portfolio or GitHub <span className="hl-opt">(optional)</span>
                          </label>
                          <div className="hl-control">
                            <LinkIcon className="hl-ico" size={20} aria-hidden />
                            <input id="c-portfolio" placeholder="github.com/your-name" className="hl-input" aria-invalid={err3.portfolio ? true : undefined} {...step3Form.register("portfolio")} />
                          </div>
                          {msg(err3.portfolio?.message)}
                        </div>
                      </div>

                      <div className="hl-grid-2">
                        <div className={field("preferredLocation", err3.preferredLocation)}>
                          <label className="hl-label" htmlFor="c-preferred">
                            Preferred job location <span className="hl-opt">(optional)</span>
                          </label>
                          <input id="c-preferred" placeholder="Remote or a city" className="hl-input" aria-invalid={err3.preferredLocation ? true : undefined} {...step3Form.register("preferredLocation")} />
                          {msg(err3.preferredLocation?.message)}
                        </div>
                        <div className={field("expectedSalary", err3.expectedSalary)}>
                          <label className="hl-label" htmlFor="c-salary">
                            Expected salary (₹/year) <span className="hl-opt">(optional)</span>
                          </label>
                          <input
                            id="c-salary"
                            inputMode="numeric"
                            placeholder="600000"
                            className="hl-input"
                            aria-invalid={err3.expectedSalary ? true : undefined}
                            {...step3Form.register("expectedSalary")}
                            onChange={(e) => step3Form.setValue("expectedSalary", e.target.value.replace(/[^0-9]/g, "").slice(0, 8), { shouldValidate: false })}
                            onBlur={() => step3Form.trigger("expectedSalary")}
                          />
                          {salaryDigits ? <p className="hl-hint">{rupees(salaryDigits)} a year</p> : null}
                          {msg(err3.expectedSalary?.message)}
                        </div>
                      </div>

                      <div className="hl-field">
                        <span className="hl-label" id="c-work-label">
                          Work preference
                        </span>
                        <div className="hl-seg" role="radiogroup" aria-labelledby="c-work-label">
                          {(["Remote", "Hybrid", "Onsite"] as const).map((option) => (
                            <button key={option} type="button" role="radio" aria-checked={s3.workPreference === option} onClick={() => step3Form.setValue("workPreference", option, { shouldValidate: true })}>
                              {option}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className={field("acceptTerms", err3.acceptTerms)}>
                        <label className="hl-tick" htmlFor="c-terms">
                          <input id="c-terms" type="checkbox" aria-invalid={err3.acceptTerms ? true : undefined} {...step3Form.register("acceptTerms")} />
                          <span className="hl-box">
                            <CheckIcon size={16} aria-hidden />
                          </span>
                          <span>
                            I agree to the{" "}
                            <Link to="/terms" target="_blank" className="hl-link">
                              Terms
                            </Link>{" "}
                            and{" "}
                            <Link to="/privacy" target="_blank" className="hl-link">
                              Privacy Policy
                            </Link>
                            .
                          </span>
                        </label>
                        {msg(err3.acceptTerms?.message)}
                      </div>

                      {human.widget}

                      {submitError && (
                        <NightNote
                          kind="bad"
                          title={submitError}
                          role="alert"
                          actions={
                            <Link to="/login" className="hl-link">
                              Log in
                            </Link>
                          }
                        />
                      )}

                      <div className="hl-wz-actions">
                        <button type="button" className="hl-btn hl-btn--ghost" onClick={() => setStep(2)}>
                          <ArrowLeftIcon size={20} aria-hidden />
                          <span>Back</span>
                        </button>
                        <button type="submit" aria-disabled={submitting || undefined} className={`hl-btn hl-btn--primary${submitting ? " is-loading" : ""}`}>
                          {submitting ? <span className="hl-spinner" aria-hidden /> : null}
                          <span>{submitting ? "Creating…" : waitingUpload ? "Waiting for your upload…" : "Create account"}</span>
                        </button>
                      </div>
                    </form>
                  </>
                </section>
              </div>
            </div>

            <div className="hl-signup-foot">
              <span>
                Already on HireLens?{" "}
                <Link to="/login" className="hl-link">
                  Log in
                </Link>
              </span>
              <span>Step {step} of 3</span>
            </div>
          </NightGlass>

          {/* The live profile card: it builds itself as you type (a strip on phones) */}
          <aside className={`hl-live${liveOpen ? " is-open" : ""}`} aria-label="Your profile, as it builds">
            <NightGlass className="hl-lstrip-box" as="section">
              <button type="button" className="hl-lstrip" onClick={() => setLiveOpen((v) => !v)} aria-expanded={liveOpen}>
                <span className="hl-lcard-av">{photoPreview ? <img src={photoPreview} alt="" /> : initials}</span>
                <span className="hl-lstrip-text">
                  <b>{fullName || "Your profile"}</b>
                  <span>{s2.jobTitle?.trim() || "Fills in as you type"}</span>
                </span>
                <span className="hl-lstrip-pct">{strength}%</span>
              </button>
            </NightGlass>
            <div className="hl-live-stage">
              <NightGlass className={`hl-lcard${captured ? " is-captured" : ""}`}>
                <div className="hl-lcard-top">
                  <span className="hl-lcard-av">{photoPreview ? <img src={photoPreview} alt="" /> : initials}</span>
                  <div className="hl-lcard-name">
                    <b>{fullName || <span className="hl-ghost" style={{ width: "9ch" }} />}</b>
                    <span>{[s2.jobTitle?.trim(), EXPERIENCE_LABEL[s2.experienceLevel ?? "Fresher"]].filter(Boolean).join(" · ")}</span>
                  </div>
                </div>
                <div className="hl-lcard-rows">
                  <div className="hl-lcard-row">
                    <MapPinIcon size={20} aria-hidden />
                    {s2.location?.trim() || <span className="hl-ghost" style={{ width: "12ch" }} />}
                  </div>
                  <div className="hl-lcard-row">
                    <Mail size={20} aria-hidden />
                    {s1.email?.trim() || <span className="hl-ghost" style={{ width: "16ch" }} />}
                  </div>
                  {s1.mobile ? (
                    <div className="hl-lcard-row">
                      <Phone size={20} aria-hidden />
                      {mobileShow(s1.mobile)}
                    </div>
                  ) : null}
                </div>
                <div className="hl-lcard-chips">
                  {skillList.slice(0, 8).map((skill: string) => (
                    <span className="hl-chip" key={skill}>
                      {skill}
                    </span>
                  ))}
                  {skillList.length > 8 ? <span className="hl-chip">+{skillList.length - 8}</span> : null}
                </div>
              </NightGlass>
            </div>
            <div className="hl-live-caption">
              <div className="hl-meter">
                <span>Profile strength</span>
                <span className="hl-bar">
                  <i style={{ width: `${strength}%` }} />
                </span>
                <b>{strength}%</b>
              </div>
              <span>The sky sharpens as you fill in the form.</span>
            </div>
          </aside>
        </main>
      </div>

      {/* The shutter, then the named steps while the account is created */}
      {shutter ? (
        <>
          <div className={`hl-iris${shutter === "closed" || shutter === "flash" ? " is-closed" : shutter === "open" ? " is-opening" : ""}`} style={irisStyle} aria-hidden="true">
            <div className="hl-iris-hole" />
          </div>
          {shutter === "flash" ? <div className="hl-flash is-on" aria-hidden="true" /> : null}
        </>
      ) : null}
      {submitting && !shutter ? (
        <div className="hl-veil" role="status" aria-live="polite">
          <NightGlass className="hl-veil-card">
            <div>
              <h2 className="hl-veil-title">Creating your account</h2>
              <p className="hl-veil-sub">We're sending a 6-digit code to {s1.email}.</p>
            </div>
            <ol className="hl-steps">
              {SUBMIT_STEPS.map((label, i) => (
                <li key={label} className={i < submitStep ? "is-done" : i === submitStep ? "is-now" : undefined}>
                  <span className="hl-sdot" aria-hidden>
                    {i < submitStep ? <CheckIcon size={16} /> : null}
                  </span>
                  <span>{label}</span>
                </li>
              ))}
            </ol>
            <div className="hl-bar">
              <i style={{ width: `${Math.round(((submitStep + 0.5) / SUBMIT_STEPS.length) * 100)}%` }} />
            </div>
          </NightGlass>
        </div>
      ) : null}
      {warningModal}
      {photoUpload.warningModal}
      {photoUpload.cropModal}
    </NightPage>
  );
}
