// Apply Flow — 🧑 Candidate (pages-and-dataflow.md §7).
//
// Rules exercised here:
//   7  — file validated BEFORE upload; inline human error if wrong.
//   12 — PROGRESS BAR during upload (we know how far along), not a spinner.
//   9  — failure shows what/why/action and never fails silently.
//   duplicate application to the same job is prevented by the adapter.
// B6: an uploaded resume goes to storage for real and is checked by the server
// (refused → why; doubtful → "upload anyway?").
// B11: the candidate applies with the resume on their profile, or uploads a
// different one for this application only (owner decision 2026-10-03). A
// candidate with no resume on file uploads one, and it is saved to the profile.

import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useApplyToJob } from "../../hooks/useApplications";
import { useProfile } from "../../hooks/useUsers";
import { qk } from "../../hooks/queryKeys";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import { humanizeError } from "../../components/ui";
import { Button, ConfirmModal, DraftNotice, Modal, Progress, Skeleton, TextAreaField } from "../../components/ui";
import { useTextDraft } from "../../hooks/useFormDraft";
import { CheckIcon, FileTextIcon, UploadIcon, XIcon } from "../../components/ui/icons";
import { formatFileSize } from "../../lib/utils/format";
import { RESUME_ACCEPT, validateResume } from "../../lib/api";
import { useFileUpload } from "../upload/useFileUpload";
import { COVER_NOTE_MAX } from "@shared/validation/formSchemas";
import type { PublicJob } from "@shared/types";
import { cn } from "../../lib/utils";
import { playCue } from "../../lib/sound";

interface ApplyModalProps {
  job: PublicJob;
  open: boolean;
  onClose: () => void;
}

type Phase = "form" | "uploading" | "done";
/** Which resume goes with the application. */
type Source = "profile" | "upload";

/** S-001: the AI reads the resume while the application is saved (about 10 s), so
 *  say what is happening instead of one silent "Submitting…". */
const APPLY_STEPS: readonly (readonly [number, string])[] = [
  [0, "Sending your application…"],
  [3, "Reading your resume…"],
  [6, "Scoring how well it fits the job…"],
  [11, "Almost there — this one is taking a little longer."],
];
function ApplySteps() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  const message = [...APPLY_STEPS].reverse().find(([from]) => seconds >= from)?.[1] ?? APPLY_STEPS[0]![1];
  return (
    <p className="mt-3 text-sm text-[var(--ink-2)]" role="status" aria-live="polite">
      {message}
    </p>
  );
}

