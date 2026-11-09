// Glass surface primitives + the page section shell.

import type { HTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "../../lib/utils";
import { ArrowRightIcon } from "./icons";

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
  /** An anchor: a KPI tile on the same page scrolls here (lib/utils/scroll.ts). */
  id?: string;
  title?: string;
  description?: string;
  /** Right-aligned controls (buttons, filters). */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** A titled page section. Each one owns its own data + states (Rule 1). */
export function Section({
  id,
  title,
  description,
  action,
  children,
  className,
}: SectionProps) {
  return (
    <section id={id} className={cn("flex scroll-mt-24 flex-col gap-4", className)}>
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
  /** Makes the whole tile a link: where this number lives, with its filter
   *  (e.g. `/super/companies?status=active`). */
  to?: string;
  /** Or an action on the same page (scroll to the section behind the number). */
  onClick?: () => void;
}

/** Summary tile used on every dashboard. With `to` / `onClick` the whole tile
 *  is one button — a KPI is a way in, not just a number. */
export function StatTile({ label, value, hint, icon, tone, to, onClick }: StatTileProps) {
  const body = (
    <>
      {icon && (
        <span
          className="grid h-11 w-11 shrink-0 place-items-center r-md"
          style={{
            background: tone ? `${tone}22` : "var(--role-soft)",
            color: tone ?? "var(--role)",
          }}
          aria-hidden
        >
          {icon}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[var(--ink-2)]">{label}</p>
        <p className="mt-0.5 text-2xl font-bold tabular-nums text-[var(--ink)]">
          {value}
        </p>
        {hint && (
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{hint}</p>
        )}
      </div>
    </>
  );

  if (!to && !onClick) {
    return <Card className="hl-stagger-item flex items-start gap-4">{body}</Card>;
  }

  const inner = (
    <Card interactive className="flex h-full items-start gap-4">
      {body}
      <ArrowRightIcon
        size={16}
        aria-hidden
        className="mt-1 shrink-0 text-[var(--ink-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--role)]"
      />
    </Card>
  );
  const cls = "hl-stagger-item group block h-full r-lg text-left no-underline";
  return to ? (
    <Link to={to} className={cls}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cn(cls, "w-full")}>
      {inner}
    </button>
  );
}
