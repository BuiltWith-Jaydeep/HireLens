// The motion presets for the app world (docs/design.md §7, docs/rules.md Rule 23).
//
// The CSS variables in `styles/motion.css` are the source of the look; this file
// holds the same numbers for the few places JavaScript needs them — a timer that
// waits for an exit, the Kanban drop arc. Change a number in one, change the other
// (`motion.test.ts` reads motion.css and fails if they drift).
//
// Rules: an entrance eases OUT, an exit eases IN and is 20% shorter than the
// entrance, a popover starts at scale 0.95 and opens from its trigger, rows
// arrive 30 ms apart, a press is scale 0.97, a switch knob stretches 12%.
// Reduced motion: fades and colour only — `usePrefersReducedMotion()`.

import { useSyncExternalStore } from "react";

export const EASE = {
  out: "cubic-bezier(0.22, 1, 0.36, 1)", // token-ok: mirrors --ease-* in motion.css
  in: "cubic-bezier(0.55, 0, 1, 0.45)", // token-ok: mirrors --ease-* in motion.css
  inOut: "cubic-bezier(0.65, 0, 0.35, 1)", // token-ok: mirrors --ease-* in motion.css
} as const;

/** Milliseconds. `*Out` is the matching exit: entrance × 0.8. */
export const DUR = {
  fast: 150,
  fastOut: 120,
  base: 200,
  baseOut: 160,
  slow: 300,
  slowOut: 240,
  pulse: 450,
  wiggle: 450,
} as const;

export const STAGGER_ROW_MS = 30;
/** Rows past this get no extra delay. */
export const STAGGER_MAX = 10;
export const PRESS_SCALE = 0.97;
export const POP_SCALE = 0.95;
export const KNOB_STRETCH = 1.12;

/** The delay of the nth row (0-based) in a staggered list. */
export function staggerDelay(index: number): number {
  return Math.min(Math.max(index, 0), STAGGER_MAX - 1) * STAGGER_ROW_MS;
}

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** True when the person asked their system for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(QUERY).matches;
}

/** The same, live: a component re-renders when the setting changes. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
}
