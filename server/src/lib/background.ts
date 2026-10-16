// Work a request starts but doesn't wait for (B13: scoring a signup's resume
// once its email is verified). On Vercel `waitUntil` keeps the function alive
// until it settles; a failure is logged, never thrown into the request.
import { waitUntil } from "@vercel/functions";
import { reportError } from "./monitoring.js";

const inFlight = new Set<Promise<void>>();

export function runInBackground(name: string, work: () => Promise<unknown>): void {
  const task = work()
    .then(() => undefined)
    .catch((err: unknown) => {
      console.error(`[background] ${name} failed: ${err instanceof Error ? err.message : "unknown error"}`);
      reportError(err, { background: name });
    });
  inFlight.add(task);
  void task.finally(() => inFlight.delete(task));
  waitUntil(task);
}

/** Resolves when everything started so far has finished (tests). */
export async function backgroundSettled(): Promise<void> {
  while (inFlight.size > 0) await Promise.all([...inFlight]);
}
