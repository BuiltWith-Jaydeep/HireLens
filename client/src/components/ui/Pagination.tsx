// Pagination — numbered pages for a long list (the public job board).
// Shows the first and last page, the current one and its neighbours, with
// "…" for the gaps, so the control stays one row at any length.

import { cn } from "../../lib/utils";
import { playCue } from "../../lib/sound";
import { pageList } from "../../lib/utils/pageList";

interface PaginationProps {
  /** 1-based current page. */
  page: number;
  /** Total number of pages (the control hides itself when there is one). */
  pageCount: number;
  onChange: (page: number) => void;
  /** What is being paged, for screen readers: "Job results". */
  label: string;
  className?: string;
}

const cell =
  "hl-press grid h-11 min-w-11 place-items-center r-md px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50";

export function Pagination({ page, pageCount, onChange, label, className }: PaginationProps) {
  if (pageCount <= 1) return null;
  const go = (next: number) => {
    playCue("navigate");
    onChange(next);
  };
  return (
    <nav aria-label={label} className={cn("flex flex-wrap items-center justify-center gap-2", className)}>
      <button
        type="button"
        className={cn(cell, "glass text-[var(--ink)] hover:bg-wash-4")}
        onClick={() => go(page - 1)}
        disabled={page <= 1}
      >
        Previous
      </button>
      {pageList(page, pageCount).map((p, i) =>
        p === null ? (
          <span key={`gap-${i}`} aria-hidden className="px-1 text-sm text-[var(--ink-muted)]">
            …
          </span>
        ) : (
          <button
            key={p}
            type="button"
            aria-label={`Page ${p}`}
            aria-current={p === page ? "page" : undefined}
            onClick={() => go(p)}
            className={cn(cell, p === page ? "text-ink-invert elev-1" : "glass text-[var(--ink)] hover:bg-wash-4")}
            style={p === page ? { background: "var(--role)" } : undefined}
          >
            {p}
          </button>
        )
      )}
      <button
        type="button"
        className={cn(cell, "glass text-[var(--ink)] hover:bg-wash-4")}
        onClick={() => go(page + 1)}
        disabled={page >= pageCount}
      >
        Next
      </button>
    </nav>
  );
}
