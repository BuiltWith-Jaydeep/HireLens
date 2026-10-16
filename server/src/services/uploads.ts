// Uploads (phases.md B6): the browser sends a file straight to storage, the
// server then reads it once to check it and keep the smallest faithful copy.
//
//   presign  → an Upload row + a URL the bucket accepts ONE exact file on
//   (browser PUTs the bytes to storage)
//   confirm  → first bytes, content, compression; a refused file is deleted
//   claim    → whoever owns the result (the profile's resume, a signup's resume
//              or logo, a company's logo, an exam import) copies it to its
//              final key
//
// Every upload lands under tmp/ first. Nothing under tmp/ is ever served.
import { createHash, randomBytes } from "node:crypto";
import {
  MAX_EXAM_BYTES,
  MAX_LOGO_BYTES,
  MAX_PHOTO_BYTES,
  MAX_RESUME_BYTES,
  RESUME_WARNING_QUESTION,
  declaredType,
  displayFileName,
  type ConfirmResult,
  type ConfirmUploadInput,
  type PresignInput,
  type PresignResult,
} from "@shared/validation/upload.js";
import type { Upload } from "../generated/prisma/client.js";
import { prisma } from "../lib/db.js";
import { enums, type UploadKind } from "../lib/enums.js";
import { HttpError } from "../lib/errors.js";
import { inspectExamFile } from "../lib/files/examFile.js";
import { inspectLogo } from "../lib/files/logoImage.js";
import { inspectResume } from "../lib/files/resumePdf.js";
import {
  UPLOAD_GUEST_RULE,
  UPLOAD_USER_RULE,
  limitKey,
  spend,
} from "../lib/rateLimit.js";
import { storage } from "../lib/storage.js";
import type { Actor } from "../middleware/requireAuth.js";

/** An upload is swept after this, claimed or not (services/sweep.ts, the daily run). */
const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;

const MAX_BYTES: Record<UploadKind, number> = {
  resume: MAX_RESUME_BYTES,
  logo: MAX_LOGO_BYTES,
  exam: MAX_EXAM_BYTES,
  photo: MAX_PHOTO_BYTES,
};

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
/** 32 random characters (about 160 bits): a key can't be guessed. */
export function randomKeyPart(length = 32): string {
  let out = "";
  while (out.length < length) {
    for (const byte of randomBytes(length)) {
      if (byte < 252 && out.length < length) out += ALPHABET[byte % 36];
    }
  }
  return out;
}

export const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** A resume is always served as a PDF, so its name says so too ("cv" → "cv.pdf"). */
export function storedName(kind: UploadKind, fileName: string): string {
  const name = displayFileName(fileName);
  return kind === "resume" && !/\.pdf$/i.test(name) ? `${name}.pdf` : name;
}

const notFound = () => new HttpError(404, "We couldn't find that upload.", "Choose the file again.");

async function countUpload(actor: Actor | null, ip: string): Promise<void> {
  const key = actor ? limitKey.uploadUser(actor.id) : limitKey.uploadIp(ip);
  await spend(
    [[key, actor ? UPLOAD_USER_RULE : UPLOAD_GUEST_RULE]],
    () => new HttpError(429, "Too many uploads in a short time.", "Wait a few minutes and try again.")
  );
}

/** POST /api/uploads/presign — the input was already checked by presignSchema. */
export async function presignUpload(input: PresignInput, actor: Actor | null, ip: string): Promise<PresignResult> {
  // Exam results are imported by a recruiter into their own job (B14) — never by a guest.
  if (input.kind === "exam" && actor?.role !== "recruiter") {
    throw new HttpError(403, "Only a recruiter can upload exam results.", "Sign in as the job's owner.");
  }
  // A profile photo is a candidate's (B19, D4): at signup (a guest) or on the profile.
  if (input.kind === "photo" && actor && actor.role !== "candidate") {
    throw new HttpError(403, "Only a candidate can upload a profile photo.", "Sign in with your candidate account.");
  }
  await countUpload(actor, ip);
  const key = `tmp/${randomKeyPart()}`;
  const contentType = declaredType(input.kind, { name: input.fileName, type: input.contentType });
  await prisma.upload.create({
    data: {
      key,
      kind: enums.uploadKind.toDb(input.kind),
      contentType,
      sizeBytes: input.size,
      fileName: storedName(input.kind, input.fileName),
      ownerId: actor?.id ?? null,
      expiresAt: new Date(Date.now() + UPLOAD_TTL_MS),
    },
  });
  const { url, headers } = await storage().presignPut(key, { contentType, size: input.size });
  return { key, uploadUrl: url, headers };
}

/**
 * The upload this caller may act on. A signed-in user's upload is theirs
 * alone; a guest's upload (signup) is held by its unguessable key.
 */
