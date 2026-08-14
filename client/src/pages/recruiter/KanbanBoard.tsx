// Pipeline / Kanban Board — 🧑‍💼 THE FLAGSHIP PAGE (pages-and-dataflow.md §12).
//
// Columns = stages, cards = applicants, drag = one PATCH on `stage`.
// Rule 12 optimistic UI is the key behaviour: the card moves INSTANTLY and
// rolls back with a toast if the update fails (handled in useUpdateStage).
//
// RESPONSIVE: the board scrolls horizontally on small screens (that is the
// correct interaction for a Kanban, not a broken layout) — but because
// horizontal drag on a horizontally-scrolling touch surface is awkward, every
// card also exposes an explicit stage <select> in the evaluation panel. On
// mobile we additionally offer a single-column stage picker so the board is
// genuinely usable, not just technically present.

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
import { Link, useParams } from "react-router-dom";
import { useApplications, useUpdateStage } from "../../hooks/useApplications";
import { useJob } from "../../hooks/useJobs";
import { toast } from "../../stores/uiStore";
import { StageColumn } from "../../features/kanban/StageColumn";
import { CandidateCard } from "../../features/kanban/CandidateCard";
import { EvaluationPanel } from "../../features/kanban/EvaluationPanel";
import {
  Button,
  Card,
  EmptyState,
  ErrorBoundary,
  PageHeader,
  Skeleton,
  StateWrapper,
  humanizeError,
} from "../../components/ui";
import { ArrowLeftIcon, UsersIcon } from "../../components/ui/icons";
import type { Application, Stage } from "../../types";
import { STAGE_LABEL, STAGE_ORDER } from "../../types";

export default function KanbanBoard() {
  const { id: jobId } = useParams<{ id: string }>();
  const job = useJob(jobId);
  const apps = useApplications(jobId);
  const updateStage = useUpdateStage(jobId ?? "");

  const [dragging, setDragging] = useState<Application | null>(null);
  const [selected, setSelected] = useState<Application | null>(null);
  // Mobile-only: which single stage column is visible.
  const [mobileStage, setMobileStage] = useState<Stage>("applied");

  const sensors = useSensors(
    // A small activation distance keeps a tap-to-open from starting a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const byStage = useMemo(() => {
    const map = new Map<Stage, Application[]>();
    for (const s of STAGE_ORDER) map.set(s, []);
    for (const a of apps.data ?? []) map.get(a.stage)?.push(a);
    return map;
  }, [apps.data]);

  const move = (app: Application, stage: Stage) => {
    if (app.stage === stage) return;
    updateStage.mutate(
      { applicationId: app.id, stage },
      {
        onSuccess: () => {
          toast.success(
            `${app.candidateName} moved to ${STAGE_LABEL[stage]}`,
            "They've been notified."
          );
          // Keep the open panel in sync with the new stage.
          setSelected((cur) =>
            cur && cur.id === app.id ? { ...cur, stage } : cur
          );
        },
        onError: (err) => {
          const { message, action } = humanizeError(err);
          // Rule 6: the rollback already happened; the toast explains why.
          toast.error(message, action);
        },
      }
    );
  };

  const handleDragStart = (e: DragStartEvent) => {
    const app = (e.active.data.current as { app?: Application } | undefined)?.app;
    setDragging(app ?? null);
  };

  const handleDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const { active, over } = e;
    if (!over) return;

    const app = (active.data.current as { app?: Application } | undefined)?.app;
    if (!app) return;

    // The drop target is either a column (droppable id = stage) or another
    // card (in which case we take that card's stage).
    const overId = String(over.id);
    const overStage = STAGE_ORDER.includes(overId as Stage)
      ? (overId as Stage)
      : ((over.data.current as { app?: Application } | undefined)?.app?.stage ??
        null);

    if (overStage) move(app, overStage);
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={job.data?.title ?? "Pipeline"}
        description={
          job.data
            ? `${job.data.location} · ${apps.data?.length ?? 0} applicant${
                (apps.data?.length ?? 0) === 1 ? "" : "s"
              }`
            : "Loading the board…"
        }
        above={
          <Link
            to="/recruiter/jobs"
            className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-[var(--ink-2)] no-underline transition-colors hover:text-[var(--ink)]"
          >
            <ArrowLeftIcon size={16} aria-hidden />
            Manage jobs
          </Link>
        }
        action={
          job.data ? (
            <Button
              variant="secondary"
              onClick={() => window.open(`/jobs/${job.data.id}`, "_blank")}
            >
              View public posting
            </Button>
          ) : undefined
        }
      />

      <ErrorBoundary area="the pipeline board">
        <StateWrapper
          isLoading={apps.isLoading}
          isError={apps.isError}
          error={apps.error}
          data={apps.data}
          onRetry={() => apps.refetch()}
          loading={
            <div className="hl-scroll flex gap-4 overflow-x-auto pb-2">
              {STAGE_ORDER.map((s) => (
                <div
                  key={s}
                  className="glass-subtle flex w-[17rem] shrink-0 flex-col gap-2.5 p-2.5 sm:w-[19rem]"
                >
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-20 w-full" />
                </div>
              ))}
            </div>
          }
          empty={
            <EmptyState
              icon={<UsersIcon size={24} />}
              title="No one's applied to this job yet"
              description="As soon as candidates apply they'll appear here as cards you can move through the pipeline."
            >
              {job.data && (
                <Button
                  variant="secondary"
                  onClick={() => window.open(`/jobs/${job.data.id}`, "_blank")}
                >
                  View the public posting
                </Button>
              )}
            </EmptyState>
          }
        >
          {() => (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
              onDragCancel={() => setDragging(null)}
            >
              {/* ---------- Tablet + desktop: full board ---------- */}
              <div className="hl-scroll -mx-4 hidden gap-4 overflow-x-auto px-4 pb-3 sm:flex">
                {STAGE_ORDER.map((stage) => (
                  <StageColumn
                    key={stage}
                    stage={stage}
                    apps={byStage.get(stage) ?? []}
                    onOpen={setSelected}
                  />
                ))}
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
                    value={mobileStage}
                    onChange={(e) => setMobileStage(e.target.value as Stage)}
                  >
                    {STAGE_ORDER.map((s) => (
                      <option key={s} value={s}>
                        {STAGE_LABEL[s]} ({byStage.get(s)?.length ?? 0})
                      </option>
                    ))}
                  </select>
                </Card>

                <div className="w-full [&>div]:w-full">
                  <StageColumn
                    stage={mobileStage}
                    apps={byStage.get(mobileStage) ?? []}
                    onOpen={setSelected}
                  />
                </div>

                <p className="text-center text-xs text-[var(--ink-muted)]">
                  Tap a candidate to review them and change their stage.
                </p>
              </div>

              {/* The card that follows the cursor while dragging. */}
              <DragOverlay>
                {dragging ? (
                  <div className="w-[17rem] sm:w-[19rem]">
                    <CandidateCard app={dragging} onOpen={() => {}} isDragging />
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          )}
        </StateWrapper>
      </ErrorBoundary>

      <EvaluationPanel
        app={selected}
        jobId={jobId ?? ""}
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        onStageChange={move}
      />
    </div>
  );
}
