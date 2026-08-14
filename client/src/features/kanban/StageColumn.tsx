// One Kanban stage column.
// design.md §6: `.glass-subtle` body, header tinted with its stage color.

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { Application, Stage } from "../../types";
import { STAGE_COLOR, STAGE_LABEL } from "../../types";
import { CandidateCard } from "./CandidateCard";
import { cn } from "../../lib/utils";

interface StageColumnProps {
  stage: Stage;
  apps: Application[];
  onOpen: (app: Application) => void;
}

export function StageColumn({ stage, apps, onOpen }: StageColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const color = STAGE_COLOR[stage];

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "glass-subtle flex h-full min-h-[18rem] w-[17rem] shrink-0 flex-col transition-colors sm:w-[19rem]",
        isOver && "ring-2"
      )}
      style={
        isOver
          ? ({
              // A clear drop target without changing layout.
              boxShadow: `0 0 0 2px ${color}`,
              background: `color-mix(in srgb, ${color} 8%, var(--glass-bg-subtle))`,
            } as React.CSSProperties)
          : undefined
      }
    >
      {/* Column header, tinted with the stage color */}
      <div
        className="flex items-center justify-between gap-2 rounded-t-xl px-3 py-2.5"
        style={{ background: `color-mix(in srgb, ${color} 14%, transparent)` }}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: color }}
          />
          <span
            className="truncate text-sm font-semibold"
            style={{ color }}
          >
            {STAGE_LABEL[stage]}
          </span>
        </span>
        <span
          className="shrink-0 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums"
          style={{
            background: `color-mix(in srgb, ${color} 18%, transparent)`,
            color,
          }}
        >
          {apps.length}
        </span>
      </div>

      <div className="hl-scroll flex flex-1 flex-col gap-2.5 overflow-y-auto p-2.5">
        <SortableContext
          items={apps.map((a) => a.id)}
          strategy={verticalListSortingStrategy}
        >
          {apps.length === 0 ? (
            // Rule 3: an empty column explains itself, never blank.
            <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-[var(--glass-border-soft)] px-3 py-8 text-center">
              <p className="text-xs text-[var(--ink-muted)]">
                No candidates in this stage yet
              </p>
            </div>
          ) : (
            apps.map((app) => (
              <CandidateCard key={app.id} app={app} onOpen={onOpen} />
            ))
          )}
        </SortableContext>
      </div>
    </div>
  );
}
