// Search (phases.md B13a + B13b).
//
//   B13a  the Ctrl+K palette's job search — plain words, never the AI.
//   B13b  search by meaning: the typed words become numbers (embeddings.ts) and
//         Postgres finds the stored rows closest to them (pgvector).
//
// WORDS FIRST (owner decision 2026-10-04): an exact match — a title, a company,
// a city, a name, the typed words in a resume — is always listed before
// anything found by meaning, and when the AI can't be asked the answer is
// simply the word matches. Nothing fails.
//
// WHO SEES WHAT comes from the session, never from the request: a recruiter
// searches the applicants of their own jobs, an admin those of the company; a
// candidate and a guest only ever get published jobs of active companies.
// No answer carries a vector, a closeness value or a score.
import { stageInfo } from "@shared/pipeline.js";
import type {
  ApplicantSearch,
  CandidateHit,
  CandidateSearchPage,
  JobHit,
  RecommendedJobs,
  SmartSearchState,
} from "@shared/types/index.js";
import { JOBS_PAGE_SIZE, type JobListQuery } from "@shared/validation/jobs.js";
import {
  CANDIDATES_PAGE_SIZE,
  EMBED_MIN_CORPUS,
  EXACT_WORD_MIN,
  EXACT_WORDS_MAX,
  PALETTE_JOBS,
  PALETTE_SEARCHES_PER_MINUTE,
  PEOPLE_FLOOR,
  RECOMMENDED_JOBS,
  SEARCH_FLOOR,
  SIMILAR_FLOOR,
  SIMILAR_JOBS,
  SMART_JOBS_MAX,
  SMART_Q_MIN,
  type CandidateSearchQuery,
  type PaletteJobsQuery,
} from "@shared/validation/search.js";
import { config } from "../config.js";
import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/db.js";
import { enums } from "../lib/enums.js";
import { HttpError } from "../lib/errors.js";
import { spend, type LimitRule } from "../lib/rateLimit.js";
import type { Actor } from "../middleware/requireAuth.js";
import { readableBoard } from "./applications.js";
import { embedResumeLater, queryVector } from "./embeddings.js";
import { jobInclude, stageIdOf, toPipeline, toPublicJob, type PublicJob } from "./hiring.js";
import { getJob, listPublicJobs, type JobPage } from "./jobs.js";
import { companyIdOf } from "./views.js";

const MINUTE = 60_000;
/** Search requests one signed-in person may make (type-ahead included). */
const SEARCH_RULE: LimitRule = { limit: PALETTE_SEARCHES_PER_MINUTE, windowMs: MINUTE, lockMs: MINUTE };

async function countSearch(actor: Actor): Promise<void> {
  await spend(
    [[`search:user:${actor.id}`, SEARCH_RULE]],
    () => new HttpError(429, "You're searching very quickly.", "Wait a minute, then search again.")
  );
}

/** `%` and `_` are matched as typed. */
const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const model = () => config.ai.embedModel;

// ------------------------------------------------------- Ctrl+K (B13a) ---

/** What the palette may list for this person — the same jobs their own
 *  screens list. null = nothing (the super-admin has no jobs). */
function paletteScope(actor: Actor): Prisma.JobWhereInput | null {
  if (actor.role === "recruiter") return { postedByRecruiterId: actor.id, companyId: companyIdOf(actor) };
  if (actor.role === "admin") return { companyId: companyIdOf(actor) };
  if (actor.role === "candidate") return { status: "published", company: { status: "active" } };
  return null;
}

const hitSelect = { id: true, title: true, location: true, status: true, company: { select: { name: true } } } as const;
type HitRow = Prisma.JobGetPayload<{ select: typeof hitSelect }>;
const toHit = (j: HitRow): JobHit => ({
  id: j.id,
  title: j.title,
  location: j.location,
  status: enums.jobStatus.fromDb(j.status),
  companyName: j.company.name,
});

/**
 * GET /api/search/jobs — up to PALETTE_JOBS jobs for the palette, a title
 * match first. With `ids` instead of `q` it answers which of those jobs the
 * person can still open (the palette's "Recent" group drops the rest).
 */
