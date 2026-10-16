// File-upload rules shared by the browser (before upload) and the server
// (presign, again — the browser can be bypassed). phases.md B6.
//
// These check only what a file CLAIMS to be: its name, reported type and
// size. What it really is — the first bytes, whether it opens, whether it
// reads like a resume — is checked by the server once the bytes are in
// storage (server/src/lib/files/).

import { z } from "zod";

export type UploadKind = "resume" | "logo" | "exam" | "photo";

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
export const MAX_RESUME_PAGES = 5;
export const MAX_LOGO_BYTES = 1024 * 1024;
/** A candidate's profile photo (B19, D4): the logo's formats and size. */
export const MAX_PHOTO_BYTES = MAX_LOGO_BYTES;
/** An exam results file (Excel, CSV or PDF) a recruiter imports (B14). */
export const MAX_EXAM_BYTES = 10 * 1024 * 1024;
/** A display name longer than this is cut, not refused. */
export const MAX_FILE_NAME = 120;

export const RESUME_TYPES = ["application/pdf"] as const;
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

const RESUME_EXT = [".pdf"];
const LOGO_EXT = [".png", ".jpg", ".jpeg", ".webp"];

/** What an exam results file is declared as — always from its extension. */
export const EXAM_TYPE_BY_EXT: Record<string, string> = {
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xls": "application/vnd.ms-excel",
  ".csv": "text/csv",
  ".pdf": "application/pdf",
};

const LOGO_TYPE_BY_EXT: Record<string, (typeof LOGO_TYPES)[number]> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

export interface FileMeta {
  name: string;
  /** The type the browser reports (may be empty). */
  type: string;
  size: number;
}

const extOf = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot).toLowerCase();
};

const megabytes = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);

/** Why this file can't be uploaded as a resume, or null when it can. */
export function resumeProblem(file: FileMeta): string | null {
  const typeOk = (RESUME_TYPES as readonly string[]).includes(file.type) || RESUME_EXT.includes(extOf(file.name));
  if (!typeOk) return "That file isn't a PDF. Please upload your resume as a PDF file.";
  if (file.size > MAX_RESUME_BYTES) return `That file is ${megabytes(file.size)} MB — please upload a PDF under 5 MB.`;
  if (file.size <= 0) return "That file appears to be empty. Please choose another PDF.";
  return null;
}

/** Why this file can't be uploaded as a company logo, or null when it can. */
export function logoProblem(file: FileMeta): string | null {
  const typeOk = (LOGO_TYPES as readonly string[]).includes(file.type) || LOGO_EXT.includes(extOf(file.name));
  if (!typeOk) return "Use a PNG, JPG or WebP image.";
  if (file.size > MAX_LOGO_BYTES) return "Keep the logo under 1 MB.";
  if (file.size <= 0) return "That file appears to be empty. Please choose another image.";
  return null;
}

/** Why this file can't be uploaded as a profile photo, or null when it can. */
export function photoProblem(file: FileMeta): string | null {
  const typeOk = (LOGO_TYPES as readonly string[]).includes(file.type) || LOGO_EXT.includes(extOf(file.name));
  if (!typeOk) return "Use a PNG, JPG or WebP image.";
  if (file.size > MAX_PHOTO_BYTES) return "Keep the photo under 1 MB.";
  if (file.size <= 0) return "That file appears to be empty. Please choose another image.";
  return null;
}

/** Why this file can't be imported as exam results, or null when it can.
 *  Checked before anything is read, so the recruiter learns immediately. */
export function examFileProblem(file: Pick<FileMeta, "name" | "size">): string | null {
  if (!EXAM_TYPE_BY_EXT[extOf(file.name)]) {
    return "That file type isn't supported. Upload an Excel (.xlsx, .xls), CSV or PDF export — a photo of a result sheet must be saved as a PDF first.";
  }
  if (file.size <= 0) return "That file is empty. Export the results again and upload the new file.";
  if (file.size > MAX_EXAM_BYTES) return `That file is ${megabytes(file.size)} MB — the limit is 10 MB.`;
  return null;
}

