// Empty states — rules.md Rules 3, 4 and 5.
//
// Three distinct flavours, because the docs treat them as genuinely different:
//   EmptyState        — nothing here YET: say what it's for + how to start.
//   NoResultsState    — a search matched nothing: offer a way to recover.
//   AchievementState  — empty is a WIN: celebrate, don't apologise.

import type { ReactNode } from "react";
import { Button } from "./Button";
import { cn } from "../../lib/utils";

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
  /** Rendered instead of `action` when the CTA is a link. */
  children?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  children,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "glass-subtle flex flex-col items-center justify-center px-6 py-12 text-center",
        className
      )}
    >
      {icon && (
        <span
          className="mb-4 grid h-14 w-14 place-items-center rounded-2xl"
          style={{ background: "var(--role-soft)", color: "var(--role)" }}
          aria-hidden
        >
          {icon}
        </span>
      )}
      <h3 className="text-base font-semibold text-[var(--ink)]">{title}</h3>
      {description && (
        <p className="mt-1.5 max-w-md text-sm text-[var(--ink-2)]">
          {description}
        </p>
      )}
      {action && (
        <Button className="mt-5" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
      {children && <div className="mt-5">{children}</div>}
    </div>
  );
}

interface NoResultsProps {
  query: string;
  /** "Did you mean X?" — clickable recovery (Rule 4). */
  suggestion?: string | null;
  onSuggestionClick?: (s: string) => void;
  onClear: () => void;
  className?: string;
}

/** Rule 4: a failed search must offer a path forward, never a dead end. */
export function NoResultsState({
  query,
  suggestion,
  onSuggestionClick,
  onClear,
  className,
}: NoResultsProps) {
  return (
    <div
      className={cn(
        "glass-subtle flex flex-col items-center justify-center px-6 py-12 text-center",
        className
      )}
    >
      <span
        className="mb-4 grid h-14 w-14 place-items-center rounded-2xl"
        style={{ background: "var(--role-soft)", color: "var(--role)" }}
        aria-hidden
      >
        <SearchIcon />
      </span>
      <h3 className="text-base font-semibold text-[var(--ink)]">
        No jobs match “{query}”
      </h3>

      {suggestion && onSuggestionClick ? (
        <p className="mt-1.5 text-sm text-[var(--ink-2)]">
          Did you mean{" "}
          <button
            type="button"
            onClick={() => onSuggestionClick(suggestion)}
            className="font-semibold underline decoration-dotted underline-offset-2"
            style={{ color: "var(--role)" }}
          >
            {suggestion}
          </button>
          ?
        </p>
      ) : (
        <p className="mt-1.5 max-w-md text-sm text-[var(--ink-2)]">
          Try a broader term, or clear your filters to see every open role.
        </p>
      )}

      <Button variant="secondary" className="mt-5" onClick={onClear}>
        Clear filters
      </Button>
    </div>
  );
}

interface AchievementProps {
  title: string;
  description?: string;
  className?: string;
}

/** Rule 5: zero unread is an achievement — celebrate it, don't say "no data". */
export function AchievementState({
  title,
  description,
  className,
}: AchievementProps) {
  return (
    <div
      className={cn(
        "glass-subtle flex flex-col items-center justify-center px-6 py-14 text-center",
        className
      )}
    >
      <span
        className="hl-celebrate mb-4 grid h-16 w-16 place-items-center rounded-2xl text-2xl"
        style={{
          background: "var(--success-soft)",
          color: "var(--success)",
        }}
        aria-hidden
      >
        <CheckIcon />
      </span>
      <h3 className="text-base font-semibold text-[var(--ink)]">{title}</h3>
      {description && (
        <p className="mt-1.5 max-w-md text-sm text-[var(--ink-2)]">
          {description}
        </p>
      )}
    </div>
  );
}

function SearchIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}
