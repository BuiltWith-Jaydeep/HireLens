// FRONTEND-PHASE STAND-IN for AI resume scoring.
//
// The planned backend sends the resume's extracted text to Gemini and gets
// strict JSON back:
//   general:  { "score": 0-100, "feedback": ["…", "…"] }        (resume alone)
//   match:    { "matchScore": 0-100, "feedback": ["…", "…"] }   (resume vs job)
// Until then these pure, DETERMINISTIC heuristics return the same shapes, so
// the same file always gets the same score and every UI state can be built
// and tested. Nothing here is real AI — see docs (AI resume scoring).

import type { ResumeScore } from "./types/index.js";

/** Below this the mock treats the PDF as having no extractable text — the
 *  same case the backend reports for scanned/image-only PDFs. */
export const MIN_READABLE_BYTES = 3 * 1024;

export class UnreadableResumeError extends Error {
  constructor() {
    super("unreadable_resume");
    this.name = "UnreadableResumeError";
  }
}

/** Small stable string hash (FNV-1a). */
function hash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const GENERAL_TIPS = [
  "Add measurable outcomes — change 'led a team' to 'led a team of 5, cut delivery time 20%'.",
  "Open with a 2–3 line summary that states your role, years of experience and core skills.",
  "Remove tables, columns and graphics — ATS parsers read them out of order. Use one column.",
  "Give skills their own 'Skills' section instead of hiding them inside job descriptions.",
  "Start each bullet with a strong verb (Built, Reduced, Shipped) instead of 'Responsible for'.",
  "Add month and year to every role and project so your progression is easy to follow.",
  "Link a portfolio, GitHub or LinkedIn so reviewers can check your work.",
  "Trim to 1–2 pages — cut older, unrelated roles so your strongest work stays visible.",
];

/** Pick `n` distinct items from a list, deterministically from a seed. */
function pick<T>(list: T[], n: number, seed: number): T[] {
  const out: T[] = [];
  let s = seed;
  const pool = [...list];
  while (out.length < n && pool.length) {
    s = Math.imul(s ^ (s >>> 13), 0x5bd1e995) >>> 0;
    out.push(pool.splice(s % pool.length, 1)[0]!);
  }
  return out;
}

/**
 * General resume score — judged ON ITS OWN MERITS ONLY (no job context), since
 * the same resume may later go to very different roles.
 * @throws UnreadableResumeError when the file has no readable text.
 */
export function scoreResumeGeneral(
  file: { fileName: string; sizeBytes: number },
  /** The server knows whether the PDF has text (it read it); the mock guesses from the size. */
  readable: boolean = file.sizeBytes >= MIN_READABLE_BYTES
): ResumeScore {
  if (!readable) throw new UnreadableResumeError();

  const h = hash(`${file.fileName.toLowerCase()}|${file.sizeBytes}`);
  const score = 48 + (h % 47); // 48–94
  const count = score >= 80 ? 2 : 3;
  return { score, feedback: pick(GENERAL_TIPS, count, h) };
}

const STOP_WORDS = new Set(
  "about above after again against also and any are because been before being below between both but can could did does doing down during each few for from further had has have having her here hers him his how into its itself just more most must nor not now off once only other our ours out over own same she should some such than that the their theirs them then there these they this those through too under until very was were what when where which while who whom why will with would you your years year work team role plus bonus least strong clear real able using across within ideally including experience".split(
    " "
  )
);

function keywords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9+#.\s-]/g, " ")
      .split(/\s+/)
      .map((w) => w.replace(/^[.-]+|[.-]+$/g, ""))
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !/^\d+$/.test(w))
  );
}

export interface MatchInput {
  job: {
    title: string;
    description: string;
    requirements: string[];
    responsibilities: string[];
  };
  candidate: {
    headline?: string;
    skills?: string[];
    coverNote?: string;
    resumeFileName?: string;
  };
}

/** Job-match score — the resume WITH this job's description. Computed once
 *  per application, at submission. */
export function scoreJobMatch(input: MatchInput): {
  matchScore: number;
  feedback: string[];
} {
  const { job, candidate } = input;
  // Requirements and the title carry the signal; the description adds a
  // little context without letting long prose dominate.
  const jobWords = keywords(
    [job.title, ...job.requirements, ...job.responsibilities].join(" ")
  );
  const candWords = keywords(
    [
      candidate.headline ?? "",
      ...(candidate.skills ?? []),
      candidate.coverNote ?? "",
      (candidate.resumeFileName ?? "").replace(/\.pdf$/i, "").replace(/[-_]/g, " "),
    ].join(" ")
  );

  const matched = [...jobWords].filter((w) => candWords.has(w));
  const missing = [...jobWords].filter((w) => !candWords.has(w));
  const ratio = jobWords.size ? matched.length / jobWords.size : 0;

  const h = hash(`${job.title}|${[...candWords].sort().join(",")}`);
  const jitter = (h % 11) - 5; // −5…+5 keeps identical inputs identical
  const matchScore = Math.max(0, Math.min(100, Math.round(38 + ratio * 170 + jitter)));

  const feedback: string[] = [];
  const gaps = missing.slice(0, 3);
  if (gaps.length) {
    feedback.push(
      `The job asks for ${gaps.map((g) => `'${g}'`).join(", ")} — add a bullet or project that shows it, if you have it.`
    );
  }
  if (matched.length) {
    feedback.push(
      `Relevant overlap: ${matched.slice(0, 4).join(", ")}. Put these near the top of the resume.`
    );
  } else {
    feedback.push("Little overlap with this role's requirements — tailor the summary and skills to it.");
  }
  if (!candidate.coverNote) {
    feedback.push("No cover note — two lines on why this role fits would help.");
  }

  return { matchScore, feedback: feedback.slice(0, 3) };
}

/** Score bands used by the recruiter filter (80–100 / 60–79 / below 60). */
export type ScoreBand = "all" | "high" | "mid" | "low" | "none";

export const SCORE_BAND_LABEL: Record<ScoreBand, string> = {
  all: "All",
  high: "80–100",
  mid: "60–79",
  low: "Below 60",
  none: "Not scored",
};

export function scoreBand(score: number | null | undefined): Exclude<ScoreBand, "all"> {
  if (score == null) return "none";
  if (score >= 80) return "high";
  if (score >= 60) return "mid";
  return "low";
}

export function scoreColor(score: number | null | undefined): string {
  const band = scoreBand(score);
  return band === "high"
    ? "var(--success)"
    : band === "mid"
      ? "var(--warning)"
      : band === "low"
        ? "var(--danger)"
        : "var(--ink-muted)";
}

/** One-line verdict for a general resume score. */
export function scoreVerdict(score: number): string {
  if (score >= 80) return "Strong resume";
  if (score >= 60) return "Good — a few fixes will lift it";
  return "Needs work";
}