export const uploadProblem = (kind: UploadKind, file: FileMeta) =>
  kind === "resume"
    ? resumeProblem(file)
    : kind === "logo"
      ? logoProblem(file)
      : kind === "photo"
        ? photoProblem(file)
        : examFileProblem(file);

/** The type to declare for an upload: what the browser reported, else the extension's. */
export function declaredType(kind: UploadKind, file: Pick<FileMeta, "name" | "type">): string {
  if (kind === "resume") return "application/pdf";
  if (kind === "exam") return EXAM_TYPE_BY_EXT[extOf(file.name)] ?? file.type;
  if ((LOGO_TYPES as readonly string[]).includes(file.type)) return file.type;
  return LOGO_TYPE_BY_EXT[extOf(file.name)] ?? file.type;
}

/** The name as it is stored and shown: no control characters, no path, bounded. */
export function displayFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, "").replace(/^.*[\\/]/, "").trim();
  if (clean.length <= MAX_FILE_NAME) return clean;
  const ext = extOf(clean);
  return clean.slice(0, MAX_FILE_NAME - ext.length) + ext;
}

// ------------------------------------------------------------ requests ---

/** POST /api/uploads/presign */
export const presignSchema = z
  .object({
    kind: z.enum(["resume", "logo", "exam", "photo"], { error: "Choose what you are uploading." }),
    fileName: z.string({ error: "The file needs a name." }).max(1000, "That file name is too long."),
    contentType: z.string({ error: "The file's type is missing." }).max(100),
    size: z.number({ error: "The file's size is missing." }).int("The file's size isn't valid."),
  })
  .superRefine((value, ctx) => {
    const problem = uploadProblem(value.kind, { name: value.fileName, type: value.contentType, size: value.size });
    if (problem) ctx.addIssue({ code: "custom", message: problem });
    else if (!displayFileName(value.fileName)) ctx.addIssue({ code: "custom", message: "The file needs a name." });
  });
export type PresignInput = z.infer<typeof presignSchema>;

export const uploadKey = z
  .string({ error: "The upload is missing." })
  .regex(/^tmp\/[a-z0-9]{20,64}$/, "That upload isn't valid.");

/** POST /api/uploads/confirm */
export const confirmUploadSchema = z.object({
  key: uploadKey,
  /** True once the person chose "upload anyway" on a warning. */
  acceptWarning: z.boolean().optional(),
});
export type ConfirmUploadInput = z.infer<typeof confirmUploadSchema>;

/** POST /api/uploads/discard · PUT /api/me/resume */
export const uploadKeySchema = z.object({ key: uploadKey });

// ------------------------------------------------------------- answers ---

export interface PresignResult {
  key: string;
  /** PUT the file here, with exactly these headers. */
  uploadUrl: string;
  headers: Record<string, string>;
}

/** Why a stored resume carries a badge (owner decision 2026-10-03). */
export type ResumeWarning = "scanned" | "not-resume" | "several-people";

export const RESUME_WARNING_LABEL: Record<ResumeWarning, string> = {
  scanned: "Scanned — text unreadable",
  "not-resume": "May not be a resume",
  "several-people": "May hold several resumes",
};

/** What the candidate is asked before a doubtful file is kept. */
export const RESUME_WARNING_QUESTION: Record<ResumeWarning, string> = {
  scanned: "We can't read the text in this PDF — it looks like a scan or a photo. It will be stored without an AI score.",
  "not-resume": "This doesn't look like a resume. A resume usually has your contact details and sections such as Education, Experience or Skills.",
  "several-people": "This file seems to hold more than one person's resume. Upload a file with only your own.",
};

export type ConfirmResult =
  | { status: "ok"; key: string; fileName: string; sizeBytes: number; warning: ResumeWarning | null }
  | { status: "warning"; key: string; warning: ResumeWarning; message: string };
