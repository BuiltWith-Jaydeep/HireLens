// Apply Flow — 🧑 Candidate (pages-and-dataflow.md §7).
//
// Rules exercised here:
//   7  — file validated BEFORE upload; inline human error if wrong.
//   12 — PROGRESS BAR during upload (we know how far along), not a spinner.
//   9  — failure shows what/why/action and never fails silently.
//   duplicate application to the same job is prevented by the adapter.
// B6: the resume is uploaded to storage for real and checked by the server
// (refused → why; doubtful → "upload anyway?"). The application itself is
// still on the mock until B11, so it keeps only the file's name and size.

import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApplyToJob } from "../../hooks/useApplications";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import { humanizeError } from "../../components/ui";
import { Button, ConfirmModal, Modal, Progress, TextAreaField } from "../../components/ui";
import { CheckIcon, FileTextIcon, UploadIcon, XIcon } from "../../components/ui/icons";
import { formatFileSize } from "../../lib/utils/format";
import { RESUME_ACCEPT, validateResume } from "../../lib/api";
import { useFileUpload } from "../upload/useFileUpload";
import { COVER_NOTE_MAX } from "@shared/validation/formSchemas";
import type { Job } from "@shared/types";
import { cn } from "../../lib/utils";

interface ApplyModalProps {
  job: Job;
  open: boolean;
  onClose: () => void;
}

type Phase = "form" | "uploading" | "done";

export function ApplyModal({ job, open, onClose }: ApplyModalProps) {
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();
  const apply = useApplyToJob();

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
  const canSubmit = Boolean(file) && !fileError && !noteTooLong;

  const reset = () => {
    setFile(null);
    setFileError(null);
    setCoverNote("");
    setPhase("form");
    setProgress(0);
  };

  const handleClose = () => {
    if (phase === "uploading") return; // don't abandon an in-flight upload
    reset();
    onClose();
  };

  // A chosen resume or typed cover note would be lost on close — ask first.
  const [confirmClose, setConfirmClose] = useState(false);
  const requestClose = () => {
    if (phase === "form" && (file || coverNote.trim())) setConfirmClose(true);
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
    if (!file || !user) return;

    setPhase("uploading");
    setProgress(0);

    try {
      const uploaded = await upload(file, setProgress);
      if (!uploaded) {
        // They chose another file at the warning.
        setPhase("form");
        setProgress(0);
        setFile(null);
        return;
      }
      await apply.mutateAsync({
        jobId: job.id,
        candidateId: user.id,
        candidateName: user.name,
        candidateEmail: user.email,
        coverNote: coverNote.trim() || undefined,
        resumeFileName: uploaded.fileName,
        resumeSizeBytes: uploaded.sizeBytes,
      });
      setPhase("done");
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
            className="hl-celebrate mb-4 grid h-16 w-16 place-items-center rounded-2xl"
            style={{ background: "var(--success-soft)", color: "var(--success)" }}
            aria-hidden
          >
            <CheckIcon size={30} />
          </span>
          <p className="text-base font-semibold text-[var(--ink)]">
            You've applied to {job.title}
          </p>
          <p className="mt-1.5 text-sm text-[var(--ink-2)]">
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
          <p className="mb-1.5 text-sm font-medium text-[var(--ink)]">
            Resume <span style={{ color: "var(--danger)" }}>*</span>
          </p>

          {!file ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                pickFile(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                "flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors",
                dragging
                  ? "border-[var(--role)] bg-[var(--role-soft)]"
                  : "border-[var(--glass-border-soft)] bg-white/35"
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
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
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
                className="grid h-10 w-10 shrink-0 place-items-center rounded-lg"
                style={{ background: "var(--role-soft)", color: "var(--role)" }}
                aria-hidden
              >
                <FileTextIcon size={18} />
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
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-white/60 hover:text-[var(--danger)]"
                >
                  <XIcon size={16} />
                </button>
              )}
            </div>
          )}

          {fileError && (
            <p
              role="alert"
              className="mt-1.5 text-xs"
              style={{ color: "var(--danger)" }}
            >
              {fileError}
            </p>
          )}

          {phase === "uploading" && (
            <Progress
              className="mt-3"
              value={progress}
              label={progress < 100 ? "Uploading your resume" : "Finishing up"}
            />
          )}
        </div>

        {/* ---- Optional cover note ---- */}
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
            {!file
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
