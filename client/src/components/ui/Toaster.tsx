// Global toast host — rules.md Rule 6 (transient, non-blocking surface).
// design.md §6: glass-strong with a status-colored left border.

import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import { createPortal } from "react-dom";
import { useUiStore, type Toast as ToastModel } from "../../stores/uiStore";
import { useSessionStore } from "../../stores/sessionStore";
import { cn } from "../../lib/utils";

const TONE: Record<ToastModel["kind"], { color: string; icon: ReactElement }> = {
  success: {
    color: "var(--success)",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 6 9 17l-5-5" />
      </svg>
    ),
  },
  error: {
    color: "var(--danger)",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5M12 16.5v.01" />
      </svg>
    ),
  },
  info: {
    color: "var(--info)",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 16v-5M12 7.5v.01" />
      </svg>
    ),
  },
};

function ToastItem({ toast }: { toast: ToastModel }) {
  const dismiss = useUiStore((s) => s.dismissToast);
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
      role="status"
      aria-live="polite"
      className="hl-pop glass-strong pointer-events-auto flex w-full items-start gap-3 border-l-4 p-4 shadow-lg"
      style={{ borderLeftColor: tone.color }}
    >
      <span className="mt-0.5 shrink-0" style={{ color: tone.color }} aria-hidden>
        {tone.icon}
      </span>

      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-[var(--ink)]">{toast.title}</p>
        {toast.description && (
          <p className="mt-0.5 text-sm text-[var(--ink-2)]">
            {toast.description}
          </p>
        )}
        {toast.actionLabel && toast.onAction && (
          <button
            type="button"
            onClick={() => {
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
        className="-m-1 grid h-7 w-7 shrink-0 place-items-center rounded-md text-[var(--ink-muted)] transition-colors hover:bg-white/60 hover:text-[var(--ink)]"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

/** Mounted once at the app root. */
export function Toaster() {
  const toasts = useUiStore((s) => s.toasts);
  const role = useSessionStore((s) => s.user?.role);
  if (!toasts.length) return null;

  return createPortal(
    <div
      className={cn(
        "hl-app pointer-events-none fixed inset-x-0 bottom-0 z-[200] flex flex-col items-center gap-2 p-4 sm:inset-x-auto sm:right-0 sm:top-0 sm:bottom-auto sm:max-w-sm sm:items-end",
        role && `role-${role}`
      )}
      style={{ background: "transparent" }}
    >
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} />
      ))}
    </div>,
    document.body
  );
}
