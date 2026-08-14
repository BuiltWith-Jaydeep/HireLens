// A draggable applicant card on the Kanban board.
//
// ACCESSIBILITY: dnd-kit gives us keyboard dragging for free (space to pick
// up, arrows to move, space to drop). We also expose an explicit "move to
// stage" select in the evaluation panel, so the board is fully usable without
// any dragging at all.

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Application } from "../../types";
import { Avatar, ScoreBadge } from "../../components/ui";
import { GripIcon } from "../../components/ui/icons";
import { timeAgo } from "../../lib/utils/format";
import { cn } from "../../lib/utils";

interface CandidateCardProps {
  app: Application;
  onOpen: (app: Application) => void;
  /** True while this card is the one being dragged. */
  isDragging?: boolean;
}

export function CandidateCard({ app, onOpen, isDragging }: CandidateCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging: sorting,
  } = useSortable({ id: app.id, data: { app } });

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    opacity: sorting ? 0.4 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "glass flex flex-col gap-2.5 p-3",
        isDragging && "shadow-[var(--glass-shadow-lg)]"
      )}
    >
      <div className="flex items-start gap-2.5">
        {/* Drag handle — separate from the click target so opening the panel
            and dragging never fight each other. */}
        <button
          type="button"
          className="-ml-1 mt-0.5 cursor-grab touch-none rounded p-1 text-[var(--ink-muted)] transition-colors hover:bg-white/60 hover:text-[var(--ink-2)] active:cursor-grabbing"
          aria-label={`Drag ${app.candidateName}`}
          {...attributes}
          {...listeners}
        >
          <GripIcon size={15} />
        </button>

        <Avatar name={app.candidateName} size="sm" />

        <button
          type="button"
          onClick={() => onOpen(app)}
          className="min-w-0 flex-1 text-left"
        >
          <p className="truncate text-sm font-semibold text-[var(--ink)]">
            {app.candidateName}
          </p>
          <p className="truncate text-xs text-[var(--ink-muted)]">
            Applied {timeAgo(app.createdAt)}
          </p>
        </button>
      </div>

      {(app.latestScore != null || app.resume) && (
        <div className="flex items-center justify-between gap-2 pl-6">
          {app.latestScore != null ? (
            <ScoreBadge score={app.latestScore} />
          ) : (
            <span className="text-xs text-[var(--ink-muted)]">Not scored</span>
          )}
          <button
            type="button"
            onClick={() => onOpen(app)}
            className="text-xs font-medium underline-offset-2 hover:underline"
            style={{ color: "var(--role)" }}
          >
            Review
          </button>
        </div>
      )}
    </div>
  );
}
