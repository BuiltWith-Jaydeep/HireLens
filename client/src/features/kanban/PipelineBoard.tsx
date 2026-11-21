// The Kanban board for ONE job — columns come from that job's own pipeline,
// then the three system outcomes (Rejected, Withdrawn, Offer declined).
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
//
// EXAM stages look like every other column plus an "Exam" tag, a result
// summary, the Import action (owner boards only) and each card's latest
// result for that stage. Importing never moves a card.

import { Select } from "../../components/ui/Select";
import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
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
import { Button, Card } from "../../components/ui";
import { ARC_DROP_ANIMATION } from "../../lib/dragArc";
import { usePrefersReducedMotion } from "../../lib/motion";
import { playCue } from "../../lib/sound";
import { checkMove, isOutcomeKind } from "@shared/pipeline";
import { isExamStage } from "@shared/exam/eligibility";
import { examStageStats, latestResults, resultKey, viewResult } from "@shared/exam/scoring";
import type { ScoreBand } from "@shared/scoring";
import type { Application, ExamResult, Job, StageInfo } from "@shared/types";
import { CandidateCard } from "./CandidateCard";
import { BoardFilterPanel } from "./BoardFilterPanel";
import { applyFilters, NO_FILTERS, readFilters, writeFilters, type BoardFilters } from "./boardFilters";
import { ScoreFilterBar } from "./ScoreFilterBar";
import { boardColumns, filterAndSort, type CardSort } from "./boardModel";
import { StageColumn } from "./StageColumn";
import { BoardHighlight } from "./boardHighlight";

interface PipelineBoardProps {
  job: Pick<Job, "pipeline" | "status">;
  apps: Application[];
  onOpen: (app: Application) => void;
  /** Called with a drop target; the page decides (rules, confirm, save). */
  onMove?: (app: Application, stageId: string) => void;
  readOnly?: boolean;
  /** This job's exam results (all attempts). */
  examResults?: ExamResult[];
  /** Opens the import flow for an exam stage; omitted = no Import action. */
  onImportExam?: (stageId: string) => void;
  /** A board search's matches (B13b): those cards get a ring, the rest dim.
   *  null / omitted = no search. Cards never move or disappear because of it. */
  highlight?: ReadonlySet<string> | null;
}

/** Cards grouped by the column they sit in (only this job's columns). */
function groupByStage(list: Application[], columns: StageInfo[]) {
  const map = new Map<string, Application[]>(columns.map((c) => [c.id, []]));
  for (const a of list) map.get(a.stageId)?.push(a);
  return map;
}

export function PipelineBoard({
  job,
  apps,
  onOpen,
  onMove,
  readOnly,
  examResults = [],
  onImportExam,
  highlight = null,
}: PipelineBoardProps) {
  // The filters live in the URL (shareable, survive a reload); the sort is just a view choice.
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params), [params]);
  const setFilters = useCallback(
    (next: BoardFilters) => setParams((prev) => writeFilters(prev, next), { replace: true }),
    [setParams]
  );
  /** Picking a band clears a custom range: one score filter at a time. */
  const setBand = (band: ScoreBand) => setFilters({ ...filters, band, min: null, max: null });
  const [sort, setSort] = useState<CardSort>("newest");
  const [dragging, setDragging] = useState<Application | null>(null);
  const [mobileStage, setMobileStage] = useState<string>("applied");
  const reducedMotion = usePrefersReducedMotion();

  const locked = readOnly || job.status === "closed";
  const columns = useMemo(() => boardColumns(job.pipeline), [job.pipeline]);
  const filtered = useMemo(() => applyFilters(apps, filters, job, examResults), [apps, filters, job, examResults]);
  const visible = useMemo(() => filterAndSort(filtered, "all", sort), [filtered, sort]);
  const hasExam = useMemo(() => job.pipeline.some((s) => isExamStage(s)), [job.pipeline]);

  const byStage = useMemo(() => groupByStage(visible, columns), [visible, columns]);
  const latest = useMemo(() => latestResults(examResults), [examResults]);
  const totals = useMemo(() => groupByStage(apps, columns), [apps, columns]);

  const sensors = useSensors(
    // A small activation distance keeps a tap-to-open from starting a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragStart = (e: DragStartEvent) => {
    playCue("dragLift");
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
    if (target !== app.stageId) {
      // Sound only: `checkMove` is the same pure check the columns already use for
      // their drop state. The move itself is decided exactly as it was before.
      playCue(checkMove(job, app.stageId, target).ok ? "drop" : "invalidDrop");
      onMove(app, target);
    }
  };

  const dropState = (stageId: string): "ok" | "blocked" | null =>
    dragging ? (checkMove(job, dragging.stageId, stageId).ok ? "ok" : "blocked") : null;

  const examFor = (c: StageInfo) => {
    const stage = job.pipeline.find((s) => s.id === c.id);
    if (!isExamStage(stage)) return undefined;
    return {
      stats: examStageStats(stage.id, stage.exam, apps, examResults),
      resultFor: (appId: string) => {
        const r = latest.get(resultKey(appId, stage.id));
        return r ? viewResult(r, stage.exam) : null;
      },
      onImport: onImportExam && !locked ? () => onImportExam(stage.id) : undefined,
    };
  };

  const column = (c: StageInfo, className?: string) => (
    <StageColumn
      exam={examFor(c)}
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

  const pipelineCols = columns.filter((c) => !isOutcomeKind(c.kind));
  const outcomeCols = columns.filter((c) => isOutcomeKind(c.kind));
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
          <Select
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
          </Select>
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
    <BoardHighlight.Provider value={highlight}>
    <div className="flex flex-col gap-4">
      <ScoreFilterBar
        apps={apps}
        band={filters.min !== null || filters.max !== null ? "all" : filters.band}
        onBand={setBand}
        sort={sort}
        onSort={setSort}
      />
      <BoardFilterPanel
        apps={apps}
        columns={columns}
        hasExam={hasExam}
        filters={filters}
        onChange={setFilters}
        shown={visible.length}
        total={apps.length}
      />

      {visible.length === 0 && apps.length > 0 ? (
        <div className="glass-subtle flex flex-col items-center gap-3 px-6 py-12 text-center">
          <p className="text-base font-semibold text-[var(--ink)]">No applicants match these filters</p>
          <p className="max-w-md text-sm text-[var(--ink-2)]">Change a filter, or clear them all to see everyone on this board again.</p>
          <Button variant="secondary" onClick={() => setFilters(NO_FILTERS)}>
            Clear filters
          </Button>
        </div>
      ) : null}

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
          {/* The drop follows an arc into the column; with reduced motion there is no flight. */}
          <DragOverlay dropAnimation={reducedMotion ? null : ARC_DROP_ANIMATION}>
            {dragging ? (
              <div className="w-[17rem]">
                <CandidateCard app={dragging} onOpen={() => {}} isDragging />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}
    </div>
    </BoardHighlight.Provider>
  );
}
