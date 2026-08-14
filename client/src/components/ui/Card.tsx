// Glass surface primitives + the page section shell.

import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/utils";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** design.md §3 surface levels. */
  variant?: "glass" | "strong" | "subtle";
  /** Adds the hover lift used by clickable cards. */
  interactive?: boolean;
  padded?: boolean;
}

export function Card({
  variant = "glass",
  interactive,
  padded = true,
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={cn(
        variant === "glass" && "glass",
        variant === "strong" && "glass-strong",
        variant === "subtle" && "glass-subtle",
        interactive && "glass-hover",
        padded && "p-5 sm:p-6",
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

interface SectionProps {
  title?: string;
  description?: string;
  /** Right-aligned controls (buttons, filters). */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** A titled page section. Each one owns its own data + states (Rule 1). */
export function Section({
  title,
  description,
  action,
  children,
  className,
}: SectionProps) {
  return (
    <section className={cn("flex flex-col gap-4", className)}>
      {(title || action) && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h2 className="text-lg font-semibold text-[var(--ink)]">
                {title}
              </h2>
            )}
            {description && (
              <p className="mt-0.5 text-sm text-[var(--ink-2)]">{description}</p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

interface PageHeaderProps {
  title: string;
  description?: string;
  action?: ReactNode;
  /** Optional breadcrumb / back link rendered above the title. */
  above?: ReactNode;
}

/** Consistent page title block used at the top of every app page. */
export function PageHeader({
  title,
  description,
  action,
  above,
}: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-3">
      {above}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
            {title}
          </h1>
          {description && (
            <p className="mt-1 text-sm text-[var(--ink-2)] sm:text-base">
              {description}
            </p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </header>
  );
}

interface StatTileProps {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  /** Optional accent color for the icon chip. */
  tone?: string;
}

/** Summary tile used on all three dashboards. */
export function StatTile({ label, value, hint, icon, tone }: StatTileProps) {
  return (
    <Card className="flex items-start gap-4">
      {icon && (
        <span
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl"
          style={{
            background: tone ? `${tone}22` : "var(--role-soft)",
            color: tone ?? "var(--role)",
          }}
          aria-hidden
        >
          {icon}
        </span>
      )}
      <div className="min-w-0">
        <p className="text-sm font-medium text-[var(--ink-2)]">{label}</p>
        <p className="mt-0.5 text-2xl font-bold tabular-nums text-[var(--ink)]">
          {value}
        </p>
        {hint && (
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{hint}</p>
        )}
      </div>
    </Card>
  );
}
