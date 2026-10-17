// Search by meaning (phases.md B13b) — what is turned into numbers, when, and
// where the numbers are kept. The call itself (keys, budget) is lib/ai.ts.
//
//   job          a published / closing job's text; read again only when it changes
//   resume       a resume file's own text, once per file; a file with no text
//                (a scan) is remembered as "nothing to read" — no numbers
//   application  for such a scan: the summary and strengths the AI wrote at
//                apply (B13), so a scanned applicant can still be found
//   query        the words someone searched for, remembered 30 days — the same
//                search again costs nothing
//
// A resume's row also keeps the text that was read from the file: search by
// meaning reads a resume as a whole, so the typed words themselves are looked
// for in that text first (services/search.ts — "chess" finds the one resume
// that says chess). The text goes when the resume goes (forgetResume).
//
// Stored once, never on a read. A row is a cache: it is never sent to a client,
// and it is only ever looked up through a job / application the asker may see.
import { createHash } from "node:crypto";
import { MAX_RESUME_BYTES } from "@shared/validation/upload.js";
import { config } from "../config.js";
import { Prisma } from "../generated/prisma/client.js";
import { embedText } from "../lib/ai.js";
import { runInBackground } from "../lib/background.js";
import { prisma } from "../lib/db.js";
import { pdfText } from "../lib/files/resumePdf.js";
import { MIN_TEXT_CHARS } from "../lib/files/resumeText.js";
import { countTry, refund, type LimitRule } from "../lib/rateLimit.js";
import { getSettings } from "../lib/settings.js";
import { storage } from "../lib/storage.js";
import type { SmartSearchState } from "@shared/types/index.js";

export type EmbeddingKind = "job" | "resume" | "application" | "query";

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/** A stored text may wait longer for its numbers than a search does. */
const STORE_TIMEOUT_MS = 15_000;
const MAX_JOB_CHARS = 8_000;
const MAX_RESUME_CHARS = 20_000;
/** A remembered search nobody repeated for this long is forgotten. */
export const QUERY_KEEP_DAYS = 30;
/** textHash of a resume that has nothing to embed. */
const NO_TEXT = "no-text";
const NO_FILE = "no-file";

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
/** The numbers as Postgres reads them: "[0.1,0.2,…]". */
const literal = (vector: number[]) => `[${vector.join(",")}]`;
const model = () => config.ai.embedModel;

interface Stored {
  textHash: string;
  has: boolean;
}

/** The row of this thing made with today's model, if there is one. */
async function stored(kind: EmbeddingKind, refId: string): Promise<Stored | null> {
  const rows = await prisma.$queryRaw<Stored[]>`
    SELECT "textHash", ("embedding" IS NOT NULL) AS has FROM "Embedding"
    WHERE "kind" = ${kind} AND "refId" = ${refId} AND "model" = ${model()}`;
  return rows[0] ?? null;
}

async function save(
  kind: EmbeddingKind,
  refId: string,
  textHash: string,
  vector: number[] | null,
  text: string | null = null
): Promise<void> {
  const numbers = vector ? Prisma.sql`${literal(vector)}::vector` : Prisma.sql`NULL`;
  await prisma.$executeRaw`
    INSERT INTO "Embedding" ("kind", "refId", "model", "textHash", "embedding", "text", "createdAt", "usedAt")
    VALUES (${kind}, ${refId}, ${model()}, ${textHash}, ${numbers}, ${text}, now(), now())
    ON CONFLICT ("kind", "refId") DO UPDATE SET
      "model" = EXCLUDED."model", "textHash" = EXCLUDED."textHash", "embedding" = EXCLUDED."embedding",
      "text" = EXCLUDED."text", "createdAt" = now(), "usedAt" = now()`;
}

/** A resume file's text as it is embedded and kept. Postgres text can't hold a NUL.
 *  null = the file is gone for good. A storage error that may pass (network, B2
 *  busy) is thrown, never remembered as "no file" (audit GC-002). */