export async function searchPaletteJobs(actor: Actor, query: PaletteJobsQuery): Promise<JobHit[]> {
  await countSearch(actor);
  const scope = paletteScope(actor);
  if (!scope) return [];
  const newest = [{ createdAt: "desc" as const }, { id: "desc" as const }];

  if (query.q === undefined) {
    if (!query.ids?.length) return [];
    const rows = await prisma.job.findMany({ where: { AND: [scope, { id: { in: query.ids } }] }, select: hitSelect });
    return rows.map(toHit);
  }

  const contains = { contains: query.q, mode: "insensitive" as const };
  const byTitle = await prisma.job.findMany({
    where: { AND: [scope, { title: contains }] },
    select: hitSelect,
    orderBy: newest,
    take: PALETTE_JOBS,
  });
  if (byTitle.length >= PALETTE_JOBS) return byTitle.map(toHit);
  const others = await prisma.job.findMany({
    where: {
      AND: [
        scope,
        { id: { notIn: byTitle.map((j) => j.id) } },
        { OR: [{ location: contains }, ...(actor.role === "candidate" ? [{ company: { name: contains } }] : [])] },
      ],
    },
    select: hitSelect,
    orderBy: newest,
    take: PALETTE_JOBS - byTitle.length,
  });
  return [...byTitle, ...others].map(toHit);
}

// --------------------------------------------- search by meaning (B13b) ---

/**
 * `mu` — the average of every stored row of these kinds (the whole platform:
 * one vector, nothing of any company in it), or NULL while there are too few
 * rows to have a meaningful average. See SEARCH_FLOOR for why.
 */
const centre = (...kinds: ("job" | "resume" | "application")[]) => Prisma.sql`
  mu AS (
    SELECT CASE WHEN count(*) >= ${EMBED_MIN_CORPUS} THEN avg("embedding") END AS m
    FROM "Embedding"
    WHERE "kind" IN (${Prisma.join(kinds)}) AND "model" = ${model()} AND "embedding" IS NOT NULL
  )`;

/**
 * How far above its floor the closeness of `a` to `b` is — a match when >= 0,
 * and the bigger the closer. Needs `mu` in scope. Two identical vectors, or
 * one equal to the average, have no direction left: that is "no match" (NULL),
 * never the NaN Postgres would sort above every number.
 */
const fit = (a: Prisma.Sql, b: Prisma.Sql, floor: { centred: number; raw: number }) => Prisma.sql`
  NULLIF(
    CASE WHEN mu.m IS NULL THEN 1 - (${a} <=> ${b}) - ${floor.raw}::float8
         ELSE 1 - ((${a} - mu.m) <=> (${b} - mu.m)) - ${floor.centred}::float8 END,
    'NaN'::float8)`;

/** The numbers that stand for an application: its resume's, or — for a scan —
 *  those of the summary the AI wrote about it. `a` is the Application's alias. */
const applicationNumbers = Prisma.sql`
  e."model" = ${model()} AND e."embedding" IS NOT NULL
  AND ((e."kind" = 'resume' AND e."refId" = a."resumeId") OR (e."kind" = 'application' AND e."refId" = a."id"))`;

/** The typed words as Postgres patterns: each must START a word of the text
 *  ("develop" finds "developer", "script" doesn't find "javascript"). */
function wordPatterns(q: string): string[] {
  const words = q.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]*/gu) ?? [];
  const kept = [...new Set(words.map((w) => w.replace(/[.-]+$/, "")).filter((w) => w.length >= EXACT_WORD_MIN))];
  return kept.slice(0, EXACT_WORDS_MAX).map((w) => `\\m${w.replace(/[.*+?^${}()|[\]\\#-]/g, "\\$&")}`);
}

/**
 * EXACT WORDS (owner decision 2026-10-04): true when the text of application
 * `a`'s resume contains EVERY typed word — search by meaning reads a resume as
 * a whole and misses one small detail in it ("chess"). A scan has no text of
 * its own: the summary and strengths the AI wrote about it stand in, as they do
 * for its meaning (never the gaps). No AI call. The text is never returned.
 */
function hasWords(q: string): Prisma.Sql {
  const patterns = wordPatterns(q);
  if (patterns.length === 0) return Prisma.sql`false`;
  const text = Prisma.sql`COALESCE(
    (SELECT NULLIF(t."text", '') FROM "Embedding" t WHERE t."kind" = 'resume' AND t."refId" = a."resumeId"),
    a."aiSummary" || ' ' || array_to_string(a."aiStrengths", ' '))`;
  return Prisma.sql`COALESCE(${Prisma.join(
    patterns.map((p) => Prisma.sql`${text} ~* ${p}`),
    " AND "
  )}, false)`;
}

