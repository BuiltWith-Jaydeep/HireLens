// Candidate Profile / Resume — 🧑 (pages-and-dataflow.md §18).
//
// Rules: 7.2 inline live validation · 7.4 prefill from the session · 7.6
// forgiving phone formatting · 12 upload progress bar for the resume.
// Every upload/replace re-runs the general AI resume score (score + 2–3
// tips), which is stored with the resume and shown in the Resume panel.
// B6: the file goes to storage for real and the server checks it — a refused
// file shows why, a doubtful one asks "upload anyway?" (useFileUpload), and
// the resume on file can be previewed and downloaded.

import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useFormDraft } from "../../hooks/useFormDraft";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  useProfile,
  useProfilePhoto,
  useRescoreResume,
  useUpdateProfile,
  useUpdateResume,
} from "../../hooks/useUsers";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import {
  Button,
  Card,
  ConfirmModal,
  DraftNotice,
  Avatar,
  PageHeader,
  Section,
  Skeleton,
  SelectField,
  StateWrapper,
  TextField,
  humanizeError,
} from "../../components/ui";
import { EXPERIENCE_LEVELS, WORK_PREFERENCES } from "@shared/types";
import { pick } from "../../lib/utils/pick";
import { FileTextIcon, UploadIcon, XIcon } from "../../components/ui/icons";
import {
  profileSchema,
  type ProfileFormValues,
} from "@shared/validation/formSchemas";
import { ApiError, RESUME_ACCEPT, photoSrc, validateResume } from "../../lib/api";
import { LOGO_TYPES, photoProblem } from "@shared/validation/upload";
import { FoundInResume } from "../../features/ai/FoundInResume";
import { ResumeScoreCard } from "../../features/ai/ResumeScoreCard";
import { ResumeActions, ResumeWarningBadge } from "../../features/upload/StoredResume";
import { useFileUpload } from "../../features/upload/useFileUpload";
import { useImageUpload } from "../../features/upload/useImageUpload";
import { UploadProgress } from "../../features/upload/UploadProgress";
import { formatFileSize, formatPhone, normalizePhone, timeAgo } from "../../lib/utils/format";
import { EmailUpdatesSwitch } from "../../components/shared/EmailUpdatesSwitch";
import { FormUx } from "../../components/ui/FormUx";
import { FORM_MODE, reportInvalid } from "../../lib/formUx";

