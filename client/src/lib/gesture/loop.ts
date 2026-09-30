// "Did the pointer just draw a circle around this point?" — pure, unit-tested
// (gesture.test.ts). Powers the hidden super-admin gate: tracing a full loop
// around the HireLens lens logo.
//
// The pointer must stay inside a ring (between `inner` and `outer` px from
// the centre) and sweep a full turn in one direction within `maxMs`.
// Leaving the ring, reversing a lot, or pausing too long starts over — so
// ordinary mouse movement across the logo never opens anything.

export interface LoopOptions {
  inner: number;
  outer: number;
  /** A loop must close within this time. */
  maxMs: number;
  /** How much of a full turn counts as closed (1 = 360°). */
  turns?: number;
}

export interface LoopState {
  /** 0..1 — how much of the loop is drawn (for the glowing trail). */
  progress: number;
  closed: boolean;
}

export function createLoopTracker({ inner, outer, maxMs, turns = 1 }: LoopOptions) {
  let swept = 0;
  let lastAngle: number | null = null;
  let startedAt = 0;
  const target = 2 * Math.PI * turns;

  const reset = () => {
    swept = 0;
    lastAngle = null;
    startedAt = 0;
  };

  /** Feed one pointer position relative to the centre. */
  function push(dx: number, dy: number, at: number): LoopState {
    const r = Math.hypot(dx, dy);
    if (r < inner || r > outer) {
      reset();
      return { progress: 0, closed: false };
    }
    const angle = Math.atan2(dy, dx);
    if (lastAngle === null || at - startedAt > maxMs) {
      swept = 0;
      lastAngle = angle;
      startedAt = at;
      return { progress: 0, closed: false };
    }
    let delta = angle - lastAngle;
    if (delta > Math.PI) delta -= 2 * Math.PI;
    if (delta < -Math.PI) delta += 2 * Math.PI;
    lastAngle = angle;
    // Direction is set by the first real movement; a big reversal restarts.
    if (swept !== 0 && Math.sign(delta) !== Math.sign(swept) && Math.abs(delta) > 0.35) {
      swept = delta;
      startedAt = at;
      return { progress: 0, closed: false };
    }
    swept += delta;
    // A hair of tolerance: summing many small angles rarely lands on
    // exactly 2π in floating point.
    const progress = Math.min(1, Math.abs(swept) / target + 1e-9);
    if (progress >= 1) {
      reset();
      return { progress: 1, closed: true };
    }
    return { progress, closed: false };
  }

  return { push, reset };
}
