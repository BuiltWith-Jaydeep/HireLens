// The "Hiring pipeline" section of the job form.
//
// A recruiter picks a template, then adds, renames, removes and reorders the
// stages of THIS job. Applied (first) and the final hiring stage (last) are
// locked in place; the final stage can be renamed ("Hired", "Selected"…).
// Rejected, Withdrawn and Offer declined are added to every job automatically.
//
// Any middle stage can be switched to an EXAM stage, which opens its own
// settings (max marks, pass mark, eligibility, categories). Once an exam
// stage has imported results it can't be removed or switched back — the
// row explains why.
//
// Reordering uses the dnd-kit the project already ships with, and every row
// also has up/down buttons, so it works by keyboard and on touch.

import { useId, useState } from "react";
import { useLatest } from "../../hooks/useLatest";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button, ConfirmModal } from "../../components/ui";
import { toast } from "../../stores/uiStore";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ExamIcon,
  GripIcon,
  LockIcon,
  PlusIcon,
  TrashIcon,
} from "../../components/ui/icons";
import {
  MAX_STAGES,
  STAGE_NAME_MAX,
  asExamStage,
  asNormalStage,
  isExam,
  matchTemplate,
  newStageId,
  normalizeOrder,
  pipelineFromTemplate,
  sorted,
  type PipelineIssue,
} from "../../lib/pipeline";
import { validateExamConfig } from "../../lib/exam/scoring";
import { cn } from "../../lib/utils";
import type { ExamConfig, PipelineStage, PipelineTemplate } from "../../types";
import { ExamStageConfig } from "../exam/ExamStageConfig";
import { stageColor } from "../../types";

interface PipelineBuilderProps {
  value: PipelineStage[];
  /** The templates this user may start from (global + their company's),
   *  loaded from the PipelineTemplate table. */
  templates: PipelineTemplate[];
  /** Offered when the stages are custom: save them as a company template. */
  onSaveTemplate?: () => void;
  onChange: (next: PipelineStage[]) => void;
  issues: PipelineIssue[];
  /** Edit mode: how many applications currently sit in each stage id. */
  occupancy?: Record<string, number>;
  /** Edit mode: how many exam results each stage id already holds. */
  resultCounts?: Record<string, number>;
}