async function resumeText(key: string): Promise<string | null> {
  const bytes = await storage().get(key, MAX_RESUME_BYTES);
  if (!bytes) return null;
  // eslint-disable-next-line no-control-regex -- Postgres text can't hold a NUL; it is removed on purpose
  return (await pdfText(bytes).catch(() => "")).replace(/\u0000/g, "").slice(0, MAX_RESUME_CHARS);
}

export type EmbedResult = "stored" | "kept" | "skipped" | "no-text" | "busy";

// --------------------------------------------------------------------- jobs ---

interface JobText {
  title: string;
  description: string;
  requirements: string[];
  responsibilities: string[];
  location: string;
  type: string;
}

const jobText = (job: JobText) =>
  [
    job.title,
    `${job.type.replace(/_/g, "-")} · ${job.location}`,
    job.description,
    job.requirements.length ? `Requirements:\n${job.requirements.map((r) => `- ${r}`).join("\n")}` : "",
    job.responsibilities.length ? `Responsibilities:\n${job.responsibilities.map((r) => `- ${r}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_JOB_CHARS);

/** A job candidates can see (or could, until its close is final) gets numbers;
 *  the same text again costs nothing. A draft is never read. */
export async function embedJob(jobId: string): Promise<EmbedResult> {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job || (job.status !== "published" && job.status !== "closing")) return "skipped";
  const text = jobText(job);
  const textHash = sha(text);
  const before = await stored("job", jobId);
  if (before?.has && before.textHash === textHash) return "kept";
  const vector = await embedText(text, "document", "store", Date.now() + STORE_TIMEOUT_MS);
  if (!vector) return "busy";
  await save("job", jobId, textHash, vector);
  return "stored";
}

// ------------------------------------------------------------------ resumes ---

/** A resume file's own text, once per file. A scan has none: that is
 *  remembered, so the file isn't opened again every night. */
export async function embedResume(resumeId: string): Promise<EmbedResult> {
  const resume = await prisma.resume.findUnique({ where: { id: resumeId }, select: { id: true, key: true } });
  if (!resume) return "skipped";
  const before = await stored("resume", resumeId);
  if (before) return before.has ? "kept" : "no-text";

  let text: string | null;
  try {
    text = await resumeText(resume.key);
  } catch {
    return "busy"; // storage didn't answer: the next run tries again
  }
  if (text === null) {
    await save("resume", resumeId, NO_FILE, null);
    return "no-text";
  }
  if (text.length < MIN_TEXT_CHARS) {
    await save("resume", resumeId, NO_TEXT, null);
    return "no-text";
  }
  const vector = await embedText(text, "document", "store", Date.now() + STORE_TIMEOUT_MS);
  if (!vector) return "busy";
  await save("resume", resumeId, sha(text), vector, text);
  return "stored";
}

/** A resume that was deleted: its numbers and its text go at once (the daily
 *  sweep would only find the row the next morning). */
export async function forgetResume(resumeId: string): Promise<void> {
  await prisma.$executeRaw`DELETE FROM "Embedding" WHERE "kind" = 'resume' AND "refId" = ${resumeId}`;
}

/**
 * An application whose resume has no text of its own (a scan): the summary and
 * strengths the AI wrote for the recruiter at apply stand in for it. The gaps
 * are left out — they name what the resume does NOT show.
 */
export async function embedApplication(applicationId: string): Promise<EmbedResult> {
  const app = await prisma.application.findUnique({
    where: { id: applicationId },
    select: { id: true, resumeId: true, aiSummary: true, aiStrengths: true },
  });
  if (!app) return "skipped";
  const resume = await embedResume(app.resumeId);
  if (resume === "busy") return "busy";
  if (resume !== "no-text") return "skipped";
  if (!app.aiSummary) return "skipped"; // nothing was written about it (yet)
  const text = [app.aiSummary, app.aiStrengths.length ? `Strengths:\n${app.aiStrengths.map((s) => `- ${s}`).join("\n")}` : ""]
    .filter(Boolean)
    .join("\n");
  const textHash = sha(text);
  const before = await stored("application", applicationId);
  if (before?.has && before.textHash === textHash) return "kept";
  const vector = await embedText(text, "document", "store", Date.now() + STORE_TIMEOUT_MS);
  if (!vector) return "busy";
  await save("application", applicationId, textHash, vector);
  return "stored";
}

