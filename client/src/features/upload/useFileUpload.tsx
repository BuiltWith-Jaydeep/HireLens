// One upload flow for every file picker (profile, apply, the signups):
// upload → the server's checks → and, when the server has a doubt about the
// file, the "upload anyway?" question (owner decision 2026-10-03: a doubtful
// resume is a warning the person may override, never a silent refusal).
//
//   const { upload, warningModal, isUploading } = useFileUpload("resume");
//   const file = await upload(picked, setProgress);   // null = they cancelled
//   …render {warningModal} once in the component.
//
// A REFUSED file (not a PDF, damaged, password-protected…) throws an ApiError
// with what is wrong and what to do — show it like any other error.
//
// `isUploading` is true from the moment upload() is called until it settles,
// including while a warning question is pending an answer — useful for a
// caller that must not submit (or refetch over) an in-flight file.

import { useCallback, useRef, useState } from "react";
import { ConfirmModal } from "../../components/ui";
import { acceptUpload, discardUpload, uploadFile, type UploadedFile } from "../../lib/api";
import type { UploadKind } from "@shared/validation/upload";

interface Question {
  key: string;
  message: string;
  resolve: (file: UploadedFile | null) => void;
  reject: (err: unknown) => void;
}

export function useFileUpload(kind: UploadKind) {
  const [question, setQuestion] = useState<Question | null>(null);
  const [keeping, setKeeping] = useState(false);
  // Slice A (signup submit) and slice E (CandidateProfile refetch) read this
  // to hold off while a file from this hook is still in flight.
  const inFlight = useRef(0);
  const [isUploading, setIsUploading] = useState(false);

  const upload = useCallback(
    async (file: File, onProgress: (percent: number) => void, signal?: AbortSignal): Promise<UploadedFile | null> => {
      inFlight.current += 1;
      setIsUploading(true);
      try {
        const outcome = await uploadFile(kind, file, onProgress, signal);
        if (outcome.status === "ok") return outcome.file;
        // Held on the server until the person answers.
        return await new Promise<UploadedFile | null>((resolve, reject) => {
          setQuestion({ key: outcome.key, message: outcome.message, resolve, reject });
        });
      } finally {
        inFlight.current -= 1;
        if (inFlight.current <= 0) setIsUploading(false);
      }
    },
    [kind]
  );

  const keep = async () => {
    if (!question) return;
    setKeeping(true);
    try {
      question.resolve(await acceptUpload(question.key));
    } catch (err) {
      question.reject(err);
    } finally {
      setKeeping(false);
      setQuestion(null);
    }
  };

  const cancel = () => {
    if (!question || keeping) return;
    void discardUpload(question.key); // deleted now, not at the nightly sweep
    question.resolve(null);
    setQuestion(null);
  };

  const warningModal = (
    <ConfirmModal
      open={question !== null}
      onClose={cancel}
      onConfirm={() => void keep()}
      title="Upload this file anyway?"
      description={question?.message ?? ""}
      confirmLabel="Upload anyway"
      cancelLabel="Choose another file"
      loading={keeping}
    />
  );

  return { upload, warningModal, isUploading };
}
