// useFormDraft: keep a form's typed work as a local draft and offer it back.
//
//   const draft = useFormDraft({ key: "job:new", value, dirty, apply, reset });
//   ...                           <DraftNotice draft={draft} />
//   on a successful save:         draft.clear();
//
// - `value`  what to keep (the form's values; sensitive keys are dropped by lib/drafts).
// - `dirty`  nothing is written until the person has changed something.
// - `apply`  puts a restored draft into the form (runs once, on mount).
// - `reset`  puts the form back to what the server has (used by Discard).
// A failed save keeps the draft (it is only removed by clear() or discard()).

import { useCallback, useEffect, useRef, useState } from "react";
import { useSessionStore } from "../stores/sessionStore";
import { useLatest } from "./useLatest";
import { readDraft, removeDraft, writeDraft } from "../lib/drafts";

const SAVE_DELAY_MS = 600;

interface Options<T> {
  key: string;
  value: T;
  dirty: boolean;
  apply: (draft: T) => void;
  reset?: () => void;
  /** Wait (e.g. for the server's values to arrive) before looking for a draft. */
  ready?: boolean;
}

export interface FormDraft {
  /** A saved draft was put back into the form. */
  restored: boolean;
  discard: () => void;
  clear: () => void;
}

export function useFormDraft<T>({ key, value, dirty, apply, reset, ready = true }: Options<T>): FormDraft {
  const userId = useSessionStore((s) => s.user?.id);
  const [restored, setRestored] = useState(false);
  // The key the draft was last looked for under (a panel reused for another record has a new key).
  const checkedFor = useRef<string | null>(null);
  // Declared first: its effect runs before the ones below, so they read the current values.
  const latest = useLatest({ value, dirty, apply, reset });
  const serialized = JSON.stringify(value);

  // Once: is there a draft for this form? Put it back.
  useEffect(() => {
    if (!userId || !ready || checkedFor.current === key) return;
    checkedFor.current = key;
    const draft = readDraft<T>(userId, key);
    setRestored(draft !== null);
    if (draft !== null) latest.current.apply(draft);
  }, [userId, key, ready, latest]);

  // Keep the draft up to date while the form is dirty.
  useEffect(() => {
    if (!userId || checkedFor.current !== key || !dirty) return;
    const t = setTimeout(() => writeDraft(userId, key, latest.current.value), SAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [userId, key, dirty, serialized, latest]);

  // A tab closed within the delay still keeps what was typed.
  useEffect(() => {
    if (!userId) return;
    const flush = () => {
      if (checkedFor.current === key && latest.current.dirty) writeDraft(userId, key, latest.current.value);
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [userId, key, latest]);

  const clear = useCallback(() => {
    if (userId) removeDraft(userId, key);
    checkedFor.current = key;
  }, [userId, key]);

  const discard = useCallback(() => {
    clear();
    setRestored(false);
    latest.current.reset?.();
  }, [clear, latest]);

  return { restored, discard, clear };
}

/** The common case: one piece of text (a note, a reason, a cover letter). */
export function useTextDraft(
  key: string,
  text: string,
  setText: (text: string) => void,
  ready = true
): FormDraft {
  return useFormDraft<string>({
    key,
    value: text,
    dirty: text.trim() !== "",
    apply: setText,
    reset: () => setText(""),
    ready,
  });
}
