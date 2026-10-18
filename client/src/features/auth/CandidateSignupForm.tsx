import { useState, useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { Eye, EyeOff, Mail, Lock, Phone, User, FileText } from "lucide-react";
import { SignupResumeScore } from "../ai/SignupResumeScore";
import { RESUME_ACCEPT, registerCandidate, validateResume, type UploadedFile } from "../../lib/api";
import { useFileUpload } from "../upload/useFileUpload";
import { useImageUpload } from "../upload/useImageUpload";
import { UploadProgress } from "../upload/UploadProgress";
import { humanizeError } from "../../components/ui/humanizeError";
import { PERSON_NAME_MESSAGE, isPersonName } from "@shared/validation/names";
import { MAX_EXPECTED_SALARY } from "@shared/types";
import { photoProblem } from "@shared/validation/upload";
import { humanCheckMessage, useTurnstile } from "./Turnstile";
import { holdSignupPassword } from "./signupPassword";
import { jumpToFirstError, useWizardPersist, wizardDetails } from "./signup/signupHelpers";
import { SubmittingOverlay } from "./signup/SignupKit";

import { usePageMeta } from "../../hooks/usePageMeta";
// Form schemas
const step1Schema = z.object({
  // Real names: letters in any language plus apostrophes, hyphens and dots
  // (D'Souza, Anne-Marie, José) — lib/validation/names.ts.
  firstName: z.string()
    .min(1, "First name is required.")
    .refine(isPersonName, PERSON_NAME_MESSAGE),
  fatherName: z.string()
    .optional()
    .refine((val) => !val || isPersonName(val), {
      message: PERSON_NAME_MESSAGE
    }),
  surname: z.string()
    .min(1, "Surname is required.")
    .refine(isPersonName, PERSON_NAME_MESSAGE),
  email: z.string().min(1, "Email address is required.").email("Enter a valid email address."),
  mobile: z.string()
    .regex(/^[6-9]\d{9}$/, "Must be a 10-digit number starting with 6, 7, 8, or 9."),
  password: z.string()
    .min(8, "Password must be at least 8 characters.")
    .refine((val) => /[0-9]/.test(val), "Password must contain at least one number.")
    .refine((val) => /[^A-Za-z0-9]/.test(val), "Password must contain at least one symbol."),
});

const step2Schema = z.object({
  location: z.string().min(1, "Current location is required."),
  jobTitle: z.string().optional(),
  experienceLevel: z.enum(["Fresher", "1-2 Year", "3-5 Year", "5+ Year"]),
  skills: z.array(z.string()).min(1, "Add at least one skill."),
});

const step3Schema = z.object({
  profilePhoto: z.instanceof(File).optional(),
  resume: z.instanceof(File)
    .optional()
    .refine((file) => !file || validateResume(file).ok, {
      message: "Upload your resume as a PDF of up to 5 MB."
    }),
  linkedIn: z.string().regex(/^https?:\/\/\S+$/i, "Enter a full URL, starting with https://").optional().or(z.literal("")),
  portfolio: z.string().regex(/^https?:\/\/\S+$/i, "Enter a full URL, starting with https://").optional().or(z.literal("")),
  preferredLocation: z.string().max(120, "That location looks too long.").optional(),
  // Whole rupees a year (B19, D4): digits only (Rule 19), up to one crore.
  expectedSalary: z
    .string()
    .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) <= MAX_EXPECTED_SALARY), "Enter whole rupees a year, up to ₹1,00,00,000.")
    .optional(),
  workPreference: z.enum(["Remote", "Hybrid", "Onsite"]),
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
  const [submitMessage, setSubmitMessage] = useState("Creating your account…");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);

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
    mode: "onTouched",
    reValidateMode: "onChange",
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
    mode: "onTouched",
    reValidateMode: "onChange",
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
    mode: "onTouched",
    reValidateMode: "onChange",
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
  // object itself, since that can't survive a reload.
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

  // Submission handler
  const onFinalSubmit = async (values: Step3Values) => {
    setSubmitError(null);
    if (checkingPhoto) {
      setSubmitError("Your photo is still uploading — wait a moment, then register.");
      return;
    }
    if (checkingResume) {
      setSubmitError("Your resume is still uploading — wait a moment, then register.");
      return;
    }
    if (!human.ready) {
      setSubmitError(humanCheckMessage(human.status));
      return;
    }
    setSubmitState("submitting");
    setSubmitMessage("Creating your account…");

    const timer = window.setTimeout(() => {
      setSubmitMessage("Setting up your profile…");
    }, 1000);

    const step1 = step1Form.getValues();
    const step2 = step2Form.getValues();
    try {
      // Creates the candidate account, unverified, and emails a 6-digit
      // code; the account is usable once the code is entered.
      const result = await registerCandidate({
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
        resumeKey: uploadedResume?.key ?? null,
        // The rest of what this wizard asks (B19, D4) — stored, never sent to the AI.
        ...wizardDetails({
          fatherName: step1.fatherName,
          experienceLabel: step2.experienceLevel,
          preferredLocation: values.preferredLocation,
          expectedSalary: values.expectedSalary,
          workPreferenceLabel: values.workPreference,
        }),
        photoKey: uploadedPhoto?.key ?? null,
        turnstileToken: human.token,
      });
      holdSignupPassword(result.email, step1.password);
      wizardPersist.clear();
      navigate("/verify-email", {
        state: { email: result.email, reason: "signup-candidate", resendIn: result.resendIn },
      });
    } catch (err) {
      const { message, action } = humanizeError(err);
      setSubmitError(action ? `${message} ${action}` : message);
      setSubmitState("idle");
      human.reset();
    } finally {
      clearTimeout(timer);
    }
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
            src="/photoes/logo.webp" 
            width={1200}
            height={310}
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
                Step 1: Personal & Login
              </h2>
              
              <form noValidate onSubmit={step1Form.handleSubmit(() => setStep(2), jumpToFirstError)} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                    <span>First Name</span>
                    <input
                      {...step1Form.register("firstName")}
                      className="w-full rounded-2xl border bg-slate-950/50 border-white/10 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                    />
                    {step1Form.formState.errors.firstName && (
                      <span data-field-error className="text-[10px] text-rose-500 font-mono mt-0.5">{step1Form.formState.errors.firstName.message}</span>
                    )}
                  </label>
                  
                  <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                    <span>Father's/Middle Name</span>
                    <input
                      {...step1Form.register("fatherName")}
                      className="w-full rounded-2xl border bg-slate-950/50 border-white/10 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                    />
                    {step1Form.formState.errors.fatherName && (
                      <span data-field-error className="text-[10px] text-rose-500 font-mono mt-0.5">{step1Form.formState.errors.fatherName.message}</span>
                    )}
                  </label>
                </div>

                <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>Surname</span>
                  <input
                    {...step1Form.register("surname")}
                    className="w-full rounded-2xl border bg-slate-950/50 border-white/10 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                  />
                  {step1Form.formState.errors.surname && (
                    <span data-field-error className="text-[10px] text-rose-500 font-mono mt-0.5">{step1Form.formState.errors.surname.message}</span>
                  )}
                </label>

                <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>Email Address</span>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">
                      <Mail className="w-4 h-4" />
                    </span>
                    <input
                      {...step1Form.register("email")}
                      placeholder="hello@hirelens.com"
                      className="w-full rounded-2xl border bg-slate-950/50 border-white/10 pl-11 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                    />
                  </div>
                  {step1Form.formState.errors.email && (
                    <span data-field-error className="text-[10px] text-rose-500 font-mono mt-0.5">{step1Form.formState.errors.email.message}</span>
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
                      onBlur={() => step1Form.trigger("mobile")}
                      placeholder="9876543210"
                      className="w-full rounded-2xl border bg-slate-950/50 border-white/10 pl-11 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                    />
                  </div>
                  {step1Form.formState.errors.mobile && (
                    <span data-field-error className="text-[10px] text-rose-500 font-mono mt-0.5">{step1Form.formState.errors.mobile.message}</span>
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
                  {step1Form.formState.errors.password && (
                    <span data-field-error className="text-[10px] text-rose-500 font-mono mt-0.5">{step1Form.formState.errors.password.message}</span>
                  )}
                </div>

                {/* Submit Action */}
                <button
                  type="submit"
                  className="w-full mt-6 rounded-2xl py-3 px-6 text-xs font-bold uppercase tracking-widest text-white transition-all duration-300 cursor-pointer bg-blue-700 hover:bg-blue-600 shadow-[0_4px_18px_rgba(29,78,216,0.35)] active:scale-[0.98]"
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

          {/* Card 2: Experience & Skills */}
          <div 
            className={`w-[440px] max-w-[88vw] mx-3 shrink-0 rounded-[32px] border p-8 sm:p-10 flex flex-col justify-between shadow-[0_25px_60px_rgba(0,0,0,0.45)] min-h-[580px] transition-all duration-500 ${
              step === 2
                ? "border-white/15 bg-slate-900/80 backdrop-blur-[24px] opacity-100 blur-0 scale-100 pointer-events-auto"
                : "border-white/5 bg-slate-950/40 backdrop-blur-[4px] opacity-20 blur-[2.5px] scale-95 pointer-events-none"
            }`}
          >
            <div>
              <h2 className="text-xl font-bold tracking-tight text-white mb-6">
                Step 2: Experience & Skills
              </h2>

              <form noValidate onSubmit={step2Form.handleSubmit(() => setStep(3), jumpToFirstError)} className="space-y-5">
                <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>Current Location</span>
                  <input
                    {...step2Form.register("location")}
                    className="w-full rounded-2xl border bg-slate-950/50 border-white/10 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                  />
                  {step2Form.formState.errors.location && (
                    <span data-field-error className="text-[10px] text-rose-500 font-mono mt-0.5">{step2Form.formState.errors.location.message}</span>
                  )}
                </label>

                <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>Current Job Title <span className="text-[10px] text-slate-500">(optional for freshers)</span></span>
                  <input
                    {...step2Form.register("jobTitle")}
                    className="w-full rounded-2xl border bg-slate-950/50 border-white/10 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                  />
                </label>

                {/* Experience Level Segmented Selector */}
                <div className="space-y-2 text-xs font-semibold flex flex-col">
                  <span className="text-slate-300">Experience Level</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(["Fresher", "1-2 Year", "3-5 Year", "5+ Year"] as const).map((option) => {
                      const active = step2Form.watch("experienceLevel") === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => step2Form.setValue("experienceLevel", option, { shouldValidate: true })}
                          className={`rounded-2xl border px-3 py-2.5 text-center text-xs font-semibold transition-all duration-300 cursor-pointer ${
                            active
                              ? "border-blue-500 bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold shadow-[0_4px_12px_rgba(37,99,235,0.2)]"
                              : "border-white/10 bg-slate-950/50 text-slate-400 hover:border-white/20 hover:text-white"
                          }`}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Dynamic Skills Entry */}
                <div className="space-y-2 text-xs font-semibold flex flex-col">
                  <span className="text-slate-300">Skills</span>
                  
                  <input
                    placeholder="Type skill and press enter"
                    className="w-full rounded-2xl border-2 border-blue-500 bg-slate-950/50 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:ring-4 focus:ring-blue-500/10 transition outline-none"
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        const value = (event.currentTarget as HTMLInputElement).value.trim();
                        const currentSkills = step2Form.getValues("skills") || [];
                        if (value && !currentSkills.includes(value)) {
                          step2Form.setValue("skills", [...currentSkills, value], { shouldValidate: true });
                          (event.currentTarget as HTMLInputElement).value = "";
                        }
                      }
                    }}
                    onBlur={(event) => {
                      const value = event.currentTarget.value.trim();
                      const currentSkills = step2Form.getValues("skills") || [];
                      if (value && !currentSkills.includes(value)) {
                        step2Form.setValue("skills", [...currentSkills, value], { shouldValidate: true });
                        event.currentTarget.value = "";
                      }
                    }}
                  />
                  {step2Form.formState.errors.skills && (
                    <span data-field-error className="text-[10px] text-rose-500 font-mono mt-0.5">{step2Form.formState.errors.skills.message}</span>
                  )}

                  {/* Skills Pills Box */}
                  <div className="flex flex-wrap gap-1.5 mt-2 max-h-[85px] overflow-y-auto">
                    {(step2Form.watch("skills") || []).map((skill: string, index: number) => (
                      <div
                        key={`${skill}-${index}`}
                        className="rounded-full bg-slate-800 text-slate-300 border border-white/5 pl-3 pr-2 py-0.5 text-xs font-medium flex items-center gap-1.5"
                      >
                        <span>{skill}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const nextSkills = step2Form.watch("skills").filter((_, idx: number) => idx !== index);
                            step2Form.setValue("skills", nextSkills, { shouldValidate: true });
                          }}
                          className="w-4 h-4 rounded-full bg-slate-900 hover:bg-slate-700 text-slate-400 hover:text-white transition flex items-center justify-center font-bold text-[9px] cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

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
                    className="rounded-2xl px-6 py-2.5 text-xs font-bold uppercase tracking-widest text-white transition-all duration-300 cursor-pointer bg-blue-700 hover:bg-blue-600 shadow-[0_4px_18px_rgba(29,78,216,0.35)] active:scale-[0.98]"
                  >
                    Continue
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Card 3: Profile & Preferences */}
          <div 
            className={`w-[440px] max-w-[88vw] mx-3 shrink-0 rounded-[32px] border p-8 sm:p-10 flex flex-col justify-between shadow-[0_25px_60px_rgba(0,0,0,0.45)] min-h-[580px] transition-all duration-500 ${
              step === 3
                ? "border-white/15 bg-slate-900/80 backdrop-blur-[24px] opacity-100 blur-0 scale-100 pointer-events-auto"
                : "border-white/5 bg-slate-950/40 backdrop-blur-[4px] opacity-20 blur-[2.5px] scale-95 pointer-events-none"
            }`}
          >
            <div>
              <h2 className="text-xl font-bold tracking-tight text-white mb-5">
                Step 3: Profile & Preferences
              </h2>

              <form noValidate onSubmit={step3Form.handleSubmit(onFinalSubmit, jumpToFirstError)} className="space-y-4">
                
                {/* Media Row: Avatar Preview + Upload and Remove Triggers */}
                <div className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>Profile Photo</span>
                  <div className="flex items-center gap-4 bg-slate-950/40 p-3 rounded-2xl border border-white/5 w-full">
                    <div className="w-14 h-14 rounded-full overflow-hidden bg-slate-800 border border-white/10 flex items-center justify-center shrink-0 shadow-inner">
                      {photoPreview ? (
                        <img src={photoPreview} alt="Profile Preview" className="w-full h-full object-cover" />
                      ) : (
                        <User className="w-6 h-6 text-slate-500" />
                      )}
                    </div>
                    <div className="flex flex-col items-start gap-1">
                      <input
                        id="photo-upload"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={handlePhotoUpload}
                      />
                      {!photoPreview && !uploadedPhoto ? (
                        <button
                          type="button"
                          onClick={() => document.getElementById("photo-upload")?.click()}
                          className="text-xs font-bold text-slate-400 hover:text-white transition-colors bg-transparent border-none p-0 cursor-pointer"
                        >
                          (+) Upload Photo (Optional)
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={clearPhoto}
                          className="text-xs font-bold text-rose-500 hover:text-rose-400 transition-colors bg-transparent border-none p-0 cursor-pointer"
                        >
                          Remove Photo
                        </button>
                      )}
                      {(step3Form.watch("profilePhoto") || uploadedPhoto) && !photoUpload.phase && (
                        <span className="text-[10px] text-emerald-400 font-mono truncate max-w-[200px]">
                          {step3Form.watch("profilePhoto")?.name ?? uploadedPhoto?.fileName}
                        </span>
                      )}
                    </div>
                  </div>
                  {photoUpload.phase && (
                    <UploadProgress
                      phase={photoUpload.phase}
                      percent={photoUpload.percent}
                      fileName={photoUpload.result?.uploaded.fileName ?? "photo"}
                      thumbnailUrl={photoUpload.result?.thumbnailUrl}
                      className="flex flex-col gap-1 [&_span]:text-slate-400"
                    />
                  )}
                  {step3Form.formState.errors.profilePhoto && (
                    <span data-field-error className="text-[10px] text-rose-500 font-mono mt-0.5">
                      {step3Form.formState.errors.profilePhoto.message}
                    </span>
                  )}
                </div>

                {/* Resume upload box */}
                <div className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                  <span>Resume Upload</span>
                  <div
                    onClick={() => {
                      if (!step3Form.watch("resume") && !uploadedResume) {
                        document.getElementById("resume-upload")?.click();
                      }
                    }}
                    className={`w-full rounded-2xl border border-dashed border-white/10 bg-slate-950/40 p-4 text-center transition-colors flex flex-col items-center justify-center ${
                      !step3Form.watch("resume") && !uploadedResume ? "cursor-pointer hover:border-blue-500/50" : ""
                    }`}
                  >
                    <input
                      id="resume-upload"
                      type="file"
                      accept={RESUME_ACCEPT}
                      className="hidden"
                      onChange={(e) => void handleResumeUpload(e)}
                    />
                    <FileText className="w-7 h-7 text-slate-500 mb-1" />
                    <span className="text-[11px] text-slate-300 font-medium">
                      {step3Form.watch("resume")?.name ?? uploadedResume?.fileName ?? "Upload Resume (Optional) — PDF, up to 5 MB"}
                    </span>
                    {resumePhase && (
                      <UploadProgress
                        phase={resumePhase}
                        percent={resumePercent}
                        fileName={step3Form.watch("resume")?.name ?? "resume"}
                        className="mt-1 w-full flex flex-col gap-1 [&_span]:text-slate-400"
                      />
                    )}
                    {step3Form.watch("resume") && (
                      <span className="text-[9px] text-slate-500 font-mono mt-0.5">
                        {formatFileSize(step3Form.watch("resume")?.size || 0)}
                      </span>
                    )}
                  </div>
                  {step3Form.formState.errors.resume && (
                    <span data-field-error className="text-[10px] text-rose-500 font-mono mt-0.5 block">{step3Form.formState.errors.resume.message}</span>
                  )}
                  {!step3Form.formState.errors.resume && (
                    <SignupResumeScore file={step3Form.watch("resume")} />
                  )}
                  {(step3Form.watch("resume") || uploadedResume) && !step3Form.formState.errors.resume && (
                    <div className="flex gap-4 mt-2 justify-center select-none">
                      {resumePreviewUrl && (
                        <>
                          <a
                            href={resumePreviewUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs font-bold text-cyan-400 hover:text-cyan-300 hover:underline transition cursor-pointer"
                          >
                            Preview
                          </a>
                          <a
                            href={resumePreviewUrl}
                            download={step3Form.watch("resume")?.name}
                            className="text-xs font-bold text-cyan-400 hover:text-cyan-300 hover:underline transition cursor-pointer"
                          >
                            Download
                          </a>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={clearResume}
                        className="text-xs font-bold text-rose-500 hover:text-rose-450 transition cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>

                {/* URL Links */}
                <div className="grid gap-3 sm:grid-cols-2">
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
                      <span data-field-error className="text-[10px] text-rose-500 font-mono mt-0.5">{step3Form.formState.errors.linkedIn.message}</span>
                    )}
                  </label>

                  <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                    <span>Portfolio/GitHub URL</span>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2">
                        <svg className="h-4.5 w-4.5 text-slate-400" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" />
                        </svg>
                      </span>
                      <input
                        {...step3Form.register("portfolio")}
                        placeholder="https://github.com/..."
                        className="w-full rounded-2xl border bg-slate-950/50 border-white/10 pl-10 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                      />
                    </div>
                    {step3Form.formState.errors.portfolio && (
                      <span data-field-error className="text-[10px] text-rose-500 font-mono mt-0.5">{step3Form.formState.errors.portfolio.message}</span>
                    )}
                  </label>
                </div>

                {/* Pref Location & Expected Salary */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                    <span className="min-h-[2rem] sm:min-h-[2rem] leading-tight flex items-end">Preferred Job Location</span>
                    <input
                      {...step3Form.register("preferredLocation")}
                      className="w-full rounded-2xl border bg-slate-950/50 border-white/10 px-4 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                    />
                  </label>

                  <label className="space-y-1.5 text-xs font-semibold flex flex-col text-slate-300">
                    <span className="min-h-[2rem] sm:min-h-[2rem] leading-tight flex items-end">Expected Salary (₹ per year)</span>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-semibold text-sm">
                        ₹
                      </span>
                      <input
                        {...step3Form.register("expectedSalary")}
                        inputMode="numeric"
                        onChange={(e) =>
                          step3Form.setValue("expectedSalary", e.target.value.replace(/[^0-9]/g, "").slice(0, 8), { shouldValidate: false })
                        }
                        onBlur={() => step3Form.trigger("expectedSalary")}
                        className="w-full rounded-2xl border bg-slate-950/50 border-white/10 pl-9 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10 transition outline-none"
                      />
                    </div>
                  </label>
                </div>

                {/* Work Preference Horizontal Segmented control */}
                <div className="space-y-2 text-xs font-semibold flex flex-col">
                  <span className="text-slate-300">Work Preference</span>
                  <div className="grid grid-cols-3 gap-2">
                    {(["Remote", "Hybrid", "Onsite"] as const).map((option) => {
                      const active = step3Form.watch("workPreference") === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => step3Form.setValue("workPreference", option, { shouldValidate: true })}
                          className={`rounded-2xl border px-3 py-2 text-center text-xs font-semibold transition-all duration-300 cursor-pointer ${
                            active
                              ? "border-cyan-600 bg-gradient-to-r from-blue-700 to-cyan-700 text-white font-bold shadow-md"
                              : "border-white/10 bg-slate-950/50 text-slate-400 hover:border-white/20 hover:text-white"
                          }`}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Terms agreement checkbox */}
                <div className="space-y-1">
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
                    <p data-field-error className="text-[10px] text-rose-500 font-mono mt-0.5">{step3Form.formState.errors.acceptTerms.message}</p>
                  )}
                </div>

                {human.widget}

                {submitError && (
                  <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-xs text-rose-500 font-mono tracking-wide leading-relaxed text-left">
                    ⚠ {submitError}{" "}
                    <Link to="/login" className="font-bold underline">Log in</Link>
                  </div>
                )}

                {/* Card Actions */}
                <div className="flex items-center justify-between gap-4 pt-5 mt-3 border-t border-white/5">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="rounded-2xl border border-white/10 text-slate-400 hover:text-white hover:bg-slate-900 px-6 py-2.5 text-xs font-bold uppercase tracking-widest transition cursor-pointer"
                  >
                    Back
                  </button>
                  
                  <button
                    type="submit"
                    className="rounded-2xl px-6 py-2.5 text-xs font-bold uppercase tracking-widest text-white transition-all duration-300 cursor-pointer bg-blue-700 hover:bg-blue-600 shadow-[0_4px_18px_rgba(29,78,216,0.35)] active:scale-[0.98]"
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
        <SubmittingOverlay
          message={submitMessage}
          subLabel="We're sending a verification email to your inbox."
        />
      )}

      {/* Bottom spacer / Footer placeholder */}
      <div className="pb-2 text-center z-10" />
      {warningModal}
      {photoUpload.warningModal}
      {photoUpload.cropModal}
    </div>
  );
}
