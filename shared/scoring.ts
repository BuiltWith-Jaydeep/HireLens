// Score bands, colours and verdicts for an AI score — shared by the screens
// that show one. (The scores themselves come from the server.)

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
