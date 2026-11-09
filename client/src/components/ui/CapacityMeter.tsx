// "3 of 5 confirmed" — a job's hiring capacity at a glance.
// Reaching (or passing) the vacancies is an attention state, never a closed
// state: the meter says so in words, not just color (design.md §8).

import { cn } from "../../lib/utils";

interface CapacityMeterProps {
  confirmed: number;
  vacancies: number;
  /** Compact = number + bar only, for table cells. */
  compact?: boolean;
  className?: string;
}

export function CapacityMeter({
  confirmed,
  vacancies,
  compact,
  className,
}: CapacityMeterProps) {
  const exceeded = confirmed > vacancies;
  const reached = confirmed >= vacancies;
  const color = exceeded
    ? "var(--danger)"
    : reached
      ? "var(--warning)"
      : "var(--success)";
  const pct = vacancies > 0 ? Math.min(100, (confirmed / vacancies) * 100) : 0;
  const status = exceeded
    ? `Over capacity by ${confirmed - vacancies}`
    : reached
      ? "Capacity reached"
      : `${vacancies - confirmed} to go`;

  return (
    <div
      className={cn("flex min-w-[7.5rem] flex-col gap-1", className)}
      title={`${confirmed} of ${vacancies} confirmed — ${status}`}
    >
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-semibold tabular-nums text-[var(--ink)]">
          {confirmed}/{vacancies}
          {!compact && (
            <span className="font-normal text-[var(--ink-muted)]"> confirmed</span>
          )}
        </span>
        <span className="truncate font-medium" style={{ color }}>
          {status}
        </span>
      </div>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-wash-3"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={vacancies}
        aria-valuenow={confirmed}
        aria-label={`${confirmed} of ${vacancies} positions confirmed`}
      >
        <div
          className="h-full rounded-full transition-[width] duration-(--dur-slow)"
          style={{ width: `${pct}%`, background: color }}
        />
      </div>
    </div>
  );
}
