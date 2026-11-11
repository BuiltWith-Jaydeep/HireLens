// The keyboard shortcuts (Phase 6): the key handler and the "?" sheet.
// What each key means lives in lib/shortcuts.ts; this file only acts on it.

import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import type { Role } from "@shared/types";
import { Modal } from "../ui";
import { destinationFor, dialogMainButton, dialogOpen, GENERAL_SHORTCUTS, GO_WINDOW_MS, goKey, interpretKey } from "../../lib/shortcuts";
import { isApple } from "../../lib/utils/platform";
import { toast, useUiStore } from "../../stores/uiStore";
import { NAV } from "./navConfig";

/** The first search box on the page that can be used right now. */
function pageSearchBox(): HTMLInputElement | null {
  const boxes = document.querySelectorAll<HTMLInputElement>('main input[type="search"]');
  for (const box of boxes) {
    if (!box.disabled && !box.readOnly && box.getClientRects().length > 0) return box;
  }
  return null;
}

export function Shortcuts({ role }: { role: Role }) {
  const navigate = useNavigate();
  const sheetOpen = useUiStore((s) => s.shortcutsOpen);
  const setSheetOpen = useUiStore((s) => s.setShortcutsOpen);
  const goAt = useRef(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const pending = Date.now() - goAt.current < GO_WINDOW_MS;
      const intent = interpretKey(e, pending, dialogOpen());
      // Any other key ends a G that is waiting for its letter.
      goAt.current = intent?.kind === "go-start" ? Date.now() : 0;
      if (!intent) return;

      if (intent.kind === "go-start") return;
      if (intent.kind === "help") {
        e.preventDefault();
        setSheetOpen(true);
      } else if (intent.kind === "focus-search") {
        const box = pageSearchBox();
        // No search box on this page: leave the key to the browser.
        if (!box) return;
        e.preventDefault();
        box.focus();
        box.select();
      } else if (intent.kind === "submit") {
        const target = e.target as Element;
        const form = target.closest("form");
        if (form) {
          e.preventDefault();
          form.requestSubmit();
          return;
        }
        // A dialog that is not a form: its main (last, enabled, not red) footer button.
        const dialog = target.closest('[role="dialog"]');
        const main = dialog ? dialogMainButton(dialog) : null;
        if (!main) return;
        e.preventDefault();
        main.click();
      } else {
        const to = destinationFor(role, intent.letter);
        if (!to) return;
        e.preventDefault();
        if (useUiStore.getState().unsavedWork) {
          toast.info("You have unsaved changes", "Save or discard them first, or leave with Ctrl K.");
          return;
        }
        navigate(to);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [role, navigate, setSheetOpen]);

  // Signing out or switching account closes the sheet.
  useEffect(() => () => setSheetOpen(false), [setSheetOpen]);

  return (
    <Modal open={sheetOpen} onClose={() => setSheetOpen(false)} title="Keyboard shortcuts" size="sm">
      <ShortcutList role={role} />
    </Modal>
  );
}

function Keys({ text }: { text: string }) {
  const apple = isApple();
  return (
    <span className="flex shrink-0 items-center gap-1">
      {text.split(" ").map((k, i) => (
        <kbd
          key={i}
          className="r-xs min-w-6 border border-[var(--glass-border-soft)] bg-wash-2 px-2 py-1 text-center text-xs font-medium tabular-nums text-[var(--ink-2)]"
        >
          {apple && k === "Ctrl" ? "⌘" : k}
        </kbd>
      ))}
    </span>
  );
}

function Row({ keys, what }: { keys: string; what: string }) {
  return (
    <li className="flex items-center justify-between gap-4 py-2 text-sm">
      <span className="min-w-0 text-[var(--ink-2)]">{what}</span>
      <Keys text={keys} />
    </li>
  );
}

function ShortcutList({ role }: { role: Role }) {
  const pages = NAV[role].flatMap((item) => {
    const k = goKey(role, item.to);
    return k ? [{ keys: `G ${k}`, what: item.label }] : [];
  });
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="sc-go">
        <h3 id="sc-go" className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
          Go to a page: press G, then a letter
        </h3>
        <ul className="mt-2 divide-y divide-[var(--glass-border-soft)]">
          {pages.map((p) => (
            <Row key={p.keys} {...p} />
          ))}
        </ul>
      </section>
      <section aria-labelledby="sc-any">
        <h3 id="sc-any" className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
          Anywhere
        </h3>
        <ul className="mt-2 divide-y divide-[var(--glass-border-soft)]">
          {GENERAL_SHORTCUTS.map((s) => (
            <Row key={s.keys} {...s} />
          ))}
        </ul>
      </section>
    </div>
  );
}