/** After the response: a request never waits for an embedding. */
export const embedJobLater = (jobId: string) => runInBackground("job embedding", () => embedJob(jobId));
export const embedResumeLater = (resumeId: string) => runInBackground("resume embedding", () => embedResume(resumeId));
export const embedApplicationLater = (applicationId: string) =>
  runInBackground("application embedding", () => embedApplication(applicationId));

// ----------------------------------------------------------------- searches ---

const searchKey = (userId: string) => `search:smart:user:${userId}`;

export interface QueryVector {
  state: SmartSearchState;
  /** The search's numbers as a Postgres vector literal — only when state is "used". */
  vector: string | null;
}

/**
 * The numbers of a typed search. A search someone already made within
 * QUERY_KEEP_DAYS is answered from the table (no AI call, no limit); a new one
 * counts against the person's hourly limit and the day's embedding budget.
 */
export async function queryVector(q: string, userId: string): Promise<QueryVector> {
  const words = q.trim().toLowerCase().replace(/\s+/g, " ");
  const refId = sha(words);
  const hit = await prisma.$queryRaw<{ vector: string }[]>`
    UPDATE "Embedding" SET "usedAt" = now()
    WHERE "kind" = 'query' AND "refId" = ${refId} AND "model" = ${model()} AND "embedding" IS NOT NULL
    RETURNING "embedding"::text AS vector`;
  if (hit[0]) return { state: "used", vector: hit[0].vector };

  const { aiSearchesPerHour } = await getSettings();
  const rule: LimitRule = { limit: aiSearchesPerHour, windowMs: HOUR, lockMs: HOUR };
  // One atomic count: searches sent at the same instant can't pass a lock check together.
  if (!(await countTry(searchKey(userId), rule)).counted) return { state: "limit", vector: null };
  const vector = await embedText(words, "query", "search");
  if (!vector) {
    // Nothing was asked: it doesn't use up one of the hour's searches.
    await refund(searchKey(userId), rule).catch(() => undefined);
    return { state: "busy", vector: null };
  }
  await save("query", refId, refId, vector);
  return { state: "used", vector: literal(vector) };
}

// ------------------------------------------------------- the nightly fill ---

/** Rows of one kind that should have numbers and don't (with today's model). */
const missingJobs = (take: number) => prisma.$queryRaw<{ id: string }[]>`
  SELECT j."id" FROM "Job" j
  WHERE j."status" IN ('published', 'closing')
    AND NOT EXISTS (SELECT 1 FROM "Embedding" e WHERE e."kind" = 'job' AND e."refId" = j."id" AND e."model" = ${model()})
  ORDER BY j."createdAt" DESC LIMIT ${take}`;

/** Resumes in use (on a profile or sent with an application) of people who
 *  proved their email — a signup nobody finished costs nothing. */
const missingResumes = (take: number) => prisma.$queryRaw<{ id: string }[]>`
  SELECT r."id" FROM "Resume" r
  JOIN "User" u ON u."id" = r."candidateId"
  WHERE u."emailVerifiedAt" IS NOT NULL AND u."deletedAt" IS NULL
    AND NOT EXISTS (SELECT 1 FROM "Embedding" e WHERE e."kind" = 'resume' AND e."refId" = r."id" AND e."model" = ${model()})
  ORDER BY r."uploadedAt" DESC LIMIT ${take}`;

/** Applications sent with a scan that the AI has summarised since. */
const missingApplications = (take: number) => prisma.$queryRaw<{ id: string }[]>`
  SELECT a."id" FROM "Application" a
  JOIN "Embedding" r ON r."kind" = 'resume' AND r."refId" = a."resumeId" AND r."model" = ${model()} AND r."embedding" IS NULL
  WHERE a."aiSummary" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "Embedding" e WHERE e."kind" = 'application' AND e."refId" = a."id" AND e."model" = ${model()})
  ORDER BY a."createdAt" DESC LIMIT ${take}`;

