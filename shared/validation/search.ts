// Request shapes and limits of the search routes (phases.md B13a + B13b).

import { z } from "zod";

// ------------------------------------------------------- Ctrl+K (B13a) ---

/** Jobs listed in the palette. */
export const PALETTE_JOBS = 8;
export const PALETTE_Q_MIN = 2;
export const PALETTE_Q_MAX = 60;
/** Type-ahead requests one person may make in a minute. */
export const PALETTE_SEARCHES_PER_MINUTE = 120;
/** Things the palette remembers under "Recent". */
export const PALETTE_RECENT = 5;

const idList = z
  .string()
  .max(600)
  .transform((s) => s.split(",").map((id) => id.trim()).filter(Boolean).slice(0, PALETTE_RECENT * 2));

/** GET /api/search/jobs?q= — or ?ids=a,b to re-check the palette's recent jobs. */
export const paletteJobsQuerySchema = z
  .object({
    q: z
      .string()
      .trim()
      .min(PALETTE_Q_MIN, `Type at least ${PALETTE_Q_MIN} letters.`)
      .max(PALETTE_Q_MAX, "That search is too long.")
      .optional(),
    ids: idList.optional(),
  })
  .refine((v) => v.q !== undefined || v.ids !== undefined, "Type at least 2 letters.");
export type PaletteJobsQuery = z.infer<typeof paletteJobsQuerySchema>;

// --------------------------------------------- search by meaning (B13b) ---

export const SMART_Q_MIN = 3;
/** Exact-word match on resumes: at most this many typed words are looked for,
 *  and a word needs this many letters. */
export const EXACT_WORDS_MAX = 8;
export const EXACT_WORD_MIN = 2;
export const SMART_Q_MAX = 200;
/** People on one page of Find candidates. */
export const CANDIDATES_PAGE_SIZE = 20;
/** Jobs under "Recommended for you". */
export const RECOMMENDED_JOBS = 5;
/** Jobs under "Similar roles" on a job's page. */
export const SIMILAR_JOBS = 4;
/** Jobs a board search may add by meaning, below the word matches. */
export const SMART_JOBS_MAX = 48;

/**
 * The floors: how close two texts must be to count as a match, so a nonsense
 * search answers "nothing found" instead of ten weak rows. Tuned once on the
 * demo data with the model in GEMINI_EMBED_MODEL (2026-10-04).
 *
 * `centred` is the normal case: closeness is measured from the AVERAGE of all
 * stored rows of that kind. Every text of one model sits close to every other
 * (a gibberish search scored 0.62 against a resume, a right one 0.63) — taking
 * the average away leaves what is particular to a text: right matches then
 * scored 0.21–0.44, nonsense at most 0.18.
 * `raw` is used while fewer than EMBED_MIN_CORPUS rows exist (a new platform):
 * the plain cosine, with a stricter floor.
 */
export const SEARCH_FLOOR = { centred: 0.2, raw: 0.65 } as const;
/**
 * Typed words against RESUMES. A search usually names one thing in a whole
 * resume ("worked with payments", "led a team"), so the right people sit lower
 * than a job does against a search about the whole job: on the demo resumes
 * they scored 0.15–0.33, a nonsense search at most 0.13.
 */
export const PEOPLE_FLOOR = { centred: 0.14, raw: 0.65 } as const;
/** A resume against a job, or a job against a job. */
export const SIMILAR_FLOOR = { centred: 0.15, raw: 0.78 } as const;
/** Stored rows of a kind needed before closeness is measured from their average. */
export const EMBED_MIN_CORPUS = 8;

export const AI_DAILY_EMBEDS_MAX = 100_000;
export const AI_SEARCHES_PER_HOUR_MAX = 1_000;

const smartQ = z
  .string()
  .trim()
  .min(SMART_Q_MIN, `Type at least ${SMART_Q_MIN} letters.`)
  .max(SMART_Q_MAX, "That search is too long.");

/** GET /api/jobs/:id/applications/search?q= */
export const applicantSearchQuerySchema = z.object({ q: smartQ });

/** GET /api/search/candidates?q=&page= */
export const candidateSearchQuerySchema = z.object({
  q: smartQ,
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type CandidateSearchQuery = z.infer<typeof candidateSearchQuerySchema>;

/** PATCH /api/super/ai/search-settings — the two search limits the super-admin sets. */
export const aiSearchSettingsSchema = z.object({
  aiDailyEmbeds: z
    .number({ error: "Enter the daily limit as a number." })
    .int("Enter a whole number.")
    .min(1, "The daily limit must be at least 1.")
    .max(AI_DAILY_EMBEDS_MAX, `The daily limit can be at most ${AI_DAILY_EMBEDS_MAX.toLocaleString("en-IN")}.`),
  aiSearchesPerHour: z
    .number({ error: "Enter the limit as a number." })
    .int("Enter a whole number.")
    .min(1, "A person must be allowed at least 1 smart search an hour.")
    .max(AI_SEARCHES_PER_HOUR_MAX, `A person can be allowed at most ${AI_SEARCHES_PER_HOUR_MAX.toLocaleString("en-IN")} an hour.`),
});
export type AiSearchSettingsBody = z.infer<typeof aiSearchSettingsSchema>;