export function ApplyModal({ job, open, onClose }: ApplyModalProps) {
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();
  const apply = useApplyToJob();
  const qc = useQueryClient();
  const profile = useProfile(open ? user?.id : undefined);
  const profileResume = profile.data?.resume ?? null;
  // Until they choose: the profile's resume when there is one.
  const [chosen, setChosen] = useState<Source | null>(null);
  const source: Source = profileResume ? (chosen ?? "profile") : "upload";

  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [coverNote, setCoverNote] = useState("");
  const [phase, setPhase] = useState<Phase>("form");
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { upload, warningModal } = useFileUpload("resume");

  const noteTooLong = coverNote.length > COVER_NOTE_MAX;
  // Rule 7.1: submit stays disabled until valid, and we say what's missing.
  const resumeReady = source === "profile" ? !profile.isLoading : Boolean(file) && !fileError;
  const canSubmit = resumeReady && !noteTooLong;

  // A typed cover note survives a reload or a closed tab; closing the dialog on purpose forgets it.
  const draft = useTextDraft(`apply-note:${job.id}`, coverNote, setCoverNote, open);

  const reset = () => {
    draft.clear();
    setFile(null);
    setFileError(null);
    setCoverNote("");
    setPhase("form");
    setProgress(0);
    setChosen(null);
  };

  const handleClose = () => {
    if (phase === "uploading") return; // don't abandon an in-flight upload
    reset();
    onClose();
  };

  // A chosen resume or typed cover note would be lost on close — ask first.
  const [confirmClose, setConfirmClose] = useState(false);
  const requestClose = () => {
    if (phase === "form" && ((source === "upload" && file) || coverNote.trim())) setConfirmClose(true);
    else handleClose();
  };

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    const result = validateResume(f);
    if (!result.ok) {
      setFile(null);
      setFileError(result.error ?? "That file can't be used.");
      return;
    }
    setFile(f);
    setFileError(null);
  };

  const handleSubmit = async () => {
    if (!user || !canSubmit) return;

    setPhase("uploading");
    setProgress(0);

    try {
      let resumeKey: string | undefined;
      if (source === "upload") {
        if (!file) return;
        const uploaded = await upload(file, setProgress);
        if (!uploaded) {
          // They chose another file at the warning.
          setPhase("form");
          setProgress(0);
          setFile(null);
          return;
        }
        resumeKey = uploaded.key;
      }
      await apply.mutateAsync({ jobId: job.id, coverNote: coverNote.trim() || undefined, resumeKey });
      // A first resume is saved to the profile too.
      qc.invalidateQueries({ queryKey: qk.profile(user.id) });
      setPhase("done");
      playCue("submitted");
    } catch (err) {
      setPhase("form");
      setProgress(0);
      const { message, action } = humanizeError(err);
      toast.error(message, action);
    }
  };

  // ---- success confirmation ------------------------------------------------
  if (phase === "done") {
    return (
      <Modal
        open={open}
        onClose={handleClose}
        title="Application submitted"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={handleClose}>
              Keep browsing
            </Button>
            <Button
              onClick={() => {
                handleClose();
                navigate("/app/applications");
              }}
            >
              View my applications
            </Button>
          </>
        }
      >
        <div className="flex flex-col items-center py-4 text-center">
          <span
            className="hl-celebrate mb-4 grid h-16 w-16 place-items-center r-lg"
            style={{ background: "var(--success-soft)", color: "var(--success)" }}
            aria-hidden
          >
            <CheckIcon size={24} />
          </span>
          <p className="text-base font-semibold text-[var(--ink)]">
            You've applied to {job.title}
          </p>
          <p className="mt-2 text-sm text-[var(--ink-2)]">
            Your application is now in the <strong>Applied</strong> stage. We'll
            notify you the moment a recruiter moves it forward.
          </p>
        </div>
      </Modal>
    );
  }

  return (
    <>
    <Modal
      open={open}
      onClose={requestClose}
      title={`Apply to ${job.title}`}
      description={`${job.company} · ${job.location}`}
      footer={
        <>
          <Button
            variant="secondary"
            onClick={requestClose}
            disabled={phase === "uploading"}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!canSubmit}
            loading={phase === "uploading"}
          >
            {phase === "uploading" ? "Submitting…" : "Submit application"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {/* ---- Resume upload ---- */}
        <div>
          <p className="mb-2 text-sm font-medium text-[var(--ink)]">
            Resume <span style={{ color: "var(--danger)" }}>*</span>
          </p>

          {profileResume && (
            <div role="radiogroup" aria-label="Which resume to send" className="mb-3 flex flex-col gap-2">
              {(
                [
                  ["profile", "Use the resume on my profile", `${profileResume.fileName} · ${formatFileSize(profileResume.sizeBytes)}`],
                  ["upload", "Upload a different resume", "Used for this application only — your profile keeps its resume."],
                ] as const
              ).map(([value, label, detail]) => (
                <label
                  key={value}
                  className={cn(
                    "glass-subtle flex cursor-pointer items-start gap-3 p-3 transition-colors",
                    source === value && "ring-2 ring-[var(--role)]"
                  )}
                >
                  <input
                    type="radio"
                    name="resume-source"
                    className="hl-radio mt-1"
                    checked={source === value}
                    disabled={phase === "uploading"}
                    onChange={() => {
                      setChosen(value);
                      setFileError(null);
                    }}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-[var(--ink)]">{label}</span>
                    <span className="block truncate text-xs text-[var(--ink-muted)]">{detail}</span>
                  </span>
                </label>
              ))}
            </div>
          )}

          {profile.isLoading ? (
            <Skeleton className="h-28 w-full" aria-hidden />
          ) : source === "profile" ? null : !file ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                playCue("drop");
                pickFile(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                "flex flex-col items-center justify-center r-md border-2 border-dashed px-4 py-8 text-center transition-colors",
                dragging
                  ? "border-[var(--role)] bg-[var(--role-soft)]"
                  : "border-[var(--glass-border-soft)] bg-surface-solid/35"
              )}
            >
              <UploadIcon
                size={24}
                className="mb-2 text-[var(--ink-muted)]"
                aria-hidden
              />
              <p className="text-sm font-medium text-[var(--ink)]">
                Drag your resume here
              </p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                PDF only, up to 5 MB
              </p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-3"
                onClick={() => inputRef.current?.click()}
                type="button"
              >
                Choose a file
              </Button>
              <input
                ref={inputRef}
                type="file"
                accept={RESUME_ACCEPT}
                className="sr-only"
                onChange={(e) => pickFile(e.target.files?.[0])}
              />
            </div>
          ) : (
            <div className="glass-subtle flex items-center gap-3 p-3">
              <span
                className="grid h-10 w-10 shrink-0 place-items-center r-sm"
                style={{ background: "var(--role-soft)", color: "var(--role)" }}
                aria-hidden
              >
                <FileTextIcon size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[var(--ink)]">
                  {file.name}
                </p>
                <p className="text-xs text-[var(--ink-muted)]">
                  {formatFileSize(file.size)}
                </p>
              </div>
              {phase !== "uploading" && (
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  aria-label="Remove file"
                  className="grid h-8 w-8 shrink-0 place-items-center r-sm text-[var(--ink-muted)] transition-colors hover:bg-wash-3 hover:text-[var(--danger)]"
                >
                  <XIcon size={16} />
                </button>
              )}
            </div>
          )}

          {fileError && (
            <p
              role="alert"
              className="mt-2 text-xs"
              style={{ color: "var(--danger)" }}
            >
              {fileError}
            </p>
          )}

          {source === "upload" && !profileResume && !profile.isLoading && (
            <p className="mt-2 text-xs text-[var(--ink-muted)]">It will also be saved to your profile for next time.</p>
          )}

          {phase === "uploading" && (source === "profile" || progress >= 100) && <ApplySteps />}

          {phase === "uploading" && source === "upload" && (
            <Progress
              className="mt-3"
              value={progress}
              label={progress < 100 ? "Uploading your resume" : "Finishing up"}
            />
          )}
        </div>

        {/* ---- Optional cover note ---- */}
        <DraftNotice draft={draft} className="" />
        <TextAreaField
          label="Cover note (optional)"
          value={coverNote}
          onChange={(e) => setCoverNote(e.target.value)}
          placeholder="Tell the recruiter why you're a good fit…"
          disabled={phase === "uploading"}
          count={{ value: coverNote.length, max: COVER_NOTE_MAX }}
          error={noteTooLong ? "Your note is over the limit." : undefined}
          hint={!noteTooLong ? "A short, specific note helps." : undefined}
        />

        {/* Rule 7.1: make it obvious WHY submit is disabled. */}
        {!canSubmit && (
          <p className="text-xs text-[var(--ink-muted)]">
            {!resumeReady
              ? "Attach your resume to continue."
              : "Fix the highlighted field to continue."}
          </p>
        )}
      </div>
    </Modal>
      <ConfirmModal
        open={confirmClose}
        onClose={() => setConfirmClose(false)}
        onConfirm={() => {
          setConfirmClose(false);
          handleClose();
        }}
        title="Discard this application?"
        description="Your resume and cover note haven't been submitted yet."
        confirmLabel="Discard"
        cancelLabel="Keep applying"
        destructive
      />
      {warningModal}
    </>
  );
}
