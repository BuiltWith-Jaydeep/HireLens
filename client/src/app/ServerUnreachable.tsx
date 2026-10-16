// Full page shown when the start-up session check can't reach the server, even
// after its quiet retries (audit CL-020). Same frame as the full-page error of
// components/ui/ErrorBoundary.tsx.

import { useState } from "react";
import { Button } from "../components/ui/Button";

/** `onRetry` runs the whole check again; the page goes away by itself when it succeeds. */
export function ServerUnreachable({ onRetry }: { onRetry: () => Promise<void> }) {
  const [trying, setTrying] = useState(false);
  return (
    <div className="hl-app grid min-h-screen place-items-center bg-[#050816] p-6">
      <div
        role="alert"
        className="flex w-full max-w-md flex-col items-center gap-3 rounded-2xl bg-white px-6 py-10 text-center shadow-xl"
      >
        <span
          className="grid h-11 w-11 place-items-center rounded-xl"
          style={{ background: "var(--danger-soft)", color: "var(--danger)" }}
          aria-hidden
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M12 9v4M12 17v.01" />
            <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
          </svg>
        </span>
        <div>
          <p className="text-base font-semibold text-[var(--ink)]">Can't reach HireLens right now.</p>
          <p className="mt-1 text-sm text-[var(--ink-2)]">
            Check your connection and try again. You haven't been signed out.
          </p>
        </div>
        <Button
          variant="secondary"
          loading={trying}
          onClick={() => {
            setTrying(true);
            void onRetry().finally(() => setTrying(false));
          }}
        >
          Try again
        </Button>
      </div>
    </div>
  );
}
