// Responsive table.
//
// RESPONSIVE STRATEGY (the brief calls this out explicitly): a table is NOT
// shrunk on mobile. Below `sm` each row is re-rendered as a stacked glass card
// with label/value pairs; from `sm` up it becomes a real <table>. Both come
// from one column definition, so a page never maintains two markups.

import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

export interface Column<T> {
  key: string;
  header: string;
  /** Cell renderer. */
  cell: (row: T) => ReactNode;
  /** Hide this column on the mobile card view (e.g. redundant with the title). */
  hideOnCard?: boolean;
  /** Right-align numeric columns. */
  align?: "left" | "right";
  className?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** Makes the whole row clickable (and keyboard-activatable). */
  onRowClick?: (row: T) => void;
  /** Rendered as the card title on mobile. */
  cardTitle?: (row: T) => ReactNode;
  caption?: string;
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  cardTitle,
  caption,
  className,
}: DataTableProps<T>) {
  return (
    <>
      {/* ---------- Mobile: stacked cards ---------- */}
      <div className={cn("hl-stagger flex flex-col gap-3 sm:hidden", className)}>
        {rows.map((row) => {
          const interactive = Boolean(onRowClick);
          return (
            <div
              key={rowKey(row)}
              className={cn("glass p-4", interactive && "glass-hover cursor-pointer")}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              onKeyDown={
                onRowClick
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onRowClick(row);
                      }
                    }
                  : undefined
              }
              role={interactive ? "button" : undefined}
              tabIndex={interactive ? 0 : undefined}
            >
              {cardTitle && (
                <div className="mb-3 text-sm font-semibold text-[var(--ink)]">
                  {cardTitle(row)}
                </div>
              )}
              <dl className="flex flex-col gap-2">
                {columns
                  .filter((c) => !c.hideOnCard)
                  .map((c) => (
                    <div
                      key={c.key}
                      className="flex items-start justify-between gap-3"
                    >
                      <dt className="shrink-0 text-xs font-medium text-[var(--ink-muted)]">
                        {c.header}
                      </dt>
                      <dd className="min-w-0 text-right text-sm text-[var(--ink)]">
                        {c.cell(row)}
                      </dd>
                    </div>
                  ))}
              </dl>
            </div>
          );
        })}
      </div>

      {/* ---------- Tablet / desktop: real table ---------- */}
      <div
        className={cn(
          "glass hl-scroll hidden overflow-x-auto sm:block",
          className
        )}
      >
        <table className="w-full border-collapse text-left text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-b border-[var(--glass-border-soft)]">
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cn(
                    "whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]",
                    c.align === "right" && "text-right",
                    c.className
                  )}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="hl-stagger">
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.key === "Enter") onRowClick(row);
                      }
                    : undefined
                }
                tabIndex={onRowClick ? 0 : undefined}
                className={cn(
                  "border-b border-[var(--glass-border-soft)] last:border-0 transition-colors",
                  onRowClick && "cursor-pointer hover:bg-wash-1"
                )}
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      "px-4 py-3 align-middle text-[var(--ink)]",
                      c.align === "right" && "text-right",
                      c.className
                    )}
                  >
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
