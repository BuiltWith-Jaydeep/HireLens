// Auth endpoints — frontend-phase mock of the real JWT login/signup.
//
// Both read and write the LIVE in-memory users (not the seed list), so an
// admin's edits, admin-created recruiters and signed-up candidates all work.
// Rules (prd.md §3): only candidates can sign up; recruiters are created by an
// admin; the admin is seeded.
//
// Passwords: accounts created in this session (signed-up candidates, and
// recruiters with an admin-issued temporary password) must use that exact
// password. Seeded demo accounts accept any password of 6+ characters.
// TODO(backend): bcrypt hashes, httpOnly JWT cookie, rate-limited login.

import type { User } from "../../types";
import { scoreResumeGeneral } from "../scoring";
import { ApiError, clone, latency, maybeFail, nextId } from "./client";
import { db } from "./store";

/** Older demo emails still accepted by the login form. */
const DEMO_ALIASES: Record<string, string> = {
  "recruiter@hirelens.com": "u-rec-1",
  "recruiter@example.com": "u-rec-1",
  "admin@hirelens.com": "u-admin-1",
  "admin@example.com": "u-admin-1",
  "candidate@hirelens.com": "u-cand-1",
  "candidate@example.com": "u-cand-1",
  "user@example.com": "u-cand-1",
};

const invalid = () =>
  new ApiError(
    "Invalid credentials.",
    401,
    "Check your email and password, or use one of the demo logins (e.g. amit@hirelens.com / Password1!)."
  );

/** POST /api/auth/login */
export async function signInWithPassword(email: string, password: string): Promise<User> {
  await latency(380, 520);
  const norm = email.trim().toLowerCase();
  const aliasId = DEMO_ALIASES[norm];
  const user = db.users.find((u) => !u.deletedAt && (aliasId ? u.id === aliasId : u.email.toLowerCase() === norm));
  if (!user) throw invalid();

  const stored = db.passwords[user.id];
  if (stored != null ? password !== stored : password.length < 6) throw invalid();

  // UML 3.2.2: checked only after the password matched, so an account's
  // status never leaks to a bad guess.
  if (user.status === "disabled") {
    throw new ApiError(
      "This account has been disabled, so you can't log in.",
      403,
      "Contact your HireLens admin to have it re-enabled."
    );
  }
  // An invited recruiter's first login activates the account.
  if (user.status === "invited") user.status = "active";
  return clone(user);
}

export interface CandidateSignupInput {
  firstName: string;
  surname: string;
  email: string;
  mobile: string;
  password: string;
  location: string;
  jobTitle?: string;
  skills: string[];
  linkedIn?: string;
  portfolio?: string;
  resume?: { fileName: string; sizeBytes: number } | null;
}

/** POST /api/auth/signup — candidates only; the role is set here, never by
 *  the client. Creates the account, the profile and (if given) the resume
 *  with its general AI score. */
export async function registerCandidate(input: CandidateSignupInput): Promise<User> {
  await latency(900, 1400);
  maybeFail("create your account", "Your details are still filled in — try again.");

  const email = input.email.trim().toLowerCase();
  if (db.users.some((u) => !u.deletedAt && u.email.toLowerCase() === email)) {
    throw new ApiError(
      "An account with this email already exists.",
      409,
      "Log in instead, or sign up with a different email."
    );
  }

  const now = new Date().toISOString();
  const user: User = {
    id: nextId("u-cand"),
    name: [input.firstName, input.surname].map((s) => s.trim()).filter(Boolean).join(" "),
    email,
    role: "candidate",
    status: "active",
    phone: input.mobile,
    createdAt: now,
  };
  db.users.unshift(user);
  db.passwords[user.id] = input.password;

  let resume = null;
  if (input.resume) {
    resume = {
      key: `resumes/${user.id}-${Date.now()}.pdf`,
      fileName: input.resume.fileName,
      sizeBytes: input.resume.sizeBytes,
      uploadedAt: now,
      generalScore: null as number | null,
      generalFeedback: null as string[] | null,
      scoredAt: null as string | null,
    };
    try {
      const scored = scoreResumeGeneral(input.resume);
      resume.generalScore = scored.score;
      resume.generalFeedback = scored.feedback;
      resume.scoredAt = now;
    } catch {
      // Unreadable PDF: kept unscored; the profile page offers a retry.
    }
  }
  db.profiles.push({
    userId: user.id,
    headline: input.jobTitle?.trim() ?? "",
    location: input.location.trim(),
    phone: input.mobile,
    skills: input.skills,
    linkedIn: input.linkedIn ?? "",
    portfolio: input.portfolio ?? "",
    resume,
  });
  return clone(user);
}
