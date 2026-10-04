// What a page tells the command palette (phases.md B13a).
//
//   usePageActions   the page's own actions ("Edit this job", "Mark all read"…)
//                    — listed in the palette only while the page is on screen,
//                    and run by the page's own handler, so a confirm or an
//                    Undo the page gives is never skipped.
//   useUnsavedWork   the page holds typed work that isn't saved: the palette
//                    asks "Discard?" before it leaves the page.

import { useEffect, useId, type ReactNode } from "react";
import { useUiStore } from "../stores/uiStore";
import { useLatest } from "./useLatest";

export interface PageActionInput {
  id: string;
  label: string;
  icon?: ReactNode;
  /** Extra words the palette's search should find this action by. */
  keywords?: string;
  run: () => void;
}

export function usePageActions(actions: PageActionInput[]): void {
  const owner = useId();
  const setPageActions = useUiStore((s) => s.setPageActions);
  const latest = useLatest(actions);
  // Re-register only when what is LISTED changes; `run` is read when chosen.
  const listed = actions.map((a) => `${a.id}:${a.label}`).join("|");

  useEffect(() => {
    setPageActions(
      owner,
      latest.current.map((a, i) => ({
        id: a.id,
        label: a.label,
        icon: a.icon,
        keywords: a.keywords,
        run: () => latest.current[i]?.run(),
      }))
    );
    return () => setPageActions(owner, []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, listed, setPageActions]);
}

export function useUnsavedWork(dirty: boolean): void {
  const setUnsavedWork = useUiStore((s) => s.setUnsavedWork);
  useEffect(() => {
    setUnsavedWork(dirty);
    return () => setUnsavedWork(false);
  }, [dirty, setUnsavedWork]);
}
