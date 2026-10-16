// The fake server's uploads, profile and stored files (phases.md B6): the mock
// bodies of the adapters that moved to HTTP, on the same in-memory tables as
// the rest of the fake server. The real rules (first bytes, PDF checks,
// compression, access) live in server/src and are tested there.
//
// Stand-in for the server's content check: a PDF under MIN_READABLE_BYTES is
// treated as a scan (a "warning"), like the old mock treated it as unreadable.
// A file whose name contains "refuse-me" is refused, to drive the error path;
// an exam file named "locked" is refused as password-protected.

import type { CandidateProfile, ResumeFile } from "@shared/types";
import { MIN_READABLE_BYTES, scoreResumeGeneral } from "@shared/demo/scoring";
import {
  RESUME_WARNING_QUESTION,
  displayFileName,
  uploadProblem,
  type ConfirmResult,
  type PresignResult,
  type ResumeWarning,
  type UploadKind,
} from "@shared/validation/upload";
import { ApiError } from "../../lib/api/client";
import type { ProfileInput } from "../../lib/api/users";
import { db, nextId } from "./store";
import { fakeExamFileUrl } from "./exams";

/** Where the fake bucket lives (an MSW handler answers its PUTs). */
export const FAKE_STORAGE = "http://storage.test";

interface FakeUpload {
  key: string;
  kind: UploadKind;
  fileName: string;
  sizeBytes: number;
  ownerId: string | null;
  confirmed: boolean;
  claimed: boolean;
  warning: ResumeWarning | null;
}

const uploads = new Map<string, FakeUpload>();

/** Cleared before every test (test/setup.ts). */
export function resetFakeUploads() {
  uploads.clear();
}

export function fakePresign(
  ownerId: string | null,
  body: { kind?: string; fileName?: string; contentType?: string; size?: number }
): PresignResult {
  const kind: UploadKind =
    body.kind === "logo" ? "logo" : body.kind === "exam" ? "exam" : body.kind === "photo" ? "photo" : "resume";
  if (kind === "exam" && db.users.find((u) => u.id === ownerId)?.role !== "recruiter") {
    throw new ApiError("Only a recruiter can upload exam results.", 403, "Sign in as the job's owner.");
  }
  if (kind === "photo" && ownerId && db.users.find((u) => u.id === ownerId)?.role !== "candidate") {
    throw new ApiError("Only a candidate can upload a profile photo.", 403, "Sign in with your candidate account.");
  }
  const problem = uploadProblem(kind, { name: body.fileName ?? "", type: body.contentType ?? "", size: Number(body.size) });
  if (problem) throw new ApiError(problem, 400);
  const key = `tmp/${nextId("upl").replace(/[^a-z0-9]/g, "").padEnd(32, "0")}`;
  uploads.set(key, {
    key,
    kind,
    fileName: displayFileName(body.fileName ?? "file"),
    sizeBytes: Number(body.size),
    ownerId,
    confirmed: false,
    claimed: false,
    warning: null,
  });
  return { key, uploadUrl: `${FAKE_STORAGE}/put/${key}`, headers: { "Content-Type": body.contentType ?? "" } };
}

function findUpload(key: string, actorId: string | null): FakeUpload {
  const upload = uploads.get(key);
  if (!upload || upload.claimed || (upload.ownerId !== null && upload.ownerId !== actorId)) {
    throw new ApiError("We couldn't find that upload.", 404, "Choose the file again.");
  }
  return upload;
}

export function fakeConfirm(actorId: string | null, key: string, acceptWarning?: boolean): ConfirmResult {
  const upload = findUpload(key, actorId);
  if (upload.kind === "exam" && upload.fileName.includes("locked")) {
    uploads.delete(key);
    throw new ApiError("This PDF is password-protected.", 422, "Remove the password and upload it again.");
  }
  if (upload.fileName.includes("refuse-me")) {
    uploads.delete(key);
    throw new ApiError("This PDF is damaged and can't be opened.", 422, "Export your resume again and upload the new file.");
  }
  const warning: ResumeWarning | null = upload.kind === "resume" && upload.sizeBytes < MIN_READABLE_BYTES ? "scanned" : null;
  if (warning && !acceptWarning && !upload.confirmed) {
    return { status: "warning", key, warning, message: RESUME_WARNING_QUESTION[warning] };
  }
  upload.confirmed = true;
  upload.warning = warning;
  return { status: "ok", key, fileName: upload.fileName, sizeBytes: upload.sizeBytes, warning };
}

/** A checked upload is attached to something by the one who made it
 *  (`ownerId` null = a guest, i.e. a signup page). */
export function fakeClaimUpload(key: string, kind: UploadKind, ownerId: string | null): { fileName: string; sizeBytes: number } {
  const upload = findUpload(key, ownerId);
  if (upload.kind !== kind || upload.ownerId !== ownerId) throw new ApiError("We couldn't find that upload.", 404, "Choose the file again.");
  if (!upload.confirmed) throw new ApiError("That file hasn't been checked yet.", 400, "Upload it again.");
  upload.claimed = true;
  return { fileName: upload.fileName, sizeBytes: upload.sizeBytes };
}

/** The name of a checked upload its owner may still attach (B14: an exam file). */
export function fakeUploadName(key: string, kind: UploadKind, ownerId: string): string {
  const upload = findUpload(key, ownerId);
  if (upload.kind !== kind || upload.ownerId !== ownerId) throw new ApiError("We couldn't find that upload.", 404, "Choose the file again.");
  if (!upload.confirmed) throw new ApiError("That file hasn't been checked yet.", 400, "Upload it again.");
  return upload.fileName;
}

