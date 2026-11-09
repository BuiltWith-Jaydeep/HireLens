// Smart skeleton timing (ui-polish-plan Phase 3, rules.md Rule 10).
//
// A load under ~200 ms shows no skeleton at all (it would only flicker); once a
// skeleton has become visible it stays at least ~400 ms (no flash either).
//   "off"     nothing is loading: show the content
//   "reserve" loading, skeleton in the layout but still invisible (keeps the space)
//   "show"    loading, skeleton visible
//   "hold"    data is ready but the skeleton has not been visible long enough yet

import { useEffect, useRef, useState } from "react";

export type LoadingPhase = "off" | "reserve" | "show" | "hold";

export const SKELETON_DELAY_MS = 200;
export const SKELETON_MIN_MS = 400;

export function useDelayedLoading(
  waiting: boolean,
  delay = SKELETON_DELAY_MS,
  min = SKELETON_MIN_MS
): LoadingPhase {
  const [shown, setShown] = useState(false);
  const shownAt = useRef(0);

  useEffect(() => {
    if (waiting) {
      if (shown) return;
      const t = setTimeout(() => {
        shownAt.current = Date.now();
        setShown(true);
      }, delay);
      return () => clearTimeout(t);
    }
    if (!shown) return;
    const left = min - (Date.now() - shownAt.current);
    if (left <= 0) {
      setShown(false);
      return;
    }
    const t = setTimeout(() => setShown(false), left);
    return () => clearTimeout(t);
  }, [waiting, shown, delay, min]);

  if (waiting) return shown ? "show" : "reserve";
  return shown ? "hold" : "off";
}
