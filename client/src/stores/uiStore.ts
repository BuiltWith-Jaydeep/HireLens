// UI-only client state (rules.md: "Don't put server data in Zustand").
// Toasts, mobile-nav open state, and the currently open evaluation panel.

import { create } from "zustand";

export type ToastKind = "success" | "error" | "info";

export interface Toast {
  id: string;
  kind: ToastKind;
  title: string;
  description?: string;
  /** Optional recovery action — rules.md Rule 6: never a dead end. */
  actionLabel?: string;
  onAction?: () => void;
  /** Override the auto-dismiss time. Undo toasts show a countdown. */
  durationMs?: number;
  countdown?: boolean;
}

interface UiState {
  toasts: Toast[];
  pushToast: (t: Omit<Toast, "id">) => string;
  dismissToast: (id: string) => void;

  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
}

let toastSeq = 0;

export const useUiStore = create<UiState>((set) => ({
  toasts: [],
  pushToast: (t) => {
    const id = `toast-${++toastSeq}`;
    set((s) => ({ toasts: [...s.toasts, { ...t, id }] }));
    return id;
  },
  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  mobileNavOpen: false,
  setMobileNavOpen: (open) => set({ mobileNavOpen: open }),
}));

/** Convenience helpers so components don't repeat the store call shape. */
export const toast = {
  success: (title: string, description?: string) =>
    useUiStore.getState().pushToast({ kind: "success", title, description }),
  error: (title: string, description?: string, action?: { label: string; onAction: () => void }) =>
    useUiStore.getState().pushToast({
      kind: "error",
      title,
      description,
      actionLabel: action?.label,
      onAction: action?.onAction,
    }),
  info: (title: string, description?: string) =>
    useUiStore.getState().pushToast({ kind: "info", title, description }),
  /** "Done — Undo" toast. `onUndo` runs only if the user clicks Undo within
   *  `ms`; returns the toast id so the caller can dismiss it early. */
  undo: (title: string, description: string | undefined, onUndo: () => void, ms = UNDO_MS) =>
    useUiStore.getState().pushToast({
      kind: "info",
      title,
      description,
      actionLabel: "Undo",
      onAction: onUndo,
      durationMs: ms,
      countdown: true,
    }),
  dismiss: (id: string) => useUiStore.getState().dismissToast(id),
};

/** How long an undo window stays open (rules.md: destructive actions get a
 *  short safety net after their confirm). */
export const UNDO_MS = 10_000;
