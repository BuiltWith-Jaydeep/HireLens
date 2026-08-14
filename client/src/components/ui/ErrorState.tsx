// Error state — rules.md Rule 9: what happened, why, and what to do next.
// Raw errors never reach the screen; ApiError already carries a human message
// plus an `action` string, and anything else falls back to a safe default.

import { ApiError } from "../../lib/api";
import { Button } from "./Button";
import { cn } from "../../lib/utils";

interface ErrorStateProps {
  error: unknown;
  onRetry?: () => void;
  /** Compact variant for small widgets inside a dashboard. */
  compact?: boolean;
  className?: string;
}

/** Translate any thrown value into a safe { message, action } pair. */
export function humanizeError(error: unknown): {
  message: string;
  action: string;
} {
  if (error instanceof ApiError) {
    return {
      message: error.message,
      action: error.action ?? "Try again in a moment.",
    };
  }
  // Never surface a stack trace or raw text (Rule 9.1 — also a security leak).
  return {
    message: "Something interrupted this request before it finished.",
    action: "Check your connection and try again.",
  };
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
        className="grid h-11 w-11 place-items-center rounded-xl"
        style={{ background: "var(--danger-soft)", color: "var(--danger)" }}
        aria-hidden
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v5M12 16.5v.01" />
        </svg>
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