export default function CandidateProfile() {
  const user = useSessionStore((s) => s.user);
  const query = useProfile(user?.id);
  const save = useUpdateProfile(user?.id ?? "");
  const saveResume = useUpdateResume(user?.id ?? "");
  const rescore = useRescoreResume(user?.id ?? "");
  const savePhoto = useProfilePhoto(user?.id ?? "");
  const photoUpload = useImageUpload("photo", { round: true });
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [scoreError, setScoreError] = useState<{
    message: string;
    action: string;
    retryable: boolean;
  } | null>(null);

  const [skillInput, setSkillInput] = useState("");
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [resumePhase, setResumePhase] = useState<"uploading" | "checking" | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { upload, warningModal } = useFileUpload("resume");

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    getValues,
    watch,
    formState: { errors, isDirty },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    ...FORM_MODE, // BUG-001: errors on leaving a field or on submit, then live
    defaultValues: {
      headline: "",
      location: "",
      phone: "",
      skills: [],
      linkedIn: "",
      portfolio: "",
      fatherName: "",
      experienceLevel: "",
      preferredLocation: "",
      expectedSalary: "",
      workPreference: "",
    },
  });

  const skills = watch("skills") ?? [];
  const headline = watch("headline") ?? "";

  // Rule 7.4: prefill everything we already know. The profile is fetched again
  // after a photo or resume change; keepDirtyValues keeps what the person has
  // typed but not saved yet (BUG batch 2026-10-18: nothing typed is lost).
  const filled = useRef(false);
  useEffect(() => {
    if (!query.data) return;
    const keep = filled.current;
    filled.current = true;
    reset({
      headline: query.data.headline,
      location: query.data.location,
      phone: query.data.phone ? formatPhone(query.data.phone) : "",
      skills: query.data.skills,
      linkedIn: query.data.linkedIn ?? "",
      portfolio: query.data.portfolio ?? "",
      fatherName: query.data.fatherName ?? "",
      experienceLevel: query.data.experienceLevel ?? "",
      preferredLocation: query.data.preferredLocation ?? "",
      expectedSalary: query.data.expectedSalary == null ? "" : String(query.data.expectedSalary),
      workPreference: query.data.workPreference ?? "",
    }, keep ? { keepDirtyValues: true } : undefined);
  }, [query.data, reset]);

  // Typed work survives a failed save, a reload or a closed tab (Phase 3). Looked for once the
  // server's values are in the form, then laid over them.
  const formValues = watch();
  const draft = useFormDraft({
    key: "profile",
    value: formValues,
    dirty: isDirty,
    ready: !!query.data,
    apply: (d) => reset({ ...getValues(), ...d }, { keepDefaultValues: true }),
    reset: () => reset(),
  });

  // The photo goes through the shared crop + compress + upload flow
  // (BUG-002) and is saved as soon as it is checked (B19, D4) — not with the form.
  const onPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoError(null);
    const problem = photoProblem(file);
    if (problem) return setPhotoError(problem);
    photoUpload.pick(file);
  };

  useEffect(() => {
    if (!photoUpload.result) return;
    void savePhoto
      .mutateAsync(photoUpload.result.uploaded.key)
      .then(() => toast.success("Photo saved", "Recruiters of jobs you apply to will see it."))
      .catch((err: unknown) => {
        const { message, action } = humanizeError(err);
        setPhotoError(action ? `${message} ${action}` : message);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoUpload.result]);
  useEffect(() => {
    if (photoUpload.error) setPhotoError(photoUpload.error);
  }, [photoUpload.error]);

  const onRemovePhoto = async () => {
    setPhotoError(null);
    try {
      await savePhoto.mutateAsync(null);
      photoUpload.reset();
      toast.success("Photo removed");
    } catch (err) {
      const { message, action } = humanizeError(err);
      setPhotoError(action ? `${message} ${action}` : message);
    }
  };

  const addSkill = () => {
    const value = skillInput.trim();
    if (!value || skills.includes(value) || skills.length >= 20) return;
    setValue("skills", [...skills, value], { shouldDirty: true });
    setSkillInput("");
  };

  const removeSkill = (s: string) => {
    setValue("skills", skills.filter((x) => x !== s), { shouldDirty: true });
  };

  const onSubmit = handleSubmit(async (values) => {
    try {
      await save.mutateAsync({
        headline: values.headline ?? "",
        location: values.location ?? "",
        // Rule 7.6: normalize before sending, don't reject the user's format.
        phone: normalizePhone(values.phone ?? ""),
        skills: values.skills,
        linkedIn: values.linkedIn || undefined,
        portfolio: values.portfolio || undefined,
        // B19, D4: "" = not given (cleared on the server).
        fatherName: values.fatherName?.trim() || null,
        experienceLevel: values.experienceLevel || null,
        preferredLocation: values.preferredLocation?.trim() || null,
        expectedSalary: values.expectedSalary ? Number(values.expectedSalary) : null,
        workPreference: values.workPreference || null,
      });
      // What was saved is the new starting point, so later refetches may update every field again.
      reset(values);
      draft.clear();
      toast.success("Profile saved", "Your details are up to date.");
    } catch (err) {
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  }, reportInvalid);

  // Replacing a resume overwrites the one on file and its AI score, so it
  // asks first (the first upload doesn't).
  const [pendingResume, setPendingResume] = useState<File | null>(null);

  const handleResume = (file: File | undefined) => {
    if (!file) return;
    const check = validateResume(file);
    if (!check.ok) {
      setFileError(check.error ?? "That file can't be used.");
      return;
    }
    // S-005: look at the first bytes before any dialog, so a renamed picture is refused at once.
    void file
      .slice(0, 5)
      .text()
      .then((head) => head === "%PDF-")
      .catch(() => true)
      .then((isPdf) => {
        if (!isPdf) {
          setFileError("That file isn't a PDF. Export your resume as a PDF and upload it again.");
          return;
        }
        setFileError(null);
        if (query.data?.resume) setPendingResume(file);
        else void uploadNewResume(file);
      });
  };

  const uploadNewResume = async (file: File) => {
    setScoreError(null);
    setUploading(true);
    setResumePhase("uploading");
    setProgress(0);
    let uploaded: Awaited<ReturnType<typeof upload>>;
    try {
      uploaded = await upload(file, (p) => {
        setProgress(p);
        if (p >= 99) setResumePhase("checking");
      });
    } catch (err) {
      // Refused by the server's checks (not a PDF, damaged, password…): say why, inline.
      const { message, action } = humanizeError(err);
      setFileError(`${message} ${action ?? ""}`.trim());
      setUploading(false);
      setResumePhase(null);
      setProgress(0);
      return;
    }
    setUploading(false);
    setResumePhase(null);
    setProgress(0);
    if (!uploaded) return; // they chose another file at the warning
    try {
      // Saves the file, then scores it (loading state = saveResume.isPending).
      const saved = await saveResume.mutateAsync(uploaded);
      toast.success(
        "Resume updated",
        saved.generalScore == null
          ? `${uploaded.fileName} is on file — it will be analyzed shortly.`
          : `${uploaded.fileName} is on file — AI score ${saved.generalScore}/100.`
      );
    } catch (err) {
      showScoreError(err);
    }
  };

  const showScoreError = (err: unknown) => {
    const { message, action } = humanizeError(err);
    // A refused file or a used-up daily limit won't get better by retrying; a busy AI will.
    setScoreError({ message, action, retryable: !(err instanceof ApiError && (err.status === 422 || err.status === 429)) });
  };

  const retryScore = async () => {
    setScoreError(null);
    try {
      await rescore.mutateAsync();
    } catch (err) {
      showScoreError(err);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Profile & resume"
        description="Keep these current — recruiters see them with every application."
      />

      <StateWrapper
        isLoading={query.isLoading}
        isError={query.isError}
        error={query.error}
        data={query.data}
        isEmpty={() => false}
        onRetry={() => query.refetch()}
        loading={
          <div className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
            <Card className="flex flex-col gap-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-11 w-full" />
              ))}
            </Card>
            <Card>
              <Skeleton className="h-24 w-full" />
            </Card>
          </div>
        }
        empty={null}
      >
        {(profile) => (
          <div className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
            {/* ---- Details form ---- */}
            <FormUx errors={errors}>
            <form onSubmit={onSubmit} noValidate>
              <DraftNotice draft={draft} />
              <Card className="flex flex-col gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    label="Full name"
                    value={user?.name ?? ""}
                    readOnly
                    hint="Change it on the Account page"
                    className="cursor-not-allowed opacity-70"
                  />
                  <TextField
                    label="Email"
                    value={user?.email ?? ""}
                    readOnly
                    hint="Managed by your account"
                    className="cursor-not-allowed opacity-70"
                  />
                </div>

                <TextField
                  label="Headline"
                  placeholder="e.g. Frontend Developer · React & TypeScript"
                  error={errors.headline?.message}
                  hint="One line that describes what you do."
                  spellCheck
                  {...register("headline")}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    label="Location"
                    placeholder="City, Country"
                    error={errors.location?.message}
                    {...register("location")}
                  />
                  <TextField
                    label="Mobile"
                    placeholder="98765 43210"
                    inputMode="tel"
                    error={errors.phone?.message}
                    hint="Dashes, spaces or +91 are all fine."
                    {...register("phone")}
                  />
                </div>

                {/* ---- Skills tag input ---- */}
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="skill-input"
                    className="text-sm font-medium text-[var(--ink)]"
                  >
                    Skills
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="skill-input"
                      value={skillInput}
                      onChange={(e) => setSkillInput(e.target.value)}
                      // A skill typed but not added is added on leaving the box, never lost.
                      onBlur={addSkill}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addSkill();
                        }
                      }}
                      placeholder="Type a skill and press Enter"
                      className="hl-input"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={addSkill}
                      disabled={!skillInput.trim() || skills.length >= 20}
                    >
                      Add
                    </Button>
                  </div>
                  <p className="text-xs text-[var(--ink-muted)]">
                    {skills.length}/20 added
                  </p>

                  {skills.length > 0 && (
                    <ul className="mt-1 flex flex-wrap gap-2">
                      {skills.map((s) => (
                        <li key={s}>
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium"
                            style={{
                              background: "var(--role-soft)",
                              color: "var(--role)",
                            }}
                          >
                            {s}
                            <button
                              type="button"
                              onClick={() => removeSkill(s)}
                              aria-label={`Remove ${s}`}
                              className="grid h-4 w-4 place-items-center rounded-full hover:bg-wash-3"
                            >
                              <XIcon size={12} />
                            </button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* B13d: offered, never written by itself — the candidate adds, then saves. */}
                <FoundInResume
                  found={profile.resume?.found}
                  headline={headline}
                  skills={skills}
                  onHeadline={(value) => setValue("headline", value, { shouldDirty: true, shouldValidate: true })}
                  onSkills={(value) => setValue("skills", value, { shouldDirty: true, shouldValidate: true })}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    label="LinkedIn"
                    placeholder="https://linkedin.com/in/…"
                    error={errors.linkedIn?.message}
                    {...register("linkedIn")}
                  />
                  <TextField
                    label="Portfolio"
                    placeholder="https://…"
                    error={errors.portfolio?.message}
                    {...register("portfolio")}
                  />
                </div>

                {/* ---- What the signup asked (B19, D4): recruiters of jobs you apply to see it; the AI never does. ---- */}
                <div className="flex flex-col gap-4 border-t border-[var(--glass-border-soft)] pt-4">
                  <div>
                    <p className="text-sm font-semibold text-[var(--ink)]">More about you</p>
                    <p className="text-xs text-[var(--ink-muted)]">
                      Shown to the recruiters of jobs you apply to. Never used to score you.
                    </p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                      label="Father's name"
                      placeholder="Optional"
                      error={errors.fatherName?.message}
                      {...register("fatherName")}
                    />
                    <SelectField
                      label="Experience"
                      options={[{ value: "", label: "Not given" }, ...EXPERIENCE_LEVELS]}
                      error={errors.experienceLevel?.message}
                      {...pick({ watch, setValue }, "experienceLevel")}
                    />
                    <TextField
                      label="Preferred job location"
                      placeholder="e.g. Pune or Remote"
                      error={errors.preferredLocation?.message}
                      {...register("preferredLocation")}
                    />
                    <TextField
                      label="Expected salary (₹ per year)"
                      placeholder="e.g. 600000"
                      numeric="int"
                      hint="Whole rupees a year."
                      error={errors.expectedSalary?.message}
                      {...register("expectedSalary")}
                    />
                    <SelectField
                      label="Work preference"
                      options={[{ value: "", label: "Not given" }, ...WORK_PREFERENCES]}
                      error={errors.workPreference?.message}
                      {...pick({ watch, setValue }, "workPreference")}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Button
                    type="submit"
                    loading={save.isPending}
                    disabled={!isDirty}
                  >
                    Save changes
                  </Button>
                  {/* Rule 7.1: say WHY the button is disabled. */}
                  <p className="text-xs text-[var(--ink-muted)]">
                    {!isDirty
                      ? "No changes to save yet."
                      : Object.keys(errors).length > 0
                        ? "Fix the highlighted fields to save."
                        : "Ready to save."}
                  </p>
                </div>
              </Card>
            </form>
            </FormUx>

            <div className="flex flex-col gap-6">
            {/* ---- Profile photo (B19, D4): saved as soon as it is checked ---- */}
            <Section title="Photo">
              <Card className="flex items-center gap-4">
                <Avatar name={user?.name ?? ""} src={profile.photoKey ? photoSrc(profile.photoKey) : undefined} size="lg" />
                <div className="flex min-w-0 flex-col gap-2">
                  <div className="flex flex-wrap gap-2">
                    <input
                      id="profile-photo"
                      type="file"
                      accept={LOGO_TYPES.join(",")}
                      className="hidden"
                      onChange={onPhoto}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={photoUpload.isUploading || savePhoto.isPending}
                      onClick={() => document.getElementById("profile-photo")?.click()}
                    >
                      {profile.photoKey ? "Replace photo" : "Upload photo"}
                    </Button>
                    {profile.photoKey && (
                      <Button variant="ghost" size="sm" loading={savePhoto.isPending && !photoUpload.isUploading} onClick={() => void onRemovePhoto()}>
                        Remove
                      </Button>
                    )}
                  </div>
                  {photoUpload.phase && (
                    <UploadProgress
                      phase={photoUpload.phase}
                      percent={photoUpload.percent}
                      fileName={photoUpload.result?.uploaded.fileName ?? "photo"}
                      thumbnailUrl={photoUpload.result?.thumbnailUrl}
                    />
                  )}
                  <p className="text-xs text-[var(--ink-muted)]">PNG, JPG or WebP, up to 1 MB.</p>
                  {photoError && (
                    <p role="alert" className="text-xs text-[var(--danger)]">
                      {photoError}
                    </p>
                  )}
                </div>
              </Card>
            </Section>

            {/* ---- Resume panel (own section — Rule 1) ---- */}
            <Section title="Resume">
              <Card className="flex flex-col gap-4">
                {profile.resume ? (
                  <div className="flex items-center gap-3">
                    <span
                      className="grid h-11 w-11 shrink-0 place-items-center r-md"
                      style={{
                        background: "var(--role-soft)",
                        color: "var(--role)",
                      }}
                      aria-hidden
                    >
                      <FileTextIcon size={20} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--ink)]">
                        {profile.resume.fileName}
                      </p>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {formatFileSize(profile.resume.sizeBytes)} · uploaded{" "}
                        {timeAgo(profile.resume.uploadedAt)}
                      </p>
                      <ResumeWarningBadge resume={profile.resume} />
                    </div>
                  </div>
                ) : (
                  <div className="r-md border-2 border-dashed border-[var(--glass-border-soft)] bg-surface-solid/35 px-4 py-6 text-center">
                    <UploadIcon
                      size={24}
                      aria-hidden
                      className="mx-auto mb-2 text-[var(--ink-muted)]"
                    />
                    <p className="text-sm font-medium text-[var(--ink)]">
                      No resume on file
                    </p>
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">
                      Upload a PDF so you can apply faster.
                    </p>
                  </div>
                )}

                {profile.resume && !uploading && <ResumeActions resume={profile.resume} />}

                {uploading && resumePhase && (
                  <UploadProgress phase={resumePhase} percent={progress} fileName={pendingResume?.name ?? "resume"} />
                )}

                {(profile.resume || saveResume.isPending || scoreError) && (
                  <ResumeScoreCard
                    resume={profile.resume}
                    analyzing={saveResume.isPending || rescore.isPending}
                    error={scoreError}
                    onRetry={retryScore}
                  />
                )}

                {fileError && (
                  <p
                    role="alert"
                    className="text-xs"
                    style={{ color: "var(--danger)" }}
                  >
                    {fileError}
                  </p>
                )}

                <Button
                  variant="secondary"
                  fullWidth
                  onClick={() => fileRef.current?.click()}
                  loading={uploading || saveResume.isPending}
                  leftIcon={<UploadIcon size={16} />}
                >
                  {profile.resume ? "Replace resume" : "Upload resume"}
                </Button>
                <input
                  ref={fileRef}
                  type="file"
                  accept={RESUME_ACCEPT}
                  className="sr-only"
                  onChange={(e) => {
                    handleResume(e.target.files?.[0]);
                    // Let the same file be picked again after a Cancel.
                    e.target.value = "";
                  }}
                />
                <p className="text-center text-xs text-[var(--ink-muted)]">
                  PDF only, up to 5 MB and 5 pages · analyzed on every upload
                </p>
              </Card>
            </Section>
            </div>
          </div>
        )}
      </StateWrapper>

      <EmailUpdatesSwitch />

      <ConfirmModal
        open={pendingResume !== null}
        onClose={() => setPendingResume(null)}
        onConfirm={() => {
          const file = pendingResume;
          setPendingResume(null);
          if (file) void uploadNewResume(file);
        }}
        title="Replace your resume?"
        description={`"${query.data?.resume?.fileName ?? "Your current resume"}" and its AI score will be replaced by "${pendingResume?.name ?? ""}". Applications you've already sent keep the resume they were sent with.`}
        confirmLabel="Replace resume"
        cancelLabel="Keep current"
      />
      {warningModal}
      {photoUpload.warningModal}
      {photoUpload.cropModal}
    </div>
  );
}
