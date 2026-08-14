// User endpoints — Admin's User Management, plus the candidate profile.
//
// ACCESS-CONTROL CRITICAL (prd.md §3, Scenario E): creating a Recruiter exists
// ONLY here, behind the Admin panel. Candidates self-register; the single Admin
// is seeded directly in the database. There is deliberately no createAdmin().

import type { CandidateProfile, ResumeFile, User } from "../../types";
import { ApiError, clone, latency, maybeFail, nextId } from "./client";
import { db } from "./store";

/** GET /api/admin/users */
export async function getUsers(): Promise<User[]> {
  await latency();
  maybeFail("load the user list", "Retry in a moment.");

  const rows = [...db.users].sort(
    (a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)
  );
  return clone(rows);
}

export interface CreateRecruiterInput {
  name: string;
  email: string;
}

/** POST /api/admin/recruiters — the ONLY path that creates a recruiter. */
export async function createRecruiter(
  input: CreateRecruiterInput
): Promise<User> {
  await latency(480, 860);
  maybeFail("create this account", "Your details were kept — try again.");

  const email = input.email.trim().toLowerCase();
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    throw new ApiError(
      "That email address is already in use.",
      409,
      "Use a different email, or check the existing user in the list below."
    );
  }

  const user: User = {
    id: nextId("u-rec"),
    name: input.name.trim(),
    email,
    // Role is assigned by the server, never chosen by the client.
    role: "recruiter",
    status: "invited",
    createdAt: new Date().toISOString(),
  };
  db.users.unshift(user);
  return clone(user);
}

/** GET /api/me/profile */
export async function getProfile(userId: string): Promise<CandidateProfile> {
  await latency(300, 560);
  maybeFail("load your profile", "Retry in a moment.");

  const existing = db.profiles.find((p) => p.userId === userId);
  if (existing) return clone(existing);

  // A candidate who has never saved a profile still gets a valid empty shape,
  // so the page renders its empty state rather than erroring.
  return {
    userId,
    headline: "",
    location: "",
    phone: "",
    skills: [],
    linkedIn: "",
    portfolio: "",
    resume: null,
  };
}

export type ProfileInput = Omit<CandidateProfile, "userId" | "resume">;

/** PATCH /api/me/profile */
export async function updateProfile(
  userId: string,
  input: ProfileInput
): Promise<CandidateProfile> {
  await latency(420, 760);
  maybeFail("save your profile", "Your changes were kept — try again.");

  let profile = db.profiles.find((p) => p.userId === userId);
  if (!profile) {
    profile = { userId, ...input, resume: null };
    db.profiles.push(profile);
  } else {
    Object.assign(profile, input);
  }
  return clone(profile);
}

/** PUT /api/me/resume — replaces the resume on file. */
export async function updateResume(
  userId: string,
  file: { fileName: string; sizeBytes: number }
): Promise<ResumeFile> {
  await latency(500, 900);
  maybeFail("upload your resume", "Check the file and try again.");

  const resume: ResumeFile = {
    key: `resumes/${userId}-${Date.now()}.pdf`,
    fileName: file.fileName,
    sizeBytes: file.sizeBytes,
    uploadedAt: new Date().toISOString(),
  };

  let profile = db.profiles.find((p) => p.userId === userId);
  if (!profile) {
    profile = {
      userId,
      headline: "",
      location: "",
      phone: "",
      skills: [],
      resume,
    };
    db.profiles.push(profile);
  } else {
    profile.resume = resume;
  }
  return clone(resume);
}
