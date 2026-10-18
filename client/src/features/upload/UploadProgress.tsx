// BUG-002: one progress UI for every upload (logo, photo, resume, exam) —
// phase label, a bar that never goes backwards and pulses when the percent
// hasn't moved in a while, and a green tick + file name (+ thumbnail for an
// image) once done.

import { useEffect, useRef, useState } from "react";
import { CheckIcon, FileTextIcon } from "../../components/ui/icons";

export type UploadPhase = "optimising" | "uploading" | "checking" | "done";

const PHASE_LABEL: Record<Exclude<UploadPhase, "done">, string> = {
  optimising: "Optimising image…",
  uploading: "Uploading…",
  checking: "Checking file…",
};

const STALL_MS = 2500;

interface UploadProgressProps {
  phase: UploadPhase;
  /** 0–100; ignored once phase is "checking" (the bar holds at ~99) or "done" (100). */
  percent: number;
  fileName: string;
  /** An object URL for an image thumbnail once uploaded. */
  thumbnailUrl?: string | null;
  className?: string;
}

export function UploadProgress({ phase, percent, fileName, thumbnailUrl, className }: UploadProgressProps) {
  const target = phase === "done" ? 100 : phase === "checking" ? 99 : Math.max(0, Math.min(99, percent));
  // The bar's own value never regresses, even if a caller's percent does.
  const [shown, setShown] = useState(target);
  if (target > shown) setShown(target); // clamp during render, same pattern as "derived state" in the React docs

  const [stalled, setStalled] = useState(false);
  const lastChangeRef = useRef(0);
  useEffect(() => {
    lastChangeRef.current = Date.now();
  }, [shown]);

  useEffect(() => {
    if (phase === "done") return;
    lastChangeRef.current = Date.now();
    const id = setInterval(() => setStalled(Date.now() - lastChangeRef.current > STALL_MS), 500);
    return () => clearInterval(id);
  }, [phase]);

  if (phase === "done") {
    return (
      <div className={className ?? "flex items-center gap-3"}>
        {thumbnailUrl ? (
          <img src={thumbnailUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
        ) : (
          <span
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg"
            style={{ background: "var(--success-soft)", color: "var(--success)" }}
            aria-hidden
          >
            <FileTextIcon size={18} />
          </span>
        )}
        <div className="flex min-w-0 items-center gap-1.5">
          <CheckIcon size={15} style={{ color: "var(--success)" }} aria-hidden />
          <span className="truncate text-sm font-medium text-[var(--ink)]">{fileName}</span>
        </div>
      </div>
    );
  }

  return (
    <div className={className ?? "flex flex-col gap-1.5"}>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[var(--ink-2)]">{PHASE_LABEL[phase]}</span>
        <span className="tabular-nums text-[var(--ink-muted)]">{shown}%</span>
      </div>
      <div
        className="hl-upload-bar-track h-2 w-full overflow-hidden rounded-full bg-white/50"
        role="progressbar"
        aria-valuenow={shown}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={PHASE_LABEL[phase]}
      >
        <div
          className={stalled ? "hl-upload-bar-pulse h-full rounded-full" : "h-full rounded-full transition-[width] duration-200 ease-out"}
          style={{ width: `${shown}%`, background: "var(--role)" }}
        />
      </div>
    </div>
  );
}