/** A checked upload made directly — for a test that doesn't go through the picker. */
export function fakeCheckedUpload(ownerId: string, kind: UploadKind, fileName: string): string {
  const { key } = fakePresign(ownerId, { kind, fileName, contentType: "", size: 1000 });
  fakeConfirm(ownerId, key, true);
  return key;
}

/** A signup (B7) claims the guest upload made on its page. */
export const fakeClaimGuestUpload = (key: string, kind: UploadKind) => fakeClaimUpload(key, kind, null);

export function fakeDiscard(actorId: string | null, key: string) {
  const upload = uploads.get(key);
  if (upload && !upload.claimed && (upload.ownerId === null || upload.ownerId === actorId)) uploads.delete(key);
}

// ------------------------------------------------------------ profile ---

const emptyProfile = (userId: string): CandidateProfile => ({
  userId,
  headline: "",
  location: "",
  phone: "",
  skills: [],
  linkedIn: "",
  portfolio: "",
  resume: null,
});

/** GET /api/me/profile */
export function fakeGetProfile(userId: string): CandidateProfile {
  const existing = db.profiles.find((p) => p.userId === userId);
  return structuredClone(existing ?? emptyProfile(userId));
}

/** PATCH /api/me/profile */
export function fakeUpdateProfile(userId: string, input: ProfileInput): CandidateProfile {
  let profile = db.profiles.find((p) => p.userId === userId);
  if (!profile) {
    profile = { userId, ...input, resume: null };
    db.profiles.push(profile);
  } else {
    Object.assign(profile, input);
  }
  return structuredClone(profile);
}

function scored(resume: ResumeFile): ResumeFile {
  if (resume.warning === "scanned") return { ...resume, generalScore: null, generalFeedback: null, scoredAt: null };
  const s = scoreResumeGeneral(resume, true);
  // The real server also reads a headline and skills from the file (B13d); the fake finds none.
  return { ...resume, generalScore: s.score, generalFeedback: s.feedback, scoredAt: new Date().toISOString(), found: { headline: null, skills: [] } };
}

/** PUT /api/me/photo { key } (key null = DELETE /api/me/photo) — B19, D4. */
export function fakeSetPhoto(userId: string, key: string | null): CandidateProfile {
  let photoKey: string | null = null;
  if (key) {
    const upload = findUpload(key, userId);
    if (upload.ownerId !== userId || upload.kind !== "photo" || !upload.confirmed || upload.claimed) {
      throw new ApiError("We couldn't find that upload.", 404, "Choose the file again.");
    }
    upload.claimed = true;
    photoKey = `photos/${userId}/${key.slice(4, 28)}.webp`;
  }
  let profile = db.profiles.find((p) => p.userId === userId);
  if (!profile) {
    profile = { ...emptyProfile(userId) };
    db.profiles.push(profile);
  }
  profile.photoKey = photoKey;
  return structuredClone(profile);
}

/** PUT /api/me/resume { key } */
export function fakeSetResume(userId: string, key: string): ResumeFile {
  const upload = findUpload(key, userId);
  if (upload.ownerId !== userId || upload.kind !== "resume") {
    throw new ApiError("We couldn't find that upload.", 404, "Choose the file again.");
  }
  if (!upload.confirmed) throw new ApiError("That file hasn't been checked yet.", 400, "Upload it again.");
  upload.claimed = true;
  const resume = scored({
    key: `resumes/${userId}/${key.slice(4, 28)}.pdf`,
    fileName: upload.fileName,
    sizeBytes: upload.sizeBytes,
    uploadedAt: new Date().toISOString(),
    warning: upload.warning,
  });
  let profile = db.profiles.find((p) => p.userId === userId);
  if (!profile) {
    profile = { ...emptyProfile(userId), resume };
    db.profiles.push(profile);
  } else {
    profile.resume = resume;
  }
  return structuredClone(resume);
}

/** POST /api/me/resume/score */
export function fakeRescore(userId: string): ResumeFile {
  const profile = db.profiles.find((p) => p.userId === userId);
  if (!profile?.resume) throw new ApiError("There's no resume on file to analyze.", 404, "Upload a resume first.");
  if (profile.resume.warning === "scanned") {
    throw new ApiError(
      "We couldn't read any text in this PDF.",
      422,
      "Scanned or image-only PDFs aren't supported yet — upload a PDF exported from a text editor."
    );
  }
  profile.resume = scored(profile.resume);
  return structuredClone(profile.resume);
}

// --------------------------------------------------------------- files ---

/** GET /api/files/<key>?as=json — the owner, or the recruiter/admin of a job it was sent to. */
export function fakeFileUrl(actorId: string, key: string, download: boolean): { url: string } {
  const exam = fakeExamFileUrl(actorId, key);
  if (exam) return exam;
  const own = db.profiles.some((p) => p.userId === actorId && p.resume?.key === key);
  const actor = db.users.find((u) => u.id === actorId);
  const viaApplication = db.applications.some((a) => {
    if (a.resume?.key !== key) return false;
    if (a.candidateId === actorId) return true;
    const job = db.jobs.find((j) => j.id === a.jobId);
    return Boolean(job && (job.postedByRecruiterId === actorId || (actor?.role === "admin" && job.companyId === actor.companyId)));
  });
  const exists = own || db.applications.some((a) => a.resume?.key === key) || db.profiles.some((p) => p.resume?.key === key);
  if (!exists) throw new ApiError("This file is no longer available.", 404, "It may have been replaced or removed.");
  if (!own && !viaApplication) throw new ApiError("You don't have access to this file.", 403, "Go back to your dashboard.");
  return { url: `${FAKE_STORAGE}/get/${key}?disposition=${download ? "attachment" : "inline"}` };
}
