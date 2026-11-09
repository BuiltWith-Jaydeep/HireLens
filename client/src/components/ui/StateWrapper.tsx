// StateWrapper — the shared 4-state renderer (rules.md Rule 13).
//
// Every data-backed section funnels through this so no page can forget a
// state. Feed it a TanStack Query result and it renders exactly one of:
// loading / error / empty / success.

import { useState } from "react";
import type { ReactNode } from "react";
import { ErrorState } from "./ErrorState";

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
  children,
}: StateWrapperProps<T>) {
  // Content that arrives after a skeleton fades in (`.hl-reveal` is display: contents, so it adds
  // no box and no layout change). Content that was there at once (cached) just shows.
  const [hadSkeleton, setHadSkeleton] = useState(false);
  const reveal = (content: ReactNode) => (hadSkeleton ? <div className="hl-reveal">{content}</div> : <>{content}</>);

  // 1. Loading — only when we have nothing to show yet.
  if (isLoading && data === undefined) {
    if (!hadSkeleton) setHadSkeleton(true);
    return <>{loading}</>;
  }

  // 2. Error — takes priority over stale data so the user is never misled.
  if (isError) {
    return <ErrorState error={error} onRetry={onRetry} compact={compactError} />;
  }

  if (data === undefined) {
    if (!hadSkeleton) setHadSkeleton(true);
    return <>{loading}</>;
  }

  // 3. Empty.
  const emptyCheck =
    isEmpty ?? ((d: T) => Array.isArray(d) && d.length === 0);
  if (emptyCheck(data)) return reveal(empty);

  // 4. Success.
  return reveal(children(data));
}
