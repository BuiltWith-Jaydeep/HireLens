// One Kanban stage column — rendered from the job's own pipeline.
// design.md §6: `.glass-subtle` body, header tinted with its stage color.
// Long stage names truncate with a tooltip; the column grows to fill the
// board when a job has only a few stages.

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { Application, StageInfo } from "../../types";
import { stageColor } from "../../types";
import { isOutcomeKind } from "../../lib/pipeline";
import { CandidateCard } from "./CandidateCard";
import { cn } from "../../lib/utils";
import { ExamIcon, LockIcon } from "../../components/ui/icons";
import type { ExamResultView, ExamStageStats } from "../../lib/exam/scoring";
import { ExamColumnSummary } from "../exam/ExamBits";

interface StageColumnProps {
  stage: Pick<StageInfo, "id" | "name" | "kind" | "position">;
  apps: Application[];
  /** Unfiltered count — shown as "shown/total" while a filter is active. */
  total: number;
  onOpen: (app: Application) => void;
  /** No dragging in or out (closed job, admin view, Withdrawn column). */
  readOnly?: boolean;
  /** Cards stay draggable but nothing can be dropped here. */
  dropDisabled?: boolean;
  /** Drop hint while a card is being dragged: can it land here? */
  dropState?: "ok" | "blocked" | null;
  className?: string;
  /** Present when this column is an exam stage. */
  exam?: {
    stats: ExamStageStats;
    resultFor: (appId: string) => ExamResultView | null;
    /** Omitted on a read-only board: no Import action. */
    onImport?: () => void;
  };
}

export function StageColumn({
  stage,
  apps,
  total,
  onOpen,
  readOnly,
  dropDisabled,
  dropState,
  className,
  exam,
}: StageColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: stage.id,
    disabled: readOnly || dropDisabled,
  });
  const color = stageColor(stage);
  const outcome = isOutcomeKind(stage.kind);
  const filtered = apps.length !== total;

  return (
    <div
      ref={setNodeRef}
      data-stage-id={stage.id}
      className={cn(
        "glass-subtle flex h-full min-h-[18rem] w-[17rem] shrink-0 flex-col transition-all sm:min-w-[17rem] sm:flex-1 sm:basis-0",
        outcome && "opacity-90",
        dropState === "blocked" && "opacity-50",
        className
      )}
      style={
        isOver && dropState !== "blocked"
          ? ({
              boxShadow: `0 0 0 2px ${color}`,
              background: `color-mix(in srgb, ${color} 8%, var(--glass-bg-subtle))`,
            } as React.CSSProperties)
          : undefined
      }
      aria-label={`${stage.name}: ${total} candidate${total === 1 ? "" : "s"}`}
    >
      {/* Column header, tinted with the stage color */}
      <div
        className="flex items-center justify-between gap-2 rounded-t-xl px-3 py-2.5"
        style={{ background: `color-mix(in srgb, ${color} 14%, transparent)` }}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
          <span className="truncate text-sm font-semibold" style={{ color }} title={stage.name}>
            {stage.name}
          </span>
          {exam && (
            <span
              className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]"
              title="Exam stage"
            >
              <ExamIcon size={11} aria-hidden /> Exam
            </span>
          )}
          {stage.kind === "final" && (
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
              Final
            </span>
          )}
          {stage.kind === "withdrawn" && (
            <span className="shrink-0 text-[var(--ink-muted)]" title="Set by candidates only">
              <LockIcon size={12} aria-hidden />
            </span>
          )}
        </span>
        <span
          className="shrink-0 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums"
          style={{ background: `color-mix(in srgb, ${color} 18%, transparent)`, color }}
          title={filtered ? `${apps.length} shown of ${total}` : undefined}
        >
          {filtered ? `${apps.length}/${total}` : total}
        </span>
      </div>

      {exam && <ExamColumnSummary stats={exam.stats} onImport={exam.onImport} stageName={stage.name} />}

      <div className="hl-scroll flex max-h-[34rem] flex-1 flex-col gap-2.5 overflow-y-auto p-2.5">
        <SortableContext items={apps.map((a) => a.id)} strategy={verticalListSortingStrategy}>
          {apps.length === 0 ? (
            // Rule 3: an empty column explains itself, never blank.
            <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-[var(--glass-border-soft)] px-3 py-8 text-center">
              <p className="text-xs text-[var(--ink-muted)]">
                {filtered && total > 0
                  ? "No candidates in this score range"
                  : stage.kind === "withdrawn"
                    ? "Nobody has withdrawn"
                    : stage.kind === "declined"
                      ? "No offers declined"
                    : stage.kind === "rejected"
                      ? "No one rejected yet"
                      : "No candidates in this stage yet"}
              </p>
            </div>
          ) : (
            apps.map((app) => (
              <CandidateCard
                key={app.id}
                app={app}
                onOpen={onOpen}
                readOnly={readOnly || outcome || stage.kind === "final"}
                exam={exam ? { result: exam.resultFor(app.id) } : undefined}
              />
            ))
          )}
        </SortableContext>
      </div>
    </div>
  );
}