/**
 * GET /api/jobs/:id/applications/search?q= — the Kanban box. Answers which of
 * this job's applications match: first those whose resume contains every typed
 * word, then those found by meaning; the board lights those cards up (it finds
 * names by itself, at once). Only the job's owner or its company's admin:
 * anyone else gets the board's 404.
 */
export async function searchApplicants(actor: Actor, jobId: string, q: string): Promise<ApplicantSearch> {
  await readableBoard(actor, jobId);
  await countSearch(actor);
  const asked = await queryVector(q, actor.id);
  const worded = (
    await prisma.$queryRaw<{ id: string }[]>`
      SELECT a."id" FROM "Application" a
      WHERE a."jobId" = ${jobId} AND ${hasWords(q)}
      ORDER BY a."createdAt" DESC, a."id"`
  ).map((r) => r.id);
  if (!asked.vector) return { ids: worded, smart: asked.state, unsearchable: 0 };

  const asVector = Prisma.sql`${asked.vector}::vector`;
  const [rows, blind] = await Promise.all([
    prisma.$queryRaw<{ id: string }[]>`
      WITH ${centre("resume", "application")}
      SELECT a."id", max(${fit(Prisma.sql`e."embedding"`, asVector, PEOPLE_FLOOR)}) AS fit
      FROM "Application" a
      JOIN "Embedding" e ON ${applicationNumbers}
      CROSS JOIN mu
      WHERE a."jobId" = ${jobId}
      GROUP BY a."id"
      HAVING max(${fit(Prisma.sql`e."embedding"`, asVector, PEOPLE_FLOOR)}) >= 0
      ORDER BY fit DESC, a."id"`,
    prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM "Application" a
      WHERE a."jobId" = ${jobId} AND NOT EXISTS (SELECT 1 FROM "Embedding" e WHERE ${applicationNumbers})`,
  ]);
  const close = rows.map((r) => r.id).filter((id) => !worded.includes(id));
  return { ids: [...worded, ...close], smart: "used", unsearchable: blind[0]?.n ?? 0 };
}

interface CandidateRow {
  id: string;
  candidateId: string;
  jobId: string;
  createdAt: Date;
  stageId: string | null;
  outcome: string | null;
  name: string;
  email: string;
  named: boolean;
  worded: boolean;
  apps: number;
  total: number;
}

/**
 * GET /api/search/candidates?q=&page= — Find candidates. Everyone who ever
 * applied to a job the asker may see (a recruiter: their own jobs; an admin:
 * the company's), rejected, withdrawn and closed jobs included — that is how a
 * past applicant is found again for a new job. One row per PERSON: their
 * best-matching application (one whose resume contains the typed words, then
 * the closest by meaning; equally good: one still in the pipeline, then the
 * newest), with how many others they sent. People whose name or email contains
 * the words come first, then those whose resume contains every typed word,
 * then those found by meaning.
 */
export async function searchCandidates(actor: Actor, query: CandidateSearchQuery): Promise<CandidateSearchPage> {
  const companyId = companyIdOf(actor);
  await countSearch(actor);
  const asked = await queryVector(query.q, actor.id);

  const mine = actor.role === "recruiter" ? Prisma.sql`AND j."postedByRecruiterId" = ${actor.id}` : Prisma.empty;
  const pattern = like(query.q);
  // Without the search's numbers nobody is "close": the names still answer.
  const closeness = asked.vector
    ? Prisma.sql`(SELECT max(${fit(Prisma.sql`e."embedding"`, Prisma.sql`${asked.vector}::vector`, PEOPLE_FLOOR)})
                  FROM "Embedding" e CROSS JOIN mu WHERE ${applicationNumbers})`
    : Prisma.sql`NULL::float8`;

  const rows = await prisma.$queryRaw<CandidateRow[]>`
    WITH ${centre("resume", "application")}, scoped AS (
      SELECT a."id", a."candidateId", a."jobId", a."createdAt", a."stageId", a."outcome"::text AS outcome,
             u."name", u."email",
             (u."name" ILIKE ${pattern} OR u."email" ILIKE ${pattern}) AS named,
             ${hasWords(query.q)} AS worded,
             ${closeness} AS closeness
      FROM "Application" a
      JOIN "Job" j ON j."id" = a."jobId"
      JOIN "User" u ON u."id" = a."candidateId"
      WHERE j."companyId" = ${companyId} ${mine}
    ), ranked AS (
      SELECT s.*,
             row_number() OVER (PARTITION BY s."candidateId"
               ORDER BY s.worded DESC, s.closeness DESC NULLS LAST, (s.outcome IS NULL) DESC, s."createdAt" DESC, s."id") AS rn,
             count(*) OVER (PARTITION BY s."candidateId")::int AS apps,
             max(s.closeness) OVER (PARTITION BY s."candidateId") AS best
      FROM scoped s
    )
    SELECT r."id", r."candidateId", r."jobId", r."createdAt", r."stageId", r.outcome, r."name", r."email", r.named, r.worded, r.apps,
           (count(*) OVER ())::int AS total
    FROM ranked r
    WHERE r.rn = 1 AND (r.named OR r.worded OR r.best >= 0)
    ORDER BY r.named DESC, r.worded DESC, r.best DESC NULLS LAST, r."createdAt" DESC, r."id"
    LIMIT ${CANDIDATES_PAGE_SIZE} OFFSET ${(query.page - 1) * CANDIDATES_PAGE_SIZE}`;

  const jobs = await prisma.job.findMany({
    where: { id: { in: [...new Set(rows.map((r) => r.jobId))] } },
    select: { id: true, title: true, stages: true },
  });
  const jobOf = new Map(jobs.map((j) => [j.id, { title: j.title, pipeline: toPipeline(j.stages) }]));
  const items: CandidateHit[] = rows.map((r) => {
    const job = jobOf.get(r.jobId)!;
    return {
      candidateId: r.candidateId,
      name: r.name,
      email: r.email,
      applicationId: r.id,
      jobId: r.jobId,
      jobTitle: job.title,
      stage: stageInfo(job.pipeline, stageIdOf(r)),
      appliedAt: r.createdAt.toISOString(),
      otherApplications: r.apps - 1,
      by: r.named ? "name" : r.worded ? "words" : "meaning",
    };
  });
  let total = rows[0]?.total ?? 0;
  // A page past the end has no row to carry the total.
  if (rows.length === 0 && query.page > 1) total = (await searchCandidates(actor, { ...query, page: 1 })).total;
  return { items, total, page: query.page, pageSize: CANDIDATES_PAGE_SIZE, smart: asked.state };
}

/** One page of the board with what the meaning search added to it. */
export interface SmartJobPage extends JobPage {
  /** Set when a signed-in person asked for meaning search. */
  smart?: SmartSearchState;
  /** Ids on this page that were found by meaning, not by the words. */
  related?: string[];
}

/**
 * GET /api/jobs?q=…&smart=1 for a signed-in person: the board's word matches
 * exactly as before, then — below them — published jobs whose text means
 * something close to the words. A guest, a short search or a busy AI gets the
 * plain word search.
 */
export async function listPublicJobsSmart(actor: Actor | null, query: JobListQuery & { smart?: "1" | undefined }): Promise<SmartJobPage> {
  const words = await listPublicJobs(query);
  const q = query.q ?? "";
  if (!actor || !query.smart || q.length < SMART_Q_MIN) return words;
  await countSearch(actor);
  const asked = await queryVector(q, actor.id);
  if (!asked.vector) return { ...words, smart: asked.state, related: [] };

  const pattern = like(q);
  const location = query.location ? Prisma.sql`AND j."location" ILIKE ${like(query.location)}` : Prisma.empty;
  const type = query.type && query.type !== "all" ? Prisma.sql`AND j."type"::text = ${query.type}` : Prisma.empty;
  // Published jobs of active companies that the word search did NOT find.
  const jobFit = fit(Prisma.sql`e."embedding"`, Prisma.sql`${asked.vector}::vector`, SEARCH_FLOOR);
  const close = await prisma.$queryRaw<{ id: string }[]>`
    WITH ${centre("job")}
    SELECT j."id"
    FROM "Job" j
    JOIN "Company" c ON c."id" = j."companyId"
    JOIN "Embedding" e ON e."kind" = 'job' AND e."refId" = j."id" AND e."model" = ${model()} AND e."embedding" IS NOT NULL
    CROSS JOIN mu
    WHERE j."status" = 'published' AND c."status" = 'active' ${location} ${type}
      AND NOT (j."title" ILIKE ${pattern} OR j."description" ILIKE ${pattern} OR j."location" ILIKE ${pattern} OR c."name" ILIKE ${pattern})
      AND ${jobFit} >= 0
    ORDER BY ${jobFit} DESC, j."id"
    LIMIT ${SMART_JOBS_MAX}`;

  const total = words.total + close.length;
  const room = JOBS_PAGE_SIZE - words.items.length;
  const from = Math.max(0, (query.page - 1) * JOBS_PAGE_SIZE - words.total);
  const ids = room > 0 ? close.slice(from, from + room).map((r) => r.id) : [];
  const found = ids.length ? await prisma.job.findMany({ where: { id: { in: ids } }, include: jobInclude }) : [];
  const byId = new Map(found.map((j) => [j.id, toPublicJob(j)]));
  const added = ids.map((id) => byId.get(id)).filter((j): j is PublicJob => Boolean(j));
  return {
    ...words,
    items: [...words.items, ...added],
    total,
    suggestion: total > 0 ? null : words.suggestion,
    smart: "used",
    related: added.map((j) => j.id),
  };
}

/** Published jobs of active companies closest to the numbers of row (kind, refId). */
async function jobsNear(kind: "job" | "resume", refId: string, take: number, except: Prisma.Sql): Promise<PublicJob[]> {
  const near = fit(Prisma.sql`e."embedding"`, Prisma.sql`src."embedding"`, SIMILAR_FLOOR);
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    WITH ${centre("job")}
    SELECT j."id"
    FROM "Embedding" src
    JOIN "Embedding" e ON e."kind" = 'job' AND e."model" = src."model" AND e."embedding" IS NOT NULL
    JOIN "Job" j ON j."id" = e."refId"
    JOIN "Company" c ON c."id" = j."companyId"
    CROSS JOIN mu
    WHERE src."kind" = ${kind} AND src."refId" = ${refId} AND src."model" = ${model()} AND src."embedding" IS NOT NULL
      AND j."status" = 'published' AND c."status" = 'active' ${except}
      AND ${near} >= 0
    ORDER BY ${near} DESC, j."id"
    LIMIT ${take}`;
  if (rows.length === 0) return [];
  const found = await prisma.job.findMany({ where: { id: { in: rows.map((r) => r.id) } }, include: jobInclude });
  const byId = new Map(found.map((j) => [j.id, toPublicJob(j)]));
  return rows.map((r) => byId.get(r.id)).filter((j): j is PublicJob => Boolean(j));
}

/**
 * GET /api/me/recommended-jobs — open jobs close to the resume on the
 * candidate's profile that they haven't applied to. Stored numbers against
 * stored numbers: no AI call. Jobs only — never a score or a percentage, so a
 * candidate can't mistake it for the recruiter's match score.
 */
export async function recommendedJobs(actor: Actor): Promise<RecommendedJobs> {
  const profile = await prisma.candidateProfile.findUnique({ where: { userId: actor.id }, select: { resumeId: true } });
  if (!profile?.resumeId) return { jobs: [], reason: "no-resume" };
  const rows = await prisma.$queryRaw<{ has: boolean }[]>`
    SELECT ("embedding" IS NOT NULL) AS has FROM "Embedding"
    WHERE "kind" = 'resume' AND "refId" = ${profile.resumeId} AND "model" = ${model()}`;
  if (!rows[0]) embedResumeLater(profile.resumeId); // read it now; the next visit has an answer
  if (!rows[0]?.has) return { jobs: [], reason: "not-ready" };

  const jobs = await jobsNear(
    "resume",
    profile.resumeId,
    RECOMMENDED_JOBS,
    Prisma.sql`AND NOT EXISTS (SELECT 1 FROM "Application" x WHERE x."jobId" = j."id" AND x."candidateId" = ${actor.id})`
  );
  if (jobs.length) return { jobs, reason: "ok" };
  // S-004: nothing is close enough — show the newest open jobs rather than an empty box.
  const newest = await prisma.job.findMany({
    where: {
      status: "published",
      company: { status: "active" },
      applications: { none: { candidateId: actor.id } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: RECOMMENDED_JOBS,
    include: jobInclude,
  });
  return newest.length ? { jobs: newest.map(toPublicJob), reason: "newest" } : { jobs: [], reason: "none" };
}

/** GET /api/jobs/:id/similar — up to SIMILAR_JOBS open jobs close to this one.
 *  Public like the job's own page (and hidden the same way); no AI call. */
export async function similarJobs(actor: Actor | null, jobId: string): Promise<PublicJob[]> {
  await getJob(actor, jobId);
  return jobsNear("job", jobId, SIMILAR_JOBS, Prisma.sql`AND j."id" <> ${jobId}`);
}
