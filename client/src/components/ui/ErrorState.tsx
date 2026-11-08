// Error state — rules.md Rule 9: what happened, why, and what to do next.
// Messages come from humanizeError, so raw errors never reach the screen.

import { Button } from "./Button";
import { AlertIcon } from "./icons";
import { humanizeError } from "./humanizeError";
import { cn } from "../../lib/utils";

interface ErrorStateProps {
  error: unknown;
  onRetry?: () => void;
  /** Compact variant for small widgets inside a dashboard. */
  compact?: boolean;
  className?: string;
}

export function ErrorState({
  error,
  onRetry,
  compact,
  className,
}: ErrorStateProps) {
  const { message, action } = humanizeError(error);

  return (
    <div
      role="alert"
      className={cn(
        "glass-subtle flex flex-col items-center justify-center text-center",
        compact ? "gap-2 px-4 py-6" : "gap-3 px-6 py-10",
        className
      )}
      style={{ borderColor: "color-mix(in srgb, var(--danger) 30%, transparent)" }}
    >
      <span
        className="grid h-11 w-11 place-items-center r-md"
        style={{ background: "var(--danger-soft)", color: "var(--danger)" }}
        aria-hidden
      >
        <AlertIcon size={24} />
      </span>

      <div>
        <p className={cn("font-semibold text-[var(--ink)]", compact ? "text-sm" : "text-base")}>
          {message}
        </p>
        <p className="mt-1 text-sm text-[var(--ink-2)]">{action}</p>
      </div>

      {onRetry && (
        <Button
          variant="secondary"
          size={compact ? "sm" : "md"}
          onClick={onRetry}
          className="mt-1"
        >
          Retry
        </Button>
      )}
    </div>
  );
}