export function PipelineBuilder({
  value,
  templates,
  onSaveTemplate,
  onChange,
  issues,
  occupancy,
  resultCounts,
}: PipelineBuilderProps) {
  const stages = sorted(value);
  const middle = stages.slice(1, -1);
  const activeTemplate = matchTemplate(stages, templates);
  const templateById = (id: string | null) => templates.find((t) => t.id === id);
  const full = stages.length >= MAX_STAGES;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const commit = (list: PipelineStage[]) => onChange(normalizeOrder(list));

  // The latest pipeline, so an Undo restores into what's on screen NOW rather
  // than overwriting edits made after the removal.
  const latest = useLatest(stages);
  const editing = occupancy !== undefined;
  const [pendingTemplate, setPendingTemplate] = useState<string | null>(null);

  /** Replace the stages with a template. When editing a job, a template stage
   *  whose name matches an existing middle stage keeps that stage's id (and
   *  exam settings), so the candidates in it stay where they are. */
  const applyTemplate = (templateId: string) => {
    const previous = stages;
    const template = templateById(templateId);
    if (!template) return;
    let next = pipelineFromTemplate(template);
    if (editing) {
      const pool = new Map(middle.map((s) => [s.name.trim().toLowerCase(), s]));
      next = next.map((s, i) => {
        if (i === 0 || i === next.length - 1) return s;
        const old = pool.get(s.name.toLowerCase());
        if (!old) return s;
        pool.delete(s.name.toLowerCase());
        return isExam(s) ? { ...s, id: old.id, exam: old.exam ?? s.exam } : { ...s, id: old.id };
      });
      // The final stage keeps the job's own (possibly renamed) name.
      next[next.length - 1] = { ...next[next.length - 1], name: stages[stages.length - 1].name };
    }
    onChange(next);
    const name = template.name;
    toast.undo(`Switched to ${name}`, "Your previous stages were replaced.", () => onChange(previous));
  };

  /** Switching template throws away custom work, so it asks first — unless
   *  the pipeline is still an untouched template on a new job. */
  const pickTemplate = (templateId: string) => {
    if (templateId === activeTemplate) return;
    if (editing || activeTemplate === null) setPendingTemplate(templateId);
    else applyTemplate(templateId);
  };

  const rename = (id: string, name: string) =>
    commit(stages.map((s) => (s.id === id ? { ...s, name } : s)));

  const remove = (id: string) => {
    const index = stages.findIndex((s) => s.id === id);
    const removed = stages[index];
    commit(stages.filter((s) => s.id !== id));
    toast.undo(`Removed "${removed.name.trim() || "Untitled stage"}"`, undefined, () => {
      const now = latest.current;
      if (now.some((s) => s.id === id)) return;
      const at = Math.min(index, now.length - 1); // never after the final stage
      commit([...now.slice(0, at), removed, ...now.slice(at)]);
    });
  };

  const setType = (id: string, exam: boolean) => {
    const before = stages.find((s) => s.id === id);
    commit(stages.map((s) => (s.id === id ? (exam ? asExamStage(s) : asNormalStage(s)) : s)));
    // Turning an exam stage back to normal drops its exam settings.
    if (!exam && before?.exam) {
      toast.undo(`"${before.name.trim() || "Stage"}" is a normal stage now`, "Its exam settings were removed.", () =>
        commit(latest.current.map((s) => (s.id === id ? before : s)))
      );
    }
  };

  const setExam = (id: string, exam: ExamConfig) =>
    commit(stages.map((s) => (s.id === id ? { ...s, exam } : s)));

  const move = (id: string, dir: -1 | 1) => {
    const i = stages.findIndex((s) => s.id === id);
    const j = i + dir;
    // Never swap with the locked first/last stages.
    if (j <= 0 || j >= stages.length - 1) return;
    commit(arrayMove(stages, i, j));
  };

  const add = () => {
    if (full) return;
    const next = [...stages];
    next.splice(stages.length - 1, 0, { id: newStageId(), name: "", order: 0 });
    commit(next);
  };

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = stages.findIndex((s) => s.id === active.id);
    const to = stages.findIndex((s) => s.id === over.id);
    if (to <= 0 || to >= stages.length - 1) return;
    commit(arrayMove(stages, from, to));
  };

  // Exam-setting problems are shown inside the exam panel, not on the name.
  const issueFor = (id: string) => {
    const stage = stages.find((s) => s.id === id);
    const examMsgs = stage?.exam ? validateExamConfig(stage.exam) : [];
    return issues.find((i) => i.stageId === id && !examMsgs.includes(i.message))?.message;
  };
  const pipelineIssue = issues.find((i) => i.stageId === null)?.message;

  return (
    <div className="flex flex-col gap-5">
      {/* ---- Templates ---- */}
      <div>
        <p className="mb-2 text-sm font-medium text-[var(--ink)]">
          Start from a template
        </p>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {templates.map((t) => {
            const selected = activeTemplate === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={selected}
                onClick={() => pickTemplate(t.id)}
                className={cn(
                  "glass-subtle flex flex-col gap-1 rounded-xl p-3 text-left transition-all hover:bg-white/60",
                  selected && "ring-2"
                )}
                style={
                  selected
                    ? ({ "--tw-ring-color": "var(--role)" } as React.CSSProperties)
                    : undefined
                }
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--ink)]">
                    {t.name}
                  </span>
                  {selected && (
                    <span style={{ color: "var(--role)" }} aria-hidden>
                      <CheckIcon size={15} />
                    </span>
                  )}
                </span>
                <span className="text-xs text-[var(--ink-muted)]">
                  {t.stages.length} stages · {t.description}
                </span>
                {t.scope === "company" && (
                  <span className="text-[11px] font-medium" style={{ color: "var(--role)" }}>
                    Your company's template
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[var(--ink-muted)]">
            {activeTemplate
              ? "Picked a template — customise it below as much as you like."
              : "Custom pipeline — you've tailored the stages for this job."}
          </p>
          {onSaveTemplate && !activeTemplate && issues.length === 0 && (
            <Button type="button" size="sm" variant="ghost" onClick={onSaveTemplate}>
              Save as a company template
            </Button>
          )}
        </div>
      </div>

      {/* ---- Stage list ---- */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-[var(--ink)]">
            Stages for this job
          </p>
          <span className="text-xs tabular-nums text-[var(--ink-muted)]">
            {stages.length}/{MAX_STAGES}
          </span>
        </div>

        <ol className="flex flex-col gap-2" aria-label="Pipeline stages in order">
          {stages[0] && (
            <LockedRow
              stage={stages[0]}
              index={0}
              total={stages.length}
              hint="Every application starts here"
              count={occupancy?.[stages[0].id]}
            />
          )}

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={onDragEnd}
          >
            <SortableContext
              items={middle.map((s) => s.id)}
              strategy={verticalListSortingStrategy}
            >
              {middle.map((s, i) => (
                <SortableRow
                  key={s.id}
                  stage={s}
                  index={i + 1}
                  total={stages.length}
                  error={issueFor(s.id)}
                  count={occupancy?.[s.id]}
                  results={resultCounts?.[s.id]}
                  onRename={(name) => rename(s.id, name)}
                  onRemove={() => remove(s.id)}
                  onType={(exam) => setType(s.id, exam)}
                  onExam={(exam) => setExam(s.id, exam)}
                  onUp={() => move(s.id, -1)}
                  onDown={() => move(s.id, 1)}
                  canUp={i > 0}
                  canDown={i < middle.length - 1}
                />
              ))}
            </SortableContext>
          </DndContext>

          {stages.length > 1 && (
            <LockedRow
              stage={stages[stages.length - 1]}
              index={stages.length - 1}
              total={stages.length}
              hint="Final stage — candidates here count as confirmed hires"
              count={occupancy?.[stages[stages.length - 1].id]}
              error={issueFor(stages[stages.length - 1].id)}
              onRename={(name) => rename(stages[stages.length - 1].id, name)}
            />
          )}
        </ol>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<PlusIcon size={15} />}
            onClick={add}
            disabled={full}
          >
            Add a stage
          </Button>
          <span className="text-xs text-[var(--ink-muted)]">
            {full
              ? `That's the maximum of ${MAX_STAGES} stages.`
              : "New stages go just before the final stage. Drag or use the arrows to reorder. Mark a stage as an exam to import results into it."}
            {editing && middle.some((s) => (occupancy?.[s.id] ?? 0) > 0) &&
              " Reordering never moves candidates: they stay in their stage wherever it sits, and still move one step at a time from there."}
          </span>
        </div>

        {pipelineIssue && (
          <p role="alert" className="text-xs" style={{ color: "var(--danger)" }}>
            {pipelineIssue}
          </p>
        )}
      </div>

      {/* ---- Live preview ---- */}
      <div className="glass-subtle rounded-xl p-3">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
          Board preview
        </p>
        <PipelinePreview stages={stages} />
        <p className="mt-2 text-xs text-[var(--ink-muted)]">
          <strong>Rejected</strong>, <strong>Withdrawn</strong> and{" "}
          <strong>Offer declined</strong> columns are added to every job
          automatically.
        </p>
      </div>

      <ConfirmModal
        open={pendingTemplate !== null}
        onClose={() => setPendingTemplate(null)}
        onConfirm={() => {
          if (pendingTemplate) applyTemplate(pendingTemplate);
          setPendingTemplate(null);
        }}
        title={`Switch to the ${templateById(pendingTemplate)?.name ?? ""} template?`}
        description={
          editing
            ? "This replaces your current stages. Stages with the same name keep their candidates; when you save, you'll choose where candidates in any removed stage should go."
            : "This replaces the stages you've set up."
        }
        confirmLabel="Switch template"
      />
    </div>
  );
}

/** Compact "Applied → … → Hired" chips — used here and in the form rail. */
export function PipelinePreview({ stages }: { stages: PipelineStage[] }) {
  const list = sorted(stages);
  return (
    <ol className="flex flex-wrap items-center gap-1.5" aria-label="Pipeline preview">
      {list.map((s, i) => {
        const kind = i === 0 ? "applied" : i === list.length - 1 ? "final" : "active";
        const color = stageColor({ kind, position: i });
        return (
          <li key={s.id} className="flex items-center gap-1.5">
            <span
              className="max-w-[10rem] truncate rounded-full px-2 py-0.5 text-xs font-medium"
              style={{
                background: `color-mix(in srgb, ${color} 15%, transparent)`,
                color,
              }}
              title={isExam(s) ? `${s.name} (exam stage)` : s.name}
            >
              {isExam(s) && <ExamIcon size={11} aria-label="Exam" className="-mt-0.5 mr-1 inline" />}
              {s.name.trim() || "Untitled stage"}
            </span>
            {i < list.length - 1 && (
              <span aria-hidden className="text-xs text-[var(--ink-muted)]">
                →
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

// ------------------------------------------------------------------ rows ---

function StagePosition({ index, total }: { index: number; total: number }) {
  const kind = index === 0 ? "applied" : index === total - 1 ? "final" : "active";
  const color = stageColor({ kind, position: index });
  return (
    <span
      className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold tabular-nums"
      style={{ background: `color-mix(in srgb, ${color} 16%, transparent)`, color }}
      aria-hidden
    >
      {index + 1}
    </span>
  );
}

function OccupancyTag({ count }: { count?: number }) {
  if (!count) return null;
  return (
    <span className="shrink-0 rounded-full bg-white/70 px-2 py-0.5 text-[11px] font-medium text-[var(--ink-2)]">
      {count} candidate{count === 1 ? "" : "s"}
    </span>
  );
}

function LockedRow({
  stage,
  index,
  total,
  hint,
  count,
  error,
  onRename,
}: {
  stage: PipelineStage;
  index: number;
  total: number;
  hint: string;
  count?: number;
  error?: string;
  /** Only the final stage may be renamed. */
  onRename?: (name: string) => void;
}) {
  const inputId = useId();
  return (
    <li className="glass flex flex-col gap-1 rounded-xl p-2.5">
      <div className="flex items-center gap-2.5">
        <span
          className="grid h-7 w-7 shrink-0 place-items-center text-[var(--ink-muted)]"
          title="This stage is locked in place"
        >
          <LockIcon size={14} aria-hidden />
        </span>
        <StagePosition index={index} total={total} />
        {onRename ? (
          <>
            <label htmlFor={inputId} className="sr-only">
              Final stage name
            </label>
            <input
              id={inputId}
              value={stage.name}
              maxLength={STAGE_NAME_MAX + 5}
              onChange={(e) => onRename(e.target.value)}
              aria-invalid={error ? true : undefined}
              className="hl-input min-h-9 flex-1 py-1.5 text-sm"
            />
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--ink)]">
            {stage.name}
          </span>
        )}
        <OccupancyTag count={count} />
      </div>
      <p
        className="pl-[4.25rem] text-xs"
        style={{ color: error ? "var(--danger)" : "var(--ink-muted)" }}
        role={error ? "alert" : undefined}
      >
        {error ?? hint}
      </p>
    </li>
  );
}

function SortableRow({
  stage,
  index,
  total,
  error,
  count,
  results,
  onRename,
  onRemove,
  onType,
  onExam,
  onUp,
  onDown,
  canUp,
  canDown,
}: {
  stage: PipelineStage;
  index: number;
  total: number;
  error?: string;
  count?: number;
  /** Imported exam results in this stage — locks the type and removal. */
  results?: number;
  onRename: (name: string) => void;
  onRemove: () => void;
  onType: (exam: boolean) => void;
  onExam: (exam: ExamConfig) => void;
  onUp: () => void;
  onDown: () => void;
  canUp: boolean;
  canDown: boolean;
}) {
  const inputId = useId();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: stage.id });
  const exam = isExam(stage);
  const locked = exam && Boolean(results);

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        zIndex: isDragging ? 10 : undefined,
      }}
      className={cn(
        "glass flex flex-col gap-1 rounded-xl p-2.5",
        isDragging && "shadow-[var(--glass-shadow-lg)]"
      )}
    >
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          className="grid h-7 w-7 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-[var(--ink-muted)] hover:bg-white/60 active:cursor-grabbing"
          aria-label={`Drag to reorder ${stage.name || "stage"}`}
          {...attributes}
          {...listeners}
        >
          <GripIcon size={15} />
        </button>
        <StagePosition index={index} total={total} />
        <label htmlFor={inputId} className="sr-only">
          Stage {index + 1} name
        </label>
        <input
          id={inputId}
          value={stage.name}
          placeholder="e.g. Coding Round"
          maxLength={STAGE_NAME_MAX + 5}
          onChange={(e) => onRename(e.target.value)}
          aria-invalid={error ? true : undefined}
          className="hl-input min-h-9 min-w-0 flex-1 py-1.5 text-sm"
          autoFocus={!stage.name}
        />
        <OccupancyTag count={count} />
        <button
          type="button"
          aria-pressed={exam}
          aria-label={`Exam stage: ${stage.name || "this stage"}`}
          title={locked ? "This exam stage has imported results, so it stays an exam stage" : exam ? "Exam stage — click to make it a normal stage" : "Make this an exam stage"}
          disabled={locked}
          onClick={() => onType(!exam)}
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed",
            exam ? "text-white" : "text-[var(--ink-muted)] hover:bg-white/60 hover:text-[var(--ink)]"
          )}
          style={exam ? { background: "var(--role)" } : undefined}
        >
          <ExamIcon size={14} aria-hidden />
          Exam
        </button>
        <div className="flex shrink-0 items-center">
          <IconButton label="Move up" onClick={onUp} disabled={!canUp}>
            <ArrowUpIcon size={15} />
          </IconButton>
          <IconButton label="Move down" onClick={onDown} disabled={!canDown}>
            <ArrowDownIcon size={15} />
          </IconButton>
          <IconButton label={`Remove ${stage.name || "stage"}`} onClick={onRemove} danger disabled={locked}>
            <TrashIcon size={15} />
          </IconButton>
        </div>
      </div>
      {locked && (
        <p className="pl-[4.25rem] text-xs text-[var(--ink-muted)]">
          {results} exam result{results === 1 ? " is" : "s are"} stored for this stage, so it can't be removed or made a normal stage.
        </p>
      )}
      {exam && stage.exam && <ExamStageConfig stageName={stage.name} value={stage.exam} onChange={onExam} />}
      {(error || count) && (
        <p
          className="pl-[4.25rem] text-xs"
          style={{ color: error ? "var(--danger)" : "var(--ink-muted)" }}
          role={error ? "alert" : undefined}
        >
          {error ??
            "Removing this stage will ask you where to move its candidates when you save."}
        </p>
      )}
    </li>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "grid h-8 w-8 place-items-center rounded-lg text-[var(--ink-muted)] transition-colors disabled:cursor-not-allowed disabled:opacity-35",
        danger
          ? "hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
          : "hover:bg-white/60 hover:text-[var(--ink)]"
      )}
    >
      {children}
    </button>
  );
}
