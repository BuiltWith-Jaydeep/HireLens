// File uploads (phases.md B6): the browser sends the file STRAIGHT to storage
// (Backblaze B2) on a presigned URL — never through the API — and the server
// then checks what really arrived.
//
//   1. validate here (name, type, size) — a wrong file is refused instantly;
//   2. POST /api/uploads/presign  → a one-file upload URL;
//   3. PUT the bytes to that URL, with real progress (rules.md Rule 12);
//   4. POST /api/uploads/confirm  → the server reads the file: refused (an
//      ApiError with what's wrong and what to do), accepted, or a WARNING the
//      person must answer ("upload anyway?").
//
// A page asks through features/upload/useFileUpload, which also shows the
// warning question.

import {
  MAX_LOGO_BYTES,
  MAX_RESUME_BYTES,
  declaredType,
  logoProblem,
  resumeProblem,
  uploadProblem,
  type ConfirmResult,
  type PresignResult,
  type ResumeWarning,
  type UploadKind,
} from "@shared/validation/upload";
import { ApiError } from "./client";
import { http, NETWORK_ERROR_MESSAGE } from "./http";

export { MAX_LOGO_BYTES, MAX_RESUME_BYTES };
export const RESUME_ACCEPT = "application/pdf,.pdf";
export const LOGO_ACCEPT = "image/png,image/jpeg,image/webp";

export interface FileValidationResult {
  ok: boolean;
  /** Human-readable reason, ready to render inline (rules.md Rule 9). */
  error?: string;
}

const result = (problem: string | null): FileValidationResult => (problem ? { ok: false, error: problem } : { ok: true });

/** Validate BEFORE any upload starts, so the user learns immediately. */
export function validateResume(file: File): FileValidationResult {
  return result(resumeProblem(file));
}

export function validateLogo(file: File): FileValidationResult {
  return result(logoProblem(file));
}

/** A file the server has checked and is holding, ready to be attached. */
export interface UploadedFile {
  /** The temporary storage key — what the next request (save profile, apply, sign up) sends. */
  key: string;
  fileName: string;
  /** The stored size (after compression — usually smaller than the file picked). */
  sizeBytes: number;
  warning: ResumeWarning | null;
}

export type UploadOutcome =
  | { status: "ok"; file: UploadedFile }
  /** The file is held until the person answers: acceptUpload(key) or discardUpload(key). */
  | { status: "warning"; key: string; warning: ResumeWarning; message: string };

/** PUT the bytes to storage. XHR, because fetch can't report upload progress. */
function putToStorage(
  url: string,
  headers: Record<string, string>,
  file: File,
  onProgress: (percent: number) => void,
  signal?: AbortSignal
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (e) => {
      // 99 until the server has answered: "100%" means done, not "sent".
      if (e.lengthComputable) onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new ApiError("The upload was refused by storage.", xhr.status, "Choose the file again and retry."));
    };
    xhr.onerror = () => reject(new ApiError(NETWORK_ERROR_MESSAGE, 0));
    xhr.onabort = () => reject(new ApiError("Upload cancelled.", 0));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}

function toOutcome(answer: ConfirmResult): UploadOutcome {
  if (answer.status === "warning") return answer;
  const { key, fileName, sizeBytes, warning } = answer;
  return { status: "ok", file: { key, fileName, sizeBytes, warning } };
}

/**
 * Upload one file and have the server check it.
 * Works signed in or not (the signups upload before an account exists).
 * @param onProgress called with an integer percentage, 0 → 100
 */
export async function uploadFile(
  kind: UploadKind,
  file: File,
  onProgress: (percent: number) => void,
  signal?: AbortSignal
): Promise<UploadOutcome> {
  const problem = uploadProblem(kind, file);
  if (problem) throw new ApiError(problem, 400);

  onProgress(0);
  const presigned = await http.post<PresignResult>(
    "/uploads/presign",
    { kind, fileName: file.name, contentType: declaredType(kind, file), size: file.size },
    { auth: false, signal }
  );
  await putToStorage(presigned.uploadUrl, presigned.headers, file, onProgress, signal);
  const outcome = toOutcome(await http.post<ConfirmResult>("/uploads/confirm", { key: presigned.key }, { auth: false, signal }));
  onProgress(100);
  return outcome;
}

export const uploadResume = (file: File, onProgress: (percent: number) => void, signal?: AbortSignal) =>
  uploadFile("resume", file, onProgress, signal);

export const uploadLogo = (file: File, onProgress: (percent: number) => void, signal?: AbortSignal) =>
  uploadFile("logo", file, onProgress, signal);

/** An exam results file (B14): uploaded and checked by its content. Returns the
 *  temporary key the import (or the PDF reader) is given. */
export async function uploadExamFile(file: File, onProgress: (percent: number) => void, signal?: AbortSignal): Promise<string> {
  const outcome = await uploadFile("exam", file, onProgress, signal);
  // An exam file has no "upload anyway?" question: it is accepted or refused.
  if (outcome.status !== "ok") throw new ApiError("We couldn't keep that file.", 409, "Choose the file again.");
  return outcome.file.key;
}

/** "Upload anyway": keep a file the server had a doubt about. */
export async function acceptUpload(key: string): Promise<UploadedFile> {
  const answer = toOutcome(
    await http.post<ConfirmResult>("/uploads/confirm", { key, acceptWarning: true }, { auth: false })
  );
  if (answer.status !== "ok") throw new ApiError("We couldn't keep that file.", 409, "Choose the file again.");
  return answer.file;
}

/** The person cancelled: the held file is deleted now, not at the nightly sweep. */
export async function discardUpload(key: string): Promise<void> {
  await http.post<void>("/uploads/discard", { key }, { auth: false }).catch(() => undefined);
}

// ------------------------------------------------------- stored files ---

/** A one-minute link to a stored file the signed-in user may read. */
export async function getFileUrl(key: string, options: { download?: boolean } = {}): Promise<string> {
  const { url } = await http.get<{ url: string }>(`/files/${key}`, {
    query: { as: "json", download: options.download ? 1 : undefined },
  });
  return url;
}

/**
 * Preview (a new tab) or download a stored file. The tab is opened first, in
 * the click itself — a tab opened after the request would be blocked as a popup.
 */
export async function openStoredFile(key: string, options: { download?: boolean } = {}): Promise<void> {
  const tab = options.download ? null : window.open("", "_blank");
  try {
    const url = await getFileUrl(key, options);
    if (tab) {
      // The tab we opened must not be able to reach back to this page.
      tab.opener = null;
      tab.location.replace(url);
    } else {
      const link = document.createElement("a");
      link.href = url;
      link.rel = "noopener";
      // A blocked preview tab (window.open returned null) must never navigate
      // THIS page away (audit CL-013): open the file in a new tab instead.
      // A download answers with Content-Disposition, so it stays on the page.
      if (!options.download) link.target = "_blank";
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  } catch (err) {
    tab?.close();
    throw err;
  }
}

/** An <img> address for a stored picture (a candidate's photo, B19 D4): the
 *  server checks who is asking, then redirects to a one-minute link. */
export function photoSrc(key: string): string {
  return `${String(import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "")}/files/${key}`;
}
