// Pure helpers behind the Kanban board: which columns a job's board has, and
// how the AI-score filter and sort pick the visible cards.

import { OUTCOME_STAGE_IDS, sorted, stageInfo } from "../../lib/pipeline";
import { scoreBand, type ScoreBand } from "../../lib/scoring";
import type { Application, Job, StageInfo } from "../../types";

export type CardSort = "newest" | "match" | "evaluation";

/** A job's board: its own pipeline, then Rejected, Withdrawn and Declined. */
export function boardColumns(pipeline: Job["pipeline"]): StageInfo[] {
  return [
    ...sorted(pipeline).map((s) => stageInfo(pipeline, s.id)),
    ...OUTCOME_STAGE_IDS.map((id) => stageInfo(pipeline, id)),
  ];
}

/** Apply the band filter and sort to one job's applications. */
export function filterAndSort(apps: Application[], band: ScoreBand, sort: CardSort): Application[] {
  const rows = band === "all" ? [...apps] : apps.filter((a) => scoreBand(a.matchScore) === band);
  return rows.sort((a, b) => {
    if (sort === "match") return (b.matchScore ?? -1) - (a.matchScore ?? -1);
    if (sort === "evaluation") return (b.latestScore ?? -1) - (a.latestScore ?? -1);
    return +new Date(b.createdAt) - +new Date(a.createdAt);
  });
}
