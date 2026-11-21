// UI-only client state (rules.md: "Don't put server data in Zustand").
// Toasts, mobile-nav open state, and the currently open evaluation panel.

import type { ReactNode } from "react";
import { create } from "zustand";
import { signalOutcome } from "../lib/pulse";
import { playCue } from "../lib/sound";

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

/** An action the page on screen offers in the command palette (B13a). */
export interface PageAction {
  id: string;
  label: string;
  icon?: ReactNode;
  keywords?: string;
  run: () => void;
}

interface UiState {
  toasts: Toast[];
  pushToast: (t: Omit<Toast, "id">) => string;
  dismissToast: (id: string) => void;

  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;

  /** The Ctrl+K command palette (B13a). */
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  /** The "?" keyboard shortcuts sheet (Phase 6). */
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
  /** Actions registered by the pages on screen, by the registering component. */
  pageActions: Record<string, PageAction[]>;
  setPageActions: (owner: string, actions: PageAction[]) => void;
  /** A page holds typed work that isn't saved: the palette asks before leaving. */
  unsavedWork: boolean;
  setUnsavedWork: (dirty: boolean) => void;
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

  paletteOpen: false,
  setPaletteOpen: (open) => set({ paletteOpen: open }),
  shortcutsOpen: false,
  setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
  pageActions: {},
  setPageActions: (owner, actions) =>
    set((s) => {
      const next = { ...s.pageActions };
      if (actions.length) next[owner] = actions;
      else delete next[owner];
      return { pageActions: next };
    }),
  unsavedWork: false,
  setUnsavedWork: (dirty) => set({ unsavedWork: dirty }),
}));

/** Convenience helpers so components don't repeat the store call shape. */
export const toast = {
  success: (title: string, description?: string) => {
    signalOutcome("success");
    return useUiStore.getState().pushToast({ kind: "success", title, description });
  },
  error: (title: string, description?: string, action?: { label: string; onAction: () => void }) => {
    signalOutcome("error");
    return useUiStore.getState().pushToast({
      kind: "error",
      title,
      description,
      actionLabel: action?.label,
      onAction: action?.onAction,
    });
  },
  info: (title: string, description?: string) => {
    playCue("info");
    return useUiStore.getState().pushToast({ kind: "info", title, description });
  },
  /** "Done — Undo" toast. `onUndo` runs only if the user clicks Undo within
   *  `ms`; returns the toast id so the caller can dismiss it early. */
  undo: (title: string, description: string | undefined, onUndo: () => void, ms = UNDO_MS) => {
    playCue("info");
    return useUiStore.getState().pushToast({
      kind: "info",
      title,
      description,
      actionLabel: "Undo",
      onAction: onUndo,
      durationMs: ms,
      countdown: true,
    });
  },
  dismiss: (id: string) => useUiStore.getState().dismissToast(id),
};

/** How long an undo window stays open (rules.md: destructive actions get a
 *  short safety net after their confirm). */
export const UNDO_MS = 10_000;

/** The shorter window of `useUndoable` (switches, list edits, disable/enable):
 *  nothing is saved until it has passed (owner decision 2026-10-11). */
export const UNDO_SHORT_MS = 5_000;
