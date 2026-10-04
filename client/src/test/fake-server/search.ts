// The fake server's search (phases.md B13a + B13b). The real rules — who may
// search what, the numbers, the limits — live in server/src/services/search.ts
// and are tested there with Supertest. Here a search is a simple word match,
// so the client tests need no vectors: "by meaning" finds an application whose
// AI summary, feedback or cover note contains the words.

import type { ApplicantSearch, CandidateHit, CandidateSearchPage, Job, JobHit, RecommendedJobs } from "@shared/types";
import { stageInfo } from "@shared/pipeline";
import {
  CANDIDATES_PAGE_SIZE,
  PALETTE_JOBS,
  PALETTE_Q_MIN,
  RECOMMENDED_JOBS,
  SIMILAR_JOBS,
  SMART_Q_MIN,
} from "@shared/validation/search";
import { ApiError, clone } from "../../lib/api/client";
import { findCompany, requireCompanyMember } from "../../lib/api/internal";
import { db } from "../../lib/api/store";
import { fakeGetApplications } from "./applications";
import { fakeGetJob } from "./jobs";

const isPublic = (j: Job) => j.status === "published" && findCompany(j.companyId)?.status === "active";
const newest = (a: { createdAt: string }, b: { createdAt: string }) => +new Date(b.createdAt) - +new Date(a.createdAt);
const tooShort = (min: number) => new ApiError(`Type at least ${min} letters.`, 400);

function signedIn(userId: string) {
  const user = db.users.find((u) => u.id === userId);
  if (!user) throw new ApiError("Please sign in to continue.", 401, "Sign in and try again.");
  return user;
}

const toHit = (j: Job): JobHit => ({ id: j.id, title: j.title, location: j.location, status: j.status, companyName: j.company });

/** The jobs the palette may list for this person. */
function paletteScope(userId: string): Job[] {
  const user = signedIn(userId);
  if (user.role === "recruiter") return db.jobs.filter((j) => j.postedByRecruiterId === user.id);
  if (user.role === "admin") return db.jobs.filter((j) => j.companyId === user.companyId);
  if (user.role === "candidate") return db.jobs.filter(isPublic);
  return [];
}

/** GET /api/search/jobs?q= | ?ids= */
export function fakeSearchPaletteJobs(userId: string, query: { q?: string; ids?: string }): JobHit[] {
  const scope = paletteScope(userId);
  if (query.q === undefined) {
    if (query.ids === undefined) throw tooShort(PALETTE_Q_MIN);
    const ids = query.ids.split(",");
    return clone(scope.filter((j) => ids.includes(j.id)).map(toHit));
  }
  const q = query.q.trim().toLowerCase();
  if (q.length < PALETTE_Q_MIN) throw tooShort(PALETTE_Q_MIN);
  const byTitle = scope.filter((j) => j.title.toLowerCase().includes(q)).sort(newest);
  const others = scope
    .filter((j) => !byTitle.includes(j) && `${j.location} ${j.company}`.toLowerCase().includes(q))
    .sort(newest);
  return clone([...byTitle, ...others].slice(0, PALETTE_JOBS).map(toHit));
}

/** What stands in for a resume's meaning: what the AI and the candidate wrote. */
const meaningOf = (a: (typeof db.applications)[number]) =>
  `${a.aiSummary ?? ""} ${(a.aiStrengths ?? []).join(" ")} ${(a.matchFeedback ?? []).join(" ")} ${a.coverNote ?? ""}`.toLowerCase();

/** GET /api/jobs/:id/applications/search?q= */
export function fakeSearchApplicants(userId: string, jobId: string, q: string): ApplicantSearch {
  fakeGetApplications(userId, jobId); // the board's own access rule (404 for anyone else)
  const words = q.trim().toLowerCase();
  if (words.length < SMART_Q_MIN) throw tooShort(SMART_Q_MIN);
  const ids = db.applications.filter((a) => a.jobId === jobId && meaningOf(a).includes(words)).map((a) => a.id);
  return { ids, smart: "used", unsearchable: 0 };
}

/** GET /api/search/candidates?q=&page= */
export function fakeSearchCandidates(userId: string, q: string, page = 1): CandidateSearchPage {
  const { user } = requireCompanyMember(userId);
  const words = q.trim().toLowerCase();
  if (words.length < SMART_Q_MIN) throw tooShort(SMART_Q_MIN);
  const jobs = new Map(
    db.jobs
      .filter((j) => j.companyId === user.companyId && (user.role === "admin" || j.postedByRecruiterId === user.id))
      .map((j) => [j.id, j])
  );
  const scoped = db.applications.filter((a) => jobs.has(a.jobId));
  const people = new Map<string, CandidateHit>();
  for (const a of [...scoped].sort(newest)) {
    const candidate = db.users.find((u) => u.id === a.candidateId);
    if (!candidate) continue;
    const named = `${candidate.name} ${candidate.email}`.toLowerCase().includes(words);
    if (!named && !meaningOf(a).includes(words)) continue;
    if (people.has(a.candidateId)) continue;
    const job = jobs.get(a.jobId)!;
    people.set(a.candidateId, {
      candidateId: a.candidateId,
      name: candidate.name,
      email: candidate.email,
      applicationId: a.id,
      jobId: a.jobId,
      jobTitle: job.title,
      stage: stageInfo(job.pipeline, a.stageId),
      appliedAt: a.createdAt,
      otherApplications: scoped.filter((x) => x.candidateId === a.candidateId).length - 1,
      by: named ? "name" : "meaning",
    });
  }
  const all = [...people.values()].sort((a, b) => Number(b.by === "name") - Number(a.by === "name"));
  return clone({
    items: all.slice((page - 1) * CANDIDATES_PAGE_SIZE, page * CANDIDATES_PAGE_SIZE),
    total: all.length,
    page,
    pageSize: CANDIDATES_PAGE_SIZE,
    smart: "used" as const,
  });
}

/** GET /api/me/recommended-jobs — the newest open jobs the candidate hasn't applied to. */
export function fakeRecommendedJobs(userId: string): RecommendedJobs {
  const user = signedIn(userId);
  if (user.role !== "candidate") throw new ApiError("You don't have access to this.", 403, "Go back to your dashboard.");
  const profile = db.profiles.find((p) => p.userId === userId);
  if (!profile?.resume) return { jobs: [], reason: "no-resume" };
  const applied = new Set(db.applications.filter((a) => a.candidateId === userId).map((a) => a.jobId));
  const jobs = db.jobs.filter((j) => isPublic(j) && !applied.has(j.id)).sort(newest).slice(0, RECOMMENDED_JOBS);
  return clone({ jobs, reason: jobs.length ? ("ok" as const) : ("none" as const) });
}

/** GET /api/jobs/:id/similar — other open jobs of the same type. */
export function fakeSimilarJobs(viewerId: string | null, jobId: string): Job[] {
  const job = fakeGetJob(viewerId, jobId);
  return clone(db.jobs.filter((j) => isPublic(j) && j.id !== job.id && j.type === job.type).sort(newest).slice(0, SIMILAR_JOBS));
}
