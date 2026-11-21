// The success pulse: one ring (or, under reduced motion, a colour wash) on the
// thing that just succeeded — a button, a moved card, an approved row.
//
// `pulseElement(el)` adds `.hl-pulse` (styles/motion.css) and takes it away when the
// animation ends, so it can be fired again. `firePulse(id)` finds the element that
// carries `data-pulse-id="<id>"`, so a page can pulse a card it does not hold a ref
// to. Neither throws when the element is gone: a pulse is feedback, never a step.

import { DUR } from "./motion";
import { playCue } from "./sound";

const CLASS = "hl-pulse";

export function pulseElement(el: Element | null | undefined, color?: string): void {
  if (!el || !el.isConnected) return;
  const node = el as HTMLElement;
  node.classList.remove(CLASS);
  // Restart the animation if it is already running.
  void node.offsetWidth;
  if (color) node.style.setProperty("--pulse-color", color);
  node.classList.add(CLASS);
  const done = () => {
    node.classList.remove(CLASS);
    if (color) node.style.removeProperty("--pulse-color");
    node.removeEventListener("animationend", done);
  };
  node.addEventListener("animationend", done);
  // Where no animation event ever comes (a test, a hidden tab), do not leave the class behind.
  window.setTimeout(done, DUR.pulse + 100);
}

/** Pulse the element marked `data-pulse-id="<id>"`, after `delayMs` (e.g. once a card has landed). */
export function firePulse(id: string, delayMs = 0, color?: string): void {
  const run = () => pulseElement(document.querySelector(`[data-pulse-id="${id.replace(/["\\]/g, "\\$&")}"]`), color);
  if (delayMs > 0) window.setTimeout(run, delayMs);
  else requestAnimationFrame(run);
}

// ---------------------------------------------------------------------------
// Outcome signal. Every action that finishes tells the person with a toast
// (rules.md Rule 9.3), so the toast is the one place that knows whether it worked.
// `toast.success` / `toast.error` call `signalOutcome`; a Button that was loading
// listens, and pulses if the latest outcome after it started loading was a success.
// ---------------------------------------------------------------------------

type Outcome = "success" | "error";
const last = { success: 0, error: 0 };
const listeners = new Set<(kind: Outcome) => void>();
let tick = 0;

export function signalOutcome(kind: Outcome): void {
  // A strictly increasing stamp, so "after it started" is exact even inside one millisecond.
  last[kind] = ++tick;
  listeners.forEach((fn) => fn(kind));
  // The outcome is also heard: every toast.success / toast.error in the app, one place.
  playCue(kind);
}

/** The stamp to remember when a request starts. */
export function outcomeMark(): number {
  return tick;
}

/**
 * Calls `onSuccess` if the latest outcome since `mark` is a success — now, or within
 * `windowMs` if none has come yet. Returns a stop function.
 */
export function whenSucceededSince(mark: number, onSuccess: () => void, windowMs = 600): () => void {
  const decide = (): boolean | undefined => {
    const s = last.success > mark ? last.success : 0;
    const e = last.error > mark ? last.error : 0;
    if (!s && !e) return undefined;
    return s > e;
  };
  const now = decide();
  if (now !== undefined) {
    if (now) onSuccess();
    return () => {};
  }
  let timer = 0;
  const stop = () => {
    window.clearTimeout(timer);
    listeners.delete(listener);
  };
  const listener = () => {
    const d = decide();
    if (d === undefined) return;
    stop();
    if (d) onSuccess();
  };
  listeners.add(listener);
  timer = window.setTimeout(stop, windowMs);
  return stop;
}
