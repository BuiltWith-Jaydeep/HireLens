// Skeleton primitives — translucent shimmer matching the glass surface,
// never solid grey (design.md §6).

import { cn } from "../../lib/utils";

export function Skeleton({
  className,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("hl-skeleton", className)} {...rest} />;
}

/** A skeleton that mimics a text line. */
export function SkeletonText({
  lines = 3,
  className,
}: {
  lines?: number;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton
          key={i}
          className="h-3.5"
          style={{ width: i === lines - 1 ? "60%" : "100%" }}
        />
      ))}
    </div>
  );
}

/** Card-shaped skeleton for job/application grids. */
export function SkeletonCard() {
  return (
    <div className="glass p-5">
      <Skeleton className="h-5 w-2/3" />
      <Skeleton className="mt-2 h-3.5 w-1/3" />
      <SkeletonText className="mt-4" lines={2} />
      <div className="mt-4 flex gap-2">
        <Skeleton className="h-6 w-20 rounded-full" />
        <Skeleton className="h-6 w-24 rounded-full" />
      </div>
    </div>
  );
}

export function SkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  );
}

/** Row-shaped skeleton for lists and tables. */
export function SkeletonRows({ count = 5 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-3">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonRow key={i} />
      ))}
    </div>
  );
}

export function SkeletonTiles({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonKpi key={i} />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Skeleton kit (Phase 3). Each piece matches the shape of the thing that will
// replace it (rules.md Rule 12). All are built from <Skeleton> and the tokens,
// so shimmer, radius and reduced motion are handled in one place.
// ---------------------------------------------------------------------------

/** One list row: avatar, two lines, a trailing chip. */
export function SkeletonRow() {
  return (
    <div className="glass flex items-center gap-4 p-4">
      <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
      <div className="min-w-0 flex-1">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="mt-2 h-3 w-1/4" />
      </div>
      <Skeleton className="h-6 w-20 shrink-0 rounded-full" />
    </div>
  );
}

/** One KPI tile: icon, label, number. */
export function SkeletonKpi() {
  return (
    <div className="glass flex items-center gap-4 p-5">
      <Skeleton className="h-11 w-11 shrink-0 r-md" />
      <div className="flex-1">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="mt-2 h-6 w-16" />
      </div>
    </div>
  );
}

/** A table: a header strip and `rows` body rows (phones get cards, so it is one block). */
export function SkeletonTable({ rows = 6, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <div className="glass overflow-hidden">
      <div className="flex gap-4 border-b border-[var(--glass-border-soft)] px-4 py-3">
        {Array.from({ length: columns }).map((_, c) => (
          <Skeleton key={c} className="h-3 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-4 px-4 py-4">
          {Array.from({ length: columns }).map((_, c) => (
            <Skeleton key={c} className="h-4 flex-1" style={{ opacity: c === 0 ? 1 : 0.7 }} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** A chart card: title, a plot area of bars. */
export function SkeletonChart({ className }: { className?: string }) {
  const heights = [40, 65, 50, 80, 60, 90, 70];
  return (
    <div className={cn("glass p-5", className)}>
      <Skeleton className="h-4 w-40" />
      <div className="mt-5 flex h-40 items-end gap-3">
        {heights.map((h, i) => (
          <Skeleton key={i} className="flex-1" style={{ height: `${h}%` }} />
        ))}
      </div>
    </div>
  );
}

/** The pipeline board: a few columns of cards. */
export function SkeletonKanban({ columns = 4, cards = 3 }: { columns?: number; cards?: number }) {
  return (
    <div className="flex gap-4 overflow-hidden">
      {Array.from({ length: columns }).map((_, c) => (
        <div key={c} className="glass-subtle w-72 shrink-0 p-3">
          <Skeleton className="mb-3 h-4 w-28" />
          <div className="flex flex-col gap-3">
            {Array.from({ length: Math.max(1, cards - (c % 2)) }).map((_, i) => (
              <div key={i} className="glass hl-kcard p-3">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="mt-2 h-3 w-1/2" />
                <Skeleton className="mt-3 h-5 w-16 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** A form: labelled fields and a button. */
export function SkeletonForm({ fields = 4, className }: { fields?: number; className?: string }) {
  return (
    <div className={cn("glass flex flex-col gap-5 p-6", className)}>
      {Array.from({ length: fields }).map((_, i) => (
        <div key={i}>
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="mt-2 h-11 w-full r-md" />
        </div>
      ))}
      <Skeleton className="h-11 w-32 r-md" />
    </div>
  );
}
