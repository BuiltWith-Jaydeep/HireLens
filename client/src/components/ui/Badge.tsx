// Status + stage badges.
// design.md §8: never rely on color alone — every badge carries a text label.

import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { scoreColor } from "@shared/scoring";
import type { JobStatus, StageInfo } from "@shared/types";
import { JOB_STATUS_LABEL, stageColor } from "@shared/types";

interface BadgeProps {
  children: ReactNode;
  /** Any CSS color; the fill is derived from it at low opacity. */
  color?: string;
  className?: string;
  size?: "sm" | "md";
  title?: string;
}

export function Badge({
  children,
  color = "var(--ink-2)",
  className,
  size = "md",
  title,
}: BadgeProps) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full font-medium whitespace-nowrap",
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
      <span className="truncate">{children}</span>
    </span>
  );
}

/** Pipeline stage badge — the job's own stage name, color + label together. */
export function StageBadge({
  stage,
  size = "md",
}: {
  stage: Pick<StageInfo, "name" | "kind" | "position">;
  size?: "sm" | "md";
}) {
  return (
    <Badge color={stageColor(stage)} size={size} title={stage.name}>
      {stage.name}
    </Badge>
  );
}

const JOB_STATUS_COLOR: Record<JobStatus, string> = {
  draft: "var(--ink-muted)",
  published: "var(--success)",
  closing: "var(--warning)",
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

/** Recruiter's 1–10 evaluation score — used on Kanban cards + the panel. */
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
      title={`Recruiter score ${score} out of 10`}
    >
      {score}/10
    </span>
  );
}

/** AI match score (0–100) — separate from the recruiter's 1–10 score. */
export function MatchScoreBadge({
  score,
  label = "AI match",
}: {
  score: number | null | undefined;
  label?: string;
}) {
  const color = scoreColor(score);
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums"
      style={{
        background: `color-mix(in srgb, ${color} 14%, transparent)`,
        color,
      }}
      title={
        score == null
          ? "No AI match score for this application"
          : `${label} ${score} out of 100`
      }
    >
      <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M12 2l1.9 5.8L20 9.7l-5 3.7L16.9 20 12 16.3 7.1 20 9 13.4 4 9.7l6.1-1.9z" />
      </svg>
      {score == null ? "Not scored" : `${label} ${score}`}
    </span>
  );
}