/** How many jobs, resumes and scanned applications still wait for their numbers. */
export async function waitingEmbeddings(): Promise<number> {
  const [jobs, resumes, applications] = await Promise.all([missingJobs(500), missingResumes(500), missingApplications(500)]);
  return jobs.length + resumes.length + applications.length;
}

/** Resumes read before their text was kept: numbers, no text. */
const missingTexts = (take: number) => prisma.$queryRaw<{ id: string; key: string }[]>`
  SELECT r."id", r."key" FROM "Resume" r
  JOIN "Embedding" e ON e."kind" = 'resume' AND e."refId" = r."id"
  WHERE e."embedding" IS NOT NULL AND e."text" IS NULL
  ORDER BY r."uploadedAt" DESC LIMIT ${take}`;

/**
 * Keep the text of resumes that only have numbers (rows older than the
 * exact-word match). The file is read again; the AI is not asked. A file that
 * can't be read any more gets an empty text, so it isn't opened every night.
 */
export async function fillResumeTexts(budgetMs = 10_000): Promise<number> {
  const stopAt = Date.now() + budgetMs;
  let done = 0;
  for (const { id, key } of await missingTexts(200)) {
    if (Date.now() > stopAt) break;
    let text: string;
    try {
      text = (await resumeText(key)) ?? "";
    } catch {
      break; // storage didn't answer: the rest waits for the next run (audit GC-002)
    }
    await prisma.$executeRaw`UPDATE "Embedding" SET "text" = ${text} WHERE "kind" = 'resume' AND "refId" = ${id}`;
    done += 1;
  }
  return done;
}

export interface FillResult {
  jobs: number;
  resumes: number;
  applications: number;
  /** True when the AI couldn't be asked any more: the rest waits for the next run. */
  busy: boolean;
}

/**
 * Give numbers to what has none (the AI was busy, a row older than B13b, a new
 * model). Jobs first — they are few and every search of the board needs them.
 * Stops at the first refusal. `budgetMs` keeps the daily sweep inside one
 * function call; the backfill script passes no limit.
 */
export async function fillEmbeddings(budgetMs = 15_000): Promise<FillResult> {
  const stopAt = Date.now() + budgetMs;
  const done: FillResult = { jobs: 0, resumes: 0, applications: 0, busy: false };
  const steps: [keyof Omit<FillResult, "busy">, { id: string }[], (id: string) => Promise<EmbedResult>][] = [
    ["jobs", await missingJobs(50), embedJob],
    ["resumes", await missingResumes(50), embedResume],
    // After the resumes: a scan is only known to be one once its file was opened.
    ["applications", [], embedApplication],
  ];
  for (const step of steps) {
    const rows = step[0] === "applications" ? await missingApplications(50) : step[1];
    for (const { id } of rows) {
      if (Date.now() > stopAt) return done;
      const result = await step[2](id);
      if (result === "busy") return { ...done, busy: true };
      if (result === "stored" || result === "no-text") done[step[0]] += 1;
    }
  }
  return done;
}

/** The daily sweep's part: forget old searches and rows whose owner is gone. */
export async function sweepEmbeddings(now: Date): Promise<number> {
  const before = new Date(now.getTime() - QUERY_KEEP_DAYS * DAY);
  return prisma.$executeRaw`
    DELETE FROM "Embedding" e WHERE
      (e."kind" = 'query' AND e."usedAt" < ${before}::timestamptz)
      OR (e."kind" = 'job' AND NOT EXISTS (SELECT 1 FROM "Job" j WHERE j."id" = e."refId"))
      OR (e."kind" = 'resume' AND NOT EXISTS (SELECT 1 FROM "Resume" r WHERE r."id" = e."refId"))
      OR (e."kind" = 'application' AND NOT EXISTS (SELECT 1 FROM "Application" a WHERE a."id" = e."refId"))`;
}
