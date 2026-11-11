// Keyboard shortcuts (Phase 6) — ONE registry, so the handler, the "?" sheet,
// the tooltips and the palette can't disagree.
//
//   G then a letter   go to a page (the letter map below, per role)
//   ?                 open the shortcuts sheet
//   /                 focus this page's search box
//   Ctrl/⌘ + Enter    send the form you are typing in
//   Esc               closes the open dialog / menu (each one already does)
//   Ctrl/⌘ + K        the command palette (its own handler)
//
// A shortcut NEVER fires while someone is typing (except Ctrl/⌘+Enter, which is
// meant for typing), while a dialog owns the keyboard, or with a browser
// modifier held, so it can't clash with the browser's own keys.

import type { Role } from "@shared/types";

/** Letter after G for each page of a role, keyed by the sidebar's route. */
export const GO_KEYS: Record<Role, Record<string, string>> = {
  candidate: {
    "/app": "D",
    "/jobs": "B",
    "/app/applications": "A",
    "/app/notifications": "N",
    "/app/profile": "P",
    "/app/account": "C",
  },
  recruiter: {
    "/recruiter": "D",
    "/recruiter/jobs": "J",
    "/recruiter/candidates": "F",
    "/recruiter/analytics": "A",
    "/recruiter/notifications": "N",
    "/recruiter/account": "C",
  },
  admin: {
    "/admin": "D",
    "/admin/jobs": "J",
    "/admin/candidates": "F",
    "/admin/recruiters": "R",
    "/admin/users": "U",
    "/admin/analytics": "A",
    "/admin/company": "P",
    "/admin/audit": "L",
    "/admin/notifications": "N",
    "/admin/account": "C",
  },
  superadmin: {
    "/super": "D",
    "/super/requests": "R",
    "/super/companies": "C",
    "/super/notifications": "N",
    "/super/industries": "I",
    "/super/templates": "T",
    "/super/lookups": "M",
    "/super/settings": "S",
    "/super/ai": "U",
    "/super/email": "E",
    "/super/health": "H",
    "/super/audit": "L",
  },
};

/** The letter for a page, or undefined. */
export const goKey = (role: Role, to: string): string | undefined => GO_KEYS[role][to];

/** "G D" — how a tooltip or a palette row shows the shortcut. */
export const goHint = (role: Role, to: string): string | undefined => {
  const k = goKey(role, to);
  return k ? `G ${k}` : undefined;
};

/** Milliseconds the letter may follow the G. */
export const GO_WINDOW_MS = 1500;

/** What a key press asks for. */
export type KeyIntent =
  | { kind: "go-start" }
  | { kind: "go"; letter: string }
  | { kind: "help" }
  | { kind: "focus-search" }
  | { kind: "submit" };

const TYPING_SELECTOR =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="combobox"], [role="listbox"], [role="option"], [role="menu"], [role="menuitem"], [aria-haspopup="listbox"]';

/** The key press is going into something that reads keys itself. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.matches(TYPING_SELECTOR) || target.closest("[role=listbox],[role=menu]") !== null;
}

/** A dialog owns the keyboard. */
export function dialogOpen(doc: Document = document): boolean {
  return doc.querySelector('[role="dialog"][aria-modal="true"]') !== null;
}

interface KeyLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat?: boolean;
  isComposing?: boolean;
  defaultPrevented?: boolean;
  target: EventTarget | null;
}

/**
 * The button Ctrl/⌘+Enter presses in a dialog that is not a form: the last button of its
 * footer (Cancel, then the main action), if it is enabled and not a danger (red) button.
 * Rejecting, deleting and the like are never fired from the keyboard shortcut.
 */
export function dialogMainButton(dialog: Element): HTMLButtonElement | null {
  const buttons = dialog.querySelectorAll<HTMLButtonElement>("footer button");
  const main = buttons.item(buttons.length - 1);
  if (!main || main.disabled || main.getAttribute("aria-disabled") === "true") return null;
  return main.dataset.variant === "danger" ? null : main;
}

/**
 * Decide what a key press means. Pure: `goPending` says whether a G was
 * pressed within the window, `dialog` whether a dialog owns the keyboard.
 */
export function interpretKey(e: KeyLike, goPending: boolean, dialog: boolean): KeyIntent | null {
  if (e.defaultPrevented || e.repeat || e.isComposing) return null;

  // Ctrl/⌘+Enter is meant for typing: it sends the form you are in, or, in a dialog that is
  // not a form, the dialog's main button (see dialogMainButton).
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key === "Enter") {
    const t = e.target;
    return t instanceof Element && t.matches("input, textarea, select") && t.closest('form, [role="dialog"]') ? { kind: "submit" } : null;
  }

  // Everything below is a plain key (Shift only for "?").
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (dialog || isTypingTarget(e.target)) return null;

  if (e.key === "?") return { kind: "help" };
  if (e.key === "/" && !e.shiftKey) return { kind: "focus-search" };
  if (e.shiftKey) return null;

  const letter = e.key.length === 1 ? e.key.toUpperCase() : "";
  if (!/^[A-Z]$/.test(letter)) return null;
  if (goPending) return { kind: "go", letter };
  return letter === "G" ? { kind: "go-start" } : null;
}

/** The page a G + letter goes to for this role, or undefined. */
export function destinationFor(role: Role, letter: string): string | undefined {
  return Object.entries(GO_KEYS[role]).find(([, l]) => l === letter)?.[0];
}

/** The sheet's rows besides the per-role "go to" list. */
export const GENERAL_SHORTCUTS: readonly { keys: string; what: string }[] = [
  { keys: "Ctrl K", what: "Search and commands" },
  { keys: "?", what: "Show this sheet" },
  { keys: "/", what: "Jump to this page's search box" },
  { keys: "Ctrl Enter", what: "Send the form or dialog you are typing in" },
  { keys: "Esc", what: "Close the open dialog or menu" },
];
