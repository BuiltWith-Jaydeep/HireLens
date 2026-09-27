// The Kanban board for ONE job — columns come from that job's own pipeline,
// then the two system outcomes (Rejected, Withdrawn).
//
// Kanban is a VIEW over application state: every card is an application from
// `apps` (this job only) placed in the column matching its stageId. Nothing
// here stores stage data of its own, so the board can't drift from the
// applications. Used by the recruiter board (draggable) and the admin's
// read-only pipeline view.
//
// RESPONSIVE: tablet/desktop scroll horizontally (the right interaction for a
// Kanban); a job with only a few stages stretches its columns to fill the
// width. Mobile shows one stage at a time with a picker.

import { useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { Card } from "../../components/ui";
import { checkMove } from "../../lib/pipeline";
import type { ScoreBand } from "../../lib/scoring";
import type { Application, Job, StageInfo } from "../../types";
import { CandidateCard } from "./CandidateCard";
import { ScoreFilterBar } from "./ScoreFilterBar";
import { boardColumns, filterAndSort, type CardSort } from "./boardModel";
import { StageColumn } from "./StageColumn";

interface PipelineBoardProps {
  job: Pick<Job, "pipeline" | "status">;
  apps: Application[];
  onOpen: (app: Application) => void;
  /** Called with a drop target; the page decides (rules, confirm, save). */
  onMove?: (app: Application, stageId: string) => void;
  readOnly?: boolean;
}

/** Cards grouped by the column they sit in (only this job's columns). */
function groupByStage(list: Application[], columns: StageInfo[]) {
  const map = new Map<string, Application[]>(columns.map((c) => [c.id, []]));
  for (const a of list) map.get(a.stageId)?.push(a);
  return map;
}

export function PipelineBoard({ job, apps, onOpen, onMove, readOnly }: PipelineBoardProps) {
  const [band, setBand] = useState<ScoreBand>("all");
  const [sort, setSort] = useState<CardSort>("newest");
  const [dragging, setDragging] = useState<Application | null>(null);
  const [mobileStage, setMobileStage] = useState<string>("applied");

  const locked = readOnly || job.status === "closed";
  const columns = useMemo(() => boardColumns(job.pipeline), [job.pipeline]);
  const visible = useMemo(() => filterAndSort(apps, band, sort), [apps, band, sort]);

  const byStage = useMemo(() => groupByStage(visible, columns), [visible, columns]);
  const totals = useMemo(() => groupByStage(apps, columns), [apps, columns]);

  const sensors = useSensors(
    // A small activation distance keeps a tap-to-open from starting a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragStart = (e: DragStartEvent) => {
    setDragging((e.active.data.current as { app?: Application } | undefined)?.app ?? null);
  };

  const handleDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const { active, over } = e;
    if (!over || !onMove) return;
    const app = (active.data.current as { app?: Application } | undefined)?.app;
    if (!app) return;

    // The drop target is a column (id = stage id) or another card (then take
    // that card's stage).
    const overApp = (over.data.current as { app?: Application } | undefined)?.app;
    const target = overApp ? overApp.stageId : String(over.id);
    if (target !== app.stageId) onMove(app, target);
  };

  const dropState = (stageId: string): "ok" | "blocked" | null =>
    dragging ? (checkMove(job, dragging.stageId, stageId).ok ? "ok" : "blocked") : null;

  const column = (c: StageInfo, className?: string) => (
    <StageColumn
      key={c.id}
      stage={c}
      apps={byStage.get(c.id) ?? []}
      total={totals.get(c.id)?.length ?? 0}
      onOpen={onOpen}
      readOnly={locked}
      dropDisabled={c.kind === "withdrawn"}
      dropState={dragging && c.id !== dragging.stageId ? dropState(c.id) : null}
      className={className}
    />
  );

  const pipelineCols = columns.filter((c) => c.kind !== "rejected" && c.kind !== "withdrawn");
  const outcomeCols = columns.filter((c) => c.kind === "rejected" || c.kind === "withdrawn");
  const mobileCol = columns.find((c) => c.id === mobileStage) ?? columns[0];

  const board = (
    <>
      {/* ---------- Tablet + desktop: full board ---------- */}
      <div className="hl-scroll -mx-4 hidden gap-4 overflow-x-auto px-4 pb-3 sm:flex" aria-label="Pipeline board">
        {pipelineCols.map((c) => column(c))}
        <div aria-hidden className="w-px shrink-0 self-stretch bg-[var(--glass-border)]" />
        {outcomeCols.map((c) => column(c, "sm:flex-none sm:w-[15rem] sm:min-w-[15rem]"))}
      </div>

      {/* ---------- Mobile: one stage at a time ---------- */}
      <div className="flex flex-col gap-3 sm:hidden">
        <Card padded={false} className="p-2">
          <label htmlFor="mobile-stage" className="sr-only">
            Choose a pipeline stage
          </label>
          <select
            id="mobile-stage"
            className="hl-select"
            value={mobileCol.id}
            onChange={(e) => setMobileStage(e.target.value)}
          >
            {columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({totals.get(c.id)?.length ?? 0})
              </option>
            ))}
          </select>
        </Card>
        <div className="w-full [&>div]:w-full">{column(mobileCol)}</div>
        <p className="text-center text-xs text-[var(--ink-muted)]">
          {locked
            ? "Tap a candidate to see their details."
            : "Tap a candidate to review them and change their stage."}
        </p>
      </div>
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      <ScoreFilterBar apps={apps} band={band} onBand={setBand} sort={sort} onSort={setSort} />

      {locked ? (
        // A read-only board still needs a DnD context for the sortable hooks.
        <DndContext>{board}</DndContext>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setDragging(null)}
        >
          {board}
          {/* The card that follows the cursor while dragging. */}
          <DragOverlay>
            {dragging ? (
              <div className="w-[17rem]">
                <CandidateCard app={dragging} onOpen={() => {}} isDragging />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}