async function findUpload(key: string, actor: Actor | null): Promise<Upload> {
  const row = await prisma.upload.findUnique({ where: { key } });
  if (!row || row.claimedAt || row.expiresAt <= new Date()) throw notFound();
  if (row.ownerId !== null && row.ownerId !== actor?.id) throw notFound();
  return row;
}

export async function removeUpload(key: string): Promise<void> {
  await storage().delete(key);
  await prisma.upload.deleteMany({ where: { key, claimedAt: null } });
}

function confirmed(row: Upload): ConfirmResult {
  return {
    status: "ok",
    key: row.key,
    fileName: row.fileName,
    sizeBytes: row.sizeBytes,
    warning: row.warning ? enums.resumeWarning.fromDb(row.warning) : null,
  };
}

/** POST /api/uploads/confirm */
export async function confirmUpload(input: ConfirmUploadInput, actor: Actor | null): Promise<ConfirmResult> {
  const row = await findUpload(input.key, actor);
  if (row.confirmedAt) return confirmed(row);

  const kind = enums.uploadKind.fromDb(row.kind);
  const stored = await storage().head(row.key);
  if (!stored) {
    throw new HttpError(400, "The file didn't finish uploading.", "Choose the file and try again.");
  }
  // The bucket only accepts the size that was presigned; this is the second lock.
  if (stored.size > MAX_BYTES[kind]) {
    await removeUpload(row.key);
    throw new HttpError(400, "That file is too large.", "Choose a smaller file.");
  }
  const original = await storage().get(row.key, MAX_BYTES[kind]);
  if (!original) throw new HttpError(400, "The file didn't finish uploading.", "Choose the file and try again.");

  const result =
    kind === "resume"
      ? await inspectResume(original)
      : kind === "logo" || kind === "photo"
        ? await inspectLogo(original) // a photo gets the logo's check and re-encoding (512 px WebP, no EXIF)
        : await inspectExamFile(original, row.contentType);
  if (!result.ok) {
    // A refused file is never kept.
    await removeUpload(row.key);
    throw new HttpError(422, result.message, result.action);
  }

  const warning = "warning" in result ? result.warning : null;
  if (warning && !input.acceptWarning) {
    // Kept only until the person answers; cancelling discards it.
    return { status: "warning", key: row.key, warning, message: RESUME_WARNING_QUESTION[warning] };
  }

  const contentType = "contentType" in result ? result.contentType : row.contentType;
  if (result.bytes !== original) await storage().put(row.key, result.bytes, contentType);
  const saved = await prisma.upload.update({
    where: { key: row.key },
    data: {
      confirmedAt: new Date(),
      sizeBytes: result.bytes.length,
      // Of the file as it was uploaded: the same file is recognised again whatever compression does.
      sha256: sha256(original),
      contentType,
      warning: warning ? enums.resumeWarning.toDb(warning) : null,
      addressesAi: "addressesAi" in result && result.addressesAi,
    },
  });
  return confirmed(saved);
}

/** POST /api/uploads/discard — the person cancelled; the file goes at once. */
export async function discardUpload(key: string, actor: Actor | null): Promise<void> {
  const row = await prisma.upload.findUnique({ where: { key } });
  // Already gone, claimed, or someone else's: nothing to do, and nothing to reveal.
  if (!row || row.claimedAt || (row.ownerId !== null && row.ownerId !== actor?.id)) return;
  await removeUpload(key);
}

/**
 * Copy a checked upload to its final key. Two requests with one upload (a
 * double click): the winner claims it and removes the temporary file, so the
 * other's copy finds nothing — that is the same "couldn't find that upload" as
 * the claim itself gives (audit GB-009), not a 500. Any other storage error is
 * passed on as it is.
 */
export async function copyUpload(fromKey: string, toKey: string): Promise<void> {
  try {
    await storage().copy(fromKey, toKey);
  } catch (err) {
    const row = await prisma.upload.findUnique({ where: { key: fromKey }, select: { claimedAt: true } });
    if (!row || row.claimedAt) throw notFound();
    throw err;
  }
}

/**
 * A checked upload of `kind` that `ownerId` may now attach to something.
 * The caller copies it to its final key and marks it claimed in ITS transaction.
 */
export async function confirmedUpload(key: string, kind: UploadKind, ownerId: string | null): Promise<Upload> {
  const row = await prisma.upload.findUnique({ where: { key } });
  if (
    !row ||
    row.claimedAt ||
    row.expiresAt <= new Date() ||
    row.ownerId !== ownerId ||
    enums.uploadKind.fromDb(row.kind) !== kind
  ) {
    throw notFound();
  }
  if (!row.confirmedAt || !row.sha256) {
    throw new HttpError(400, "That file hasn't been checked yet.", "Upload it again.");
  }
  return row;
}
