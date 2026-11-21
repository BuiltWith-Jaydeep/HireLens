// Global toast host — rules.md Rule 6 (transient, non-blocking surface).
// design.md §6: glass-strong with a status-colored left border.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import { createPortal } from "react-dom";
import { useUiStore, type Toast as ToastModel } from "../../stores/uiStore";
import { useSessionStore } from "../../stores/sessionStore";
import { cn } from "../../lib/utils";
import { DUR } from "../../lib/motion";
import { playCue } from "../../lib/sound";
import { AlertIcon, CheckIcon, InfoIcon, XIcon } from "./icons";

const TONE: Record<ToastModel["kind"], { color: string; icon: ReactElement }> = {
  success: {
    color: "var(--success)",
    icon: (
      <CheckIcon size={20} />
    ),
  },
  error: {
    color: "var(--danger)",
    icon: (
      <AlertIcon size={20} />
    ),
  },
  info: {
    color: "var(--info)",
    icon: (
      <InfoIcon size={20} />
    ),
  },
};

function ToastItem({ toast, leaving, onGone }: { toast: ToastModel; leaving: boolean; onGone: (id: string) => void }) {
  const dismiss = useUiStore((s) => s.dismissToast);
  const root = useRef<HTMLDivElement>(null);

  // A dismissed toast stays in the DOM while it fades out, then is removed. Where no
  // animation runs (a test, a browser that skips it) it goes at once.
  useLayoutEffect(() => {
    if (!leaving) return;
    const name = root.current ? getComputedStyle(root.current).animationName : "none";
    if (!name || name === "none") {
      onGone(toast.id);
      return;
    }
    const t = window.setTimeout(() => onGone(toast.id), DUR.baseOut + 100);
    return () => window.clearTimeout(t);
  }, [leaving, onGone, toast.id]);

  const tone = TONE[toast.kind];
  // Errors linger longer; the user may need to read the recovery step.
  const ms = toast.durationMs ?? (toast.kind === "error" ? 7000 : 4000);
  const [left, setLeft] = useState(Math.ceil(ms / 1000));

  useEffect(() => {
    const t = setTimeout(() => dismiss(toast.id), ms);
    return () => clearTimeout(t);
  }, [toast.id, ms, dismiss]);

  useEffect(() => {
    if (!toast.countdown) return;
    const started = Date.now();
    const i = setInterval(() => setLeft(Math.max(0, Math.ceil((ms - (Date.now() - started)) / 1000))), 250);
    return () => clearInterval(i);
  }, [toast.countdown, ms]);

  return (
    <div
      ref={root}
      role="status"
      aria-live="polite"
      data-state={leaving ? "closed" : "open"}
      onAnimationEnd={(e) => {
        if (leaving && e.target === e.currentTarget) onGone(toast.id);
      }}
      className="hl-toast glass-strong pointer-events-auto flex w-full items-start gap-3 border-l-4 p-4 elev-3"
      style={{ borderLeftColor: tone.color }}
    >
      <span className="mt-nudge shrink-0" style={{ color: tone.color }} aria-hidden>
        {tone.icon}
      </span>

      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-[var(--ink)]">{toast.title}</p>
        {toast.description && (
          <p className="mt-1 text-sm text-[var(--ink-2)]">
            {toast.description}
          </p>
        )}
        {toast.actionLabel && toast.onAction && (
          <button
            type="button"
            onClick={() => {
              playCue(toast.actionLabel === "Undo" ? "undo" : "tap");
              toast.onAction?.();
              dismiss(toast.id);
            }}
            className="mt-2 text-sm font-semibold underline underline-offset-2"
            style={{ color: "var(--role)" }}
          >
            {toast.actionLabel}
            {toast.countdown && <span className="ml-1 font-normal tabular-nums">({left}s)</span>}
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => dismiss(toast.id)}
        aria-label="Dismiss notification"
        className="-m-1 grid h-7 w-7 shrink-0 place-items-center r-sm text-[var(--ink-muted)] transition-colors hover:bg-wash-3 hover:text-[var(--ink)]"
      >
        <XIcon size={16} />
      </button>
    </div>
  );
}

/** Mounted once at the app root. */
export function Toaster() {
  const toasts = useUiStore((s) => s.toasts);
  const role = useSessionStore((s) => s.user?.role);

  // Toasts that left the store keep their place and fade out before they go.
  const [shown, setShown] = useState<Array<{ toast: ToastModel; leaving: boolean }>>(() =>
    toasts.map((t) => ({ toast: t, leaving: false }))
  );
  const [seen, setSeen] = useState(toasts);
  if (seen !== toasts) {
    setSeen(toasts);
    const live = new Map(toasts.map((t) => [t.id, t]));
    const had = new Set(shown.map((s) => s.toast.id));
    setShown([
      ...shown.map((s) => {
        const now = live.get(s.toast.id);
        return now ? { toast: now, leaving: false } : { toast: s.toast, leaving: true };
      }),
      ...toasts.filter((t) => !had.has(t.id)).map((t) => ({ toast: t, leaving: false })),
    ]);
  }
  const gone = useCallback((id: string) => setShown((list) => list.filter((s) => s.toast.id !== id)), []);
  if (!shown.length) return null;

  return createPortal(
    <div
      className={cn(
        "hl-app pointer-events-none fixed inset-x-0 bottom-0 z-toast flex flex-col items-center gap-2 p-4 sm:inset-x-auto sm:right-0 sm:top-0 sm:bottom-auto sm:max-w-sm sm:items-end",
        role && `role-${role}`
      )}
      style={{ background: "transparent" }}
      data-hl-popup=""
    >
      {shown.map((s) => (
        <ToastItem key={s.toast.id} toast={s.toast} leaving={s.leaving} onGone={gone} />
      ))}
    </div>,
    document.body
  );
}
