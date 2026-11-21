// Modal / sheet — glass-strong over a dimmed, blurred backdrop (design.md §6).
//
// Built on Radix Dialog (Phase 1, docs/design.md): focus is trapped while
// open, Escape closes, body scroll is locked, focus returns to what opened it. The
// names, props and labels are the ones the pages and tests already use.

import { useEffect, useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { cn } from "../../lib/utils";
import { DUR } from "../../lib/motion";
import { playCue, type Cue } from "../../lib/sound";
import { useSessionStore } from "../../stores/sessionStore";
import { Button } from "./Button";
import { POPUP_ATTR } from "./popup";
import { XIcon } from "./icons";

/**
 * Many pages mount a dialog only while it is open (`{x && <Modal open …/>}`), so closing UNMOUNTS it and
 * Radix has no chance to play the exit. This leaves an inert copy of the last frame in the body that
 * fades out (the same closed-state animation) and is then removed. Where no animation runs (a test)
 * the copy is removed at once. The real dialog is gone immediately, so behaviour never waits for it.
 */
function leaveExitGhost(el: HTMLElement | null) {
  if (!el || !el.isConnected) return;
  const ghost = el.cloneNode(true) as HTMLElement;
  ghost.querySelectorAll<HTMLElement>("[data-state]").forEach((n) => n.setAttribute("data-state", "closed"));
  ghost.setAttribute("data-state", "closed");
  ghost.setAttribute("inert", "");
  ghost.setAttribute("aria-hidden", "true");
  ghost.querySelectorAll("[role]").forEach((n) => n.removeAttribute("role"));
  ghost.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
  // A clone keeps attributes, not what was typed: copy the values so the fade shows them.
  const from = el.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea");
  const to = ghost.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea");
  from.forEach((f, i) => {
    if (to[i] && f.type !== "password") to[i].value = f.value;
  });
  ghost.style.pointerEvents = "none";
  document.body.appendChild(ghost);
  const name = getComputedStyle(ghost).animationName;
  if (!name || name === "none") {
    ghost.remove();
    return;
  }
  window.setTimeout(() => ghost.remove(), DUR.slowOut + 60);
}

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
  /** The sound this dialog opens with. "warning" for a destructive confirm. */
  openCue?: Cue;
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
  openCue = "open",
}: ModalProps) {
  const role = useSessionStore((s) => s.user?.role);
  const panelRef = useRef<HTMLDivElement>(null);
  // The wrapper element, remembered (never cleared) so the unmount cleanup can still find it.
  const rootEl = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => () => leaveExitGhost(rootEl.current), []);

  // Heard when it opens — including the common case of being mounted already open.
  // Read-only: this effect never closes anything.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) playCue(openCue);
    wasOpen.current = open;
  }, [open, openCue]);

  // The one way out, used by the ✕ and by Escape / outside click alike. It calls
  // `onClose()` exactly as both paths did before.
  const handleClose = () => {
    playCue("close");
    onClose();
  };

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && handleClose()}>
      <Dialog.Portal>
        {/* data-state lets the exit play: Radix keeps this wrapper mounted until its animation ends. */}
        <div
          ref={(node) => {
            if (node) rootEl.current = node;
          }}
          data-state={open ? "open" : "closed"}
          className={cn("hl-app hl-modal-root fixed inset-0 z-modal flex items-end justify-center sm:items-center", role && `role-${role}`)}
        >
          <Dialog.Overlay className="hl-modal-overlay absolute inset-0 bg-[var(--bg-solid-fallback)]/50 backdrop-blur-md" />

          <Dialog.Content
            ref={panelRef}
            aria-modal="true"
            aria-describedby={undefined}
            tabIndex={-1}
            // Escape closes this dialog and goes no further, so nothing behind it also reacts.
            onEscapeKeyDown={(e) => e.stopPropagation()}
            onInteractOutside={(e) => {
              if ((e.target as Element | null)?.closest?.(`[${POPUP_ATTR}]`)) e.preventDefault();
            }}
            // Focus the first field (or button) once the panel has settled, not the close button.
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              setTimeout(() => {
                const target = panelRef.current?.querySelector<HTMLElement>(
                  "input, textarea, select, button:not([data-close])"
                );
                (target ?? panelRef.current)?.focus();
              }, 30);
            }}
            className={cn(
              "hl-modal-panel glass-strong relative z-10 flex max-h-[92vh] w-full flex-col",
              // Mobile: full-width bottom sheet. Desktop: centered dialog.
              "r-t-lg rounded-b-none sm:r-lg",
              SIZES[size],
              className
            )}
          >
            <header className="flex items-start justify-between gap-4 border-b border-[var(--glass-border-soft)] p-5 sm:p-6">
              <div className="min-w-0">
                <Dialog.Title className="text-lg font-semibold text-[var(--ink)]">{title}</Dialog.Title>
                {description && <p className="mt-1 text-sm text-[var(--ink-2)]">{description}</p>}
              </div>
              <button
                type="button"
                data-close
                onClick={handleClose}
                aria-label="Close dialog"
                className="-m-1 grid h-9 w-9 shrink-0 place-items-center r-sm text-[var(--ink-2)] transition-colors hover:bg-wash-3 hover:text-[var(--ink)]"
              >
                <XIcon size={20} aria-hidden />
              </button>
            </header>

            <div className="hl-scroll min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">{children}</div>

            {footer && (
              <footer className="flex flex-col-reverse gap-2 border-t border-[var(--glass-border-soft)] p-4 sm:flex-row sm:justify-end sm:p-5">
                {footer}
              </footer>
            )}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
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
      openCue={destructive ? "warning" : "open"}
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
