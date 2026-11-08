// AI match-score filter + card sort for a job's board.
// Segmented control (All / 80–100 / 60–79 / Below 60 / Not scored) with live
// counts, so a recruiter can focus on the strongest matches without losing
// sight of how many candidates each band holds.

import { Select } from "../../components/ui/Select";
import { cn } from "../../lib/utils";
import { SCORE_BAND_LABEL, scoreBand, type ScoreBand } from "@shared/scoring";
import type { Application } from "@shared/types";
import type { CardSort } from "./boardModel";

const BANDS: ScoreBand[] = ["all", "high", "mid", "low", "none"];

const SORT_LABEL: Record<CardSort, string> = {
  newest: "Newest first",
  match: "AI match score",
  evaluation: "Recruiter score",
};

interface ScoreFilterBarProps {
  apps: Application[];
  band: ScoreBand;
  onBand: (band: ScoreBand) => void;
  sort: CardSort;
  onSort: (sort: CardSort) => void;
}

export function ScoreFilterBar({ apps, band, onBand, sort, onSort }: ScoreFilterBarProps) {
  const count = (b: ScoreBand) =>
    b === "all" ? apps.length : apps.filter((a) => scoreBand(a.matchScore) === b).length;

  return (
    <div className="glass flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p id="score-band-label" className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
          AI match score
        </p>
        <div
          role="radiogroup"
          aria-labelledby="score-band-label"
          className="hl-scroll -mx-1 flex gap-1 overflow-x-auto px-1 pb-0.5"
        >
          {BANDS.map((b) => {
            const active = b === band;
            return (
              <button
                key={b}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onBand(b)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 r-sm px-2.5 py-1.5 text-xs font-semibold transition-colors",
                  active
                    ? "text-ink-invert elev-1"
                    : "bg-wash-2 text-[var(--ink-2)] hover:bg-surface-solid/80 hover:text-[var(--ink)]"
                )}
                style={active ? { background: "var(--role)" } : undefined}
              >
                {SCORE_BAND_LABEL[b]}
                <span
                  className={cn(
                    "rounded-full px-1.5 text-micro tabular-nums",
                    active ? "bg-surface-solid/25" : "bg-shade-1"
                  )}
                >
                  {count(b)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <label className="flex shrink-0 items-center gap-2 text-sm">
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
          Sort cards
        </span>
        <Select
          className="hl-select min-h-9 py-1.5 text-sm sm:w-44"
          value={sort}
          onChange={(e) => onSort(e.target.value as CardSort)}
        >
          {(Object.keys(SORT_LABEL) as CardSort[]).map((s) => (
            <option key={s} value={s}>
              {SORT_LABEL[s]}
            </option>
          ))}
        </Select>
      </label>
    </div>
  );
}
