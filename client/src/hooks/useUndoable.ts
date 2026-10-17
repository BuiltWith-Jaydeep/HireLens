// "Do it, but give me a few seconds to take it back" — for switches, list edits
// and disable/enable. The change is SHOWN at once and SAVED only when the
// window ends, so an Undo is a plain cancel: nothing was sent, audited or
// emailed (same idea as the Kanban's final moves, with a 5 s window).
//
//   const undo = useUndoable<boolean>();
//   undo.schedule(i.id, { value: !active, title: "Hidden from signup", commit: () => save.mutateAsync(…) });
//   const shown = undo.valueOf(i.id) ?? i.active;      // what the screen shows meanwhile
//
// Leaving the page saves what is still waiting right away; closing the tab
// within the window drops it (the safe side).

import { useCallback, useEffect, useReducer, useRef } from "react";
import { humanizeError } from "../components/ui/humanizeError";
import { UNDO_SHORT_MS, toast } from "../stores/uiStore";

interface Waiting<T> {
  value: T;
  timer: ReturnType<typeof setTimeout>;
  toastId: string;
  commit: () => Promise<unknown>;
  onDone?: () => void;
}

interface ScheduleOptions<T> {
  /** What the screen shows while it waits (e.g. the new status). */
  value: T;
  title: string;
  description?: string;
  /** Runs when the window ends. Reject to report a failure. */
  commit: () => Promise<unknown>;
  /** Runs after a successful save. */
  onDone?: () => void;
  ms?: number;
}

export function useUndoable<T = true>() {
  const waiting = useRef(new Map<string, Waiting<T>>());
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  // A save fired by leaving the page finishes after the page is gone: nothing to redraw then.
  const mounted = useRef(true);

  const settle = useCallback((key: string) => {
    waiting.current.delete(key);
    if (mounted.current) rerender();
  }, []);

  /** Save now: the window ended, or the page is being left. */
  const fire = useCallback(
    async (key: string) => {
      const w = waiting.current.get(key);
      if (!w) return;
      clearTimeout(w.timer);
      toast.dismiss(w.toastId);
      try {
        await w.commit();
        w.onDone?.();
      } catch (err) {
        // The screen goes back to what is saved, and says why (Rule 9.3).
        const { message, action } = humanizeError(err);
        toast.error(message, action);
      } finally {
        settle(key);
      }
    },
    [settle]
  );

  const cancel = useCallback(
    (key: string) => {
      const w = waiting.current.get(key);
      if (!w) return;
      clearTimeout(w.timer);
      toast.dismiss(w.toastId);
      settle(key);
    },
    [settle]
  );

  const schedule = useCallback(
    (key: string, opts: ScheduleOptions<T>) => {
      // A second action on the same thing saves the first one now: never lost.
      if (waiting.current.has(key)) void fire(key);
      const ms = opts.ms ?? UNDO_SHORT_MS;
      const toastId = toast.undo(opts.title, opts.description, () => cancel(key), ms);
      const timer = setTimeout(() => void fire(key), ms);
      waiting.current.set(key, { value: opts.value, timer, toastId, commit: opts.commit, onDone: opts.onDone });
      rerender();
    },
    [cancel, fire]
  );

  // Leaving the page ends every open window: save what is waiting.
  useEffect(() => {
    const open = waiting.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      for (const key of [...open.keys()]) void fire(key);
    };
  }, [fire]);

  return {
    schedule,
    cancel,
    /** The value waiting to be saved for `key`, or undefined. */
    valueOf: (key: string): T | undefined => waiting.current.get(key)?.value,
    isWaiting: (key: string) => waiting.current.has(key),
  };
}
