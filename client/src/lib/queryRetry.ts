// Retry policy for reads (Phase 3): twice, 1 s then 2 s apart, never on a final 4xx
// answer. Writes never retry (see app/QueryProvider.tsx).

import { ApiError } from "./api/client";

/** Retry a failed read up to twice, unless the server gave a final (4xx) answer. */
export function readRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

export const readRetryDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, 4000);
