// One upload flow for every file picker (profile, apply, the signups):
// upload → the server's checks → and, when the server has a doubt about the
// file, the "upload anyway?" question (owner decision 2026-10-03: a doubtful
// resume is a warning the person may override, never a silent refusal).
//
//   const { upload, warningModal } = useFileUpload("resume");
//   const file = await upload(picked, setProgress);   // null = they cancelled
//   …render {warningModal} once in the component.
//
// A REFUSED file (not a PDF, damaged, password-protected…) throws an ApiError
// with what is wrong and what to do — show it like any other error.

import { useCallback, useState } from "react";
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

  const upload = useCallback(
    async (file: File, onProgress: (percent: number) => void, signal?: AbortSignal): Promise<UploadedFile | null> => {
      const outcome = await uploadFile(kind, file, onProgress, signal);
      if (outcome.status === "ok") return outcome.file;
      // Held on the server until the person answers.
      return new Promise<UploadedFile | null>((resolve, reject) => {
        setQuestion({ key: outcome.key, message: outcome.message, resolve, reject });
      });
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

  return { upload, warningModal };
}
