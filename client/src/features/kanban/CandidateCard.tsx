// A draggable applicant card on the Kanban board.
//
// ACCESSIBILITY: dnd-kit gives us keyboard dragging for free (space to pick
// up, arrows to move, space to drop). We also expose an explicit "move to
// stage" control in the evaluation panel, so the board is fully usable without
// any dragging at all. Cards in a final stage (or on a read-only board) have
// no drag handle.

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Application } from "@shared/types";
import type { ExamResultView } from "@shared/exam/scoring";
import { ExamResultLine } from "../exam/ExamBits";
import { Avatar, Badge, MatchScoreBadge, ScoreBadge } from "../../components/ui";
import { GripIcon, LockIcon } from "../../components/ui/icons";
import { timeAgo } from "../../lib/utils/format";
import { cn } from "../../lib/utils";
import { useCardHighlight } from "./boardHighlight";

interface CandidateCardProps {
  app: Application;
  onOpen: (app: Application) => void;
  /** True while this card is the one being dragged (overlay copy). */
  isDragging?: boolean;
  readOnly?: boolean;
  /** Set only for a card in an EXAM column: its latest result for that
   *  stage, or null while it's still awaiting one. */
  exam?: { result: ExamResultView | null };
}

export function CandidateCard({ app, onOpen, isDragging, readOnly, exam }: CandidateCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging: sorting } =
    useSortable({ id: app.id, data: { app }, disabled: readOnly });

  // A board search (B13b) rings the matches and dims the rest; the copy that
  // follows the cursor while dragging always looks as usual.
  const found = useCardHighlight(app.id);
  const look = isDragging ? null : found;

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    ...(sorting ? { opacity: 0.4 } : {}),
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-app-id={app.id}
      data-pulse-id={`app:${app.id}`}
      data-search={look ?? undefined}
      className={cn(
        "glass hl-kcard flex flex-col gap-3 p-3",
        isDragging && "shadow-[var(--glass-shadow-lg)]",
        look === "match" && "hl-card-match",
        look === "dim" && "hl-card-dim"
      )}
    >
      <div className="flex items-start gap-3">
        {readOnly ? (
          <span
            className="-ml-1 mt-nudge grid h-[23px] w-[23px] place-items-center text-[var(--ink-muted)] opacity-60"
            title="This card can't be moved"
          >
            <LockIcon size={12} aria-hidden />
          </span>
        ) : (
          // Drag handle — separate from the click target so opening the panel
          // and dragging never fight each other.
          <button
            type="button"
            className="-ml-1 mt-nudge cursor-grab touch-none rounded p-1 text-[var(--ink-muted)] transition-colors hover:bg-wash-3 hover:text-[var(--ink-2)] active:cursor-grabbing"
            aria-label={`Drag ${app.candidateName}`}
            {...attributes}
            {...listeners}
          >
            <GripIcon size={16} />
          </button>
        )}

        <Avatar name={app.candidateName} size="sm" />

        <button type="button" onClick={() => onOpen(app)} className="min-w-0 flex-1 text-left">
          <p className="truncate text-sm font-semibold text-[var(--ink)]">{app.candidateName}</p>
          <p className="truncate text-xs text-[var(--ink-muted)]">Applied {timeAgo(app.createdAt)}</p>
        </button>
      </div>

      {exam && (
        <div className="pl-6">
          <ExamResultLine result={exam.result} />
        </div>
      )}

      {app.resumeAddressesAi && (
        <div className="pl-6">
          <Badge color="var(--warning)" size="sm">
            This resume talks to the AI
          </Badge>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pl-6">
        <MatchScoreBadge score={app.matchScore} />
        {app.latestScore != null ? (
          <ScoreBadge score={app.latestScore} />
        ) : (
          <span className="text-xs text-[var(--ink-muted)]">Not evaluated</span>
        )}
        <button
          type="button"
          onClick={() => onOpen(app)}
          className="ml-auto text-xs font-medium underline-offset-2 hover:underline"
          style={{ color: "var(--role)" }}
        >
          Review
        </button>
      </div>
    </div>
  );
}
