// Determinate progress bar — rules.md Rule 12: use this (not a spinner) when
// we know how far along we are, i.e. the resume upload.

import { cn } from "../../lib/utils";

interface ProgressProps {
  /** 0–100 */
  value: number;
  label?: string;
  className?: string;
}

export function Progress({ value, label, className }: ProgressProps) {
  const pct = Math.min(100, Math.max(0, Math.round(value)));

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && (
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[var(--ink-2)]">{label}</span>
          <span className="tabular-nums text-[var(--ink-muted)]">{pct}%</span>
        </div>
      )}
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-white/50"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label ?? "Upload progress"}
      >
        <div
          className="h-full rounded-full transition-[width] duration-200 ease-out"
          style={{ width: `${pct}%`, background: "var(--role)" }}
        />
      </div>
    </div>
  );
}
