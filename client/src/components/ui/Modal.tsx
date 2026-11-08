// Modal / sheet — glass-strong over a dimmed, blurred backdrop (design.md §6).
//
// Accessibility: focus is trapped while open, Escape closes, body scroll is
// locked, and focus returns to the trigger on close. Built by hand rather than
// pulling in shadcn, to match the existing project's dependency footprint.

import { useCallback, useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/utils";
import { useLatest } from "../../hooks/useLatest";
import { useSessionStore } from "../../stores/sessionStore";
import { Button } from "./Button";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  /** Footer actions, right-aligned on desktop and stacked on mobile. */
  footer?: ReactNode;
  /** "md" for forms; "lg" for the evaluation panel. */
  size?: "sm" | "md" | "lg";
  /** On mobile a sheet slides up from the bottom instead of centering. */
  className?: string;
}

const SIZES = {
  sm: "sm:max-w-md",
  md: "sm:max-w-xl",
  lg: "sm:max-w-3xl",
};

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  className,
}: ModalProps) {
  const role = useSessionStore((s) => s.user?.role);
  const panelRef = useRef<HTMLDivElement>(null);
  // Unique per dialog, so a dialog opened on top of another is named correctly.
  const titleId = useId();
  const previouslyFocused = useRef<HTMLElement | null>(null);
  // Read through a ref so a parent re-render (e.g. typing in a field inside
  // the dialog) never re-runs the open/focus effect and steals focus.
  const onCloseRef = useLatest(onClose);

  // Trap focus inside the dialog and close on Escape.
  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;

      const focusables = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    },
    [onCloseRef]
  );

  useEffect(() => {
    if (!open) return;

    previouslyFocused.current = document.activeElement as HTMLElement;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown, true);

    // Move focus into the panel on open.
    const t = setTimeout(() => {
      const target = panelRef.current?.querySelector<HTMLElement>(
        'input, textarea, select, button:not([data-close])'
      );
      (target ?? panelRef.current)?.focus();
    }, 30);

    return () => {
      clearTimeout(t);
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKeyDown, true);
      previouslyFocused.current?.focus?.();
    };
  }, [open, onKeyDown]);

  if (!open) return null;

  return createPortal(
    <div className={cn("hl-app fixed inset-0 z-[100] flex items-end justify-center sm:items-center", role && `role-${role}`)}>
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-[var(--bg-solid-fallback)]/50 backdrop-blur-md"
        onClick={onClose}
        aria-hidden
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          "hl-pop glass-strong relative z-10 flex max-h-[92vh] w-full flex-col",
          // Mobile: full-width bottom sheet. Desktop: centered dialog.
          "rounded-t-2xl rounded-b-none sm:rounded-2xl",
          SIZES[size],
          className
        )}
      >
        <header className="flex items-start justify-between gap-4 border-b border-[var(--glass-border-soft)] p-5 sm:p-6">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-lg font-semibold text-[var(--ink)]"
            >
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-sm text-[var(--ink-2)]">{description}</p>
            )}
          </div>
          <button
            type="button"
            data-close
            onClick={onClose}
            aria-label="Close dialog"
            className="-m-1 grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[var(--ink-2)] transition-colors hover:bg-white/60 hover:text-[var(--ink)]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div className="hl-scroll min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
          {children}
        </div>

        {footer && (
          <footer className="flex flex-col-reverse gap-2 border-t border-[var(--glass-border-soft)] p-4 sm:flex-row sm:justify-end sm:p-5">
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body
  );
}

interface ConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Destructive actions get the danger button (rules.md Rule 6). */
  destructive?: boolean;
  /** Override the confirm button's variant (e.g. "success" for a positive confirm). */
  confirmVariant?: "primary" | "success";
  loading?: boolean;
  /** Keep the confirm button disabled (e.g. until a required choice). */
  confirmDisabled?: boolean;
  /** Extra content under the description (e.g. an optional reason field). */
  children?: ReactNode;
}

/** Blocking confirmation for destructive-ish actions (Rule 6: modal surface). */
export function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive,
  confirmVariant = "primary",
  loading,
  confirmDisabled,
  children,
}: ConfirmModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? "danger" : confirmVariant}
            onClick={onConfirm}
            disabled={confirmDisabled}
            loading={loading}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-sm text-[var(--ink-2)]">{description}</p>
      {children && <div className="mt-4">{children}</div>}
    </Modal>
  );
}
