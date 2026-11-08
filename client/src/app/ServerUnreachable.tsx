// Full page shown when the start-up session check can't reach the server, even
// after its quiet retries (audit CL-020). Same frame as the full-page error of
// components/ui/ErrorBoundary.tsx.

import { useState } from "react";
import { Button } from "../components/ui/Button";
import { WarningIcon } from "../components/ui/icons";

/** `onRetry` runs the whole check again; the page goes away by itself when it succeeds. */
export function ServerUnreachable({ onRetry }: { onRetry: () => Promise<void> }) {
  const [trying, setTrying] = useState(false);
  return (
    <div className="hl-app grid min-h-screen place-items-center bg-dark-void p-6">
      <div
        role="alert"
        className="flex w-full max-w-md flex-col items-center gap-3 r-lg bg-surface-solid px-6 py-10 text-center elev-4"
      >
        <span
          className="grid h-11 w-11 place-items-center r-md"
          style={{ background: "var(--danger-soft)", color: "var(--danger)" }}
          aria-hidden
        >
          <WarningIcon size={24} />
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
