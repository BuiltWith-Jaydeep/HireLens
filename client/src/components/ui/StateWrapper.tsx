// StateWrapper — the shared 4-state renderer (rules.md Rule 13).
//
// Every data-backed section funnels through this so no page can forget a
// state. Feed it a TanStack Query result and it renders exactly one of:
// loading / error / empty / success.
//
// Phase 3: the skeleton follows smart timing (no skeleton under ~200 ms, at
// least ~400 ms once shown; see useDelayedLoading), and the content sits in its
// own ErrorBoundary so a render crash in one section never takes the page down.

import { useState } from "react";
import type { ReactNode } from "react";
import { ErrorState } from "./ErrorState";
import { ErrorBoundary } from "./ErrorBoundary";
import { useDelayedLoading } from "../../hooks/useDelayedLoading";

interface StateWrapperProps<T> {
  isLoading: boolean;
  isError: boolean;
  error?: unknown;
  data: T | undefined;
  /** Decides whether successful data counts as "empty". */
  isEmpty?: (data: T) => boolean;
  /** The loading skeleton for THIS section (Rule 12: match the layout). */
  loading: ReactNode;
  /** What to show when there is no content (Rules 3/4/5). */
  empty: ReactNode;
  onRetry?: () => void;
  /** Compact error styling for small dashboard widgets. */
  compactError?: boolean;
  /** Extra classes for the error panel (e.g. to span grid columns). */
  errorClassName?: string;
  /** Name of the section for the crash message ("the pipeline board"). */
  area?: string;
  children: (data: T) => ReactNode;
}

export function StateWrapper<T>({
  isLoading,
  isError,
  error,
  data,
  isEmpty,
  loading,
  empty,
  onRetry,
  compactError,
  area,
  errorClassName,
  children,
}: StateWrapperProps<T>) {
  // Content that arrives after a skeleton fades in (`.hl-reveal` is display: contents, so it adds
  // no box and no layout change). Content that was there at once (cached) just shows.
  const [hadSkeleton, setHadSkeleton] = useState(false);
  const waiting = data === undefined && (isLoading || !isError);
  const phase = useDelayedLoading(waiting);

  const safe = (content: ReactNode) => (
    <ErrorBoundary area={area} resetKey={data}>
      {content}
    </ErrorBoundary>
  );
  const reveal = (content: ReactNode) =>
    hadSkeleton ? <div className="hl-reveal">{safe(content)}</div> : safe(content);
  const skeleton = (
    // `.hl-skel-gate` is display: contents: invisible while it only reserves the space.
    <div className="hl-skel-gate" data-phase={phase === "reserve" ? "reserve" : "show"}>
      {loading}
    </div>
  );

  // 1. Loading: only when we have nothing to show yet.
  if (waiting) {
    if (!hadSkeleton) setHadSkeleton(true);
    return skeleton;
  }

  // 2. Error: takes priority over stale data so the user is never misled.
  if (isError) {
    return <ErrorState error={error} onRetry={onRetry} compact={compactError} className={errorClassName} />;
  }

  // The data is here, but the skeleton has not been visible long enough: let it finish.
  if (phase === "hold") return skeleton;

  // 3. Empty.
  const emptyCheck = isEmpty ?? ((d: T) => Array.isArray(d) && d.length === 0);
  if (emptyCheck(data as T)) return reveal(empty);

  // 4. Success.
  return reveal(<Render data={data as T}>{children}</Render>);
}

/** Calls the render prop inside the section's ErrorBoundary, so a throw is caught there. */
function Render<T>({ data, children }: { data: T; children: (data: T) => ReactNode }) {
  return <>{children(data)}</>;
}
