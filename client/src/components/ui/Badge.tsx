// Status + stage badges.
// design.md §8: never rely on color alone — every badge carries a text label.

import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import type { JobStatus, Stage } from "../../types";
import { JOB_STATUS_LABEL, STAGE_COLOR, STAGE_LABEL } from "../../types";

interface BadgeProps {
  children: ReactNode;
  /** Any CSS color; the fill is derived from it at low opacity. */
  color?: string;
  className?: string;
  size?: "sm" | "md";
}

export function Badge({
  children,
  color = "var(--ink-2)",
  className,
  size = "md",
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full font-medium whitespace-nowrap",
        size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-xs",
        className
      )}
      style={{
        // color-mix keeps one source of truth for the tint.
        background: `color-mix(in srgb, ${color} 15%, transparent)`,
        color,
      }}
    >
      <span
        aria-hidden
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ background: color }}
      />
      {children}
    </span>
  );
}

/** Pipeline stage badge — color + label, always together. */
export function StageBadge({
  stage,
  size = "md",
}: {
  stage: Stage;
  size?: "sm" | "md";
}) {
  return (
    <Badge color={STAGE_COLOR[stage]} size={size}>
      {STAGE_LABEL[stage]}
    </Badge>
  );
}

const JOB_STATUS_COLOR: Record<JobStatus, string> = {
  draft: "var(--ink-muted)",
  published: "var(--success)",
  closed: "var(--danger)",
};

export function JobStatusBadge({
  status,
  size = "md",
}: {
  status: JobStatus;
  size?: "sm" | "md";
}) {
  return (
    <Badge color={JOB_STATUS_COLOR[status]} size={size}>
      {JOB_STATUS_LABEL[status]}
    </Badge>
  );
}

/** Score chip used on Kanban cards + the evaluation panel. */
export function ScoreBadge({ score }: { score: number }) {
  const color =
    score >= 8
      ? "var(--success)"
      : score >= 5
        ? "var(--warning)"
        : "var(--danger)";
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums"
      style={{
        background: `color-mix(in srgb, ${color} 15%, transparent)`,
        color,
      }}
      title={`Score ${score} out of 10`}
    >
      {score}/10
    </span>
  );
}
