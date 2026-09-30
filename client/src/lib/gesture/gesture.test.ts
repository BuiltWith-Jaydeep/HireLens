import { describe, expect, it } from "vitest";
import { createLoopTracker } from "./loop";

/** Points on a circle of radius r, `steps` per full turn, `turns` turns. */
function circle(r: number, turns: number, steps = 24, dir = 1) {
  return Array.from({ length: Math.round(steps * turns) + 1 }, (_, i) => {
    const a = (dir * 2 * Math.PI * i) / steps;
    return [r * Math.cos(a), r * Math.sin(a)] as const;
  });
}

const opts = { inner: 24, outer: 120, maxMs: 3500 };

describe("hidden gate: drawing a loop around the logo", () => {
  it("closes after one full turn in either direction", () => {
    for (const dir of [1, -1]) {
      const t = createLoopTracker(opts);
      const states = circle(60, 1, 24, dir).map(([x, y], i) => t.push(x, y, i * 40));
      expect(states.at(-1)).toEqual({ progress: 1, closed: true });
      expect(states.slice(0, -1).every((s) => !s.closed)).toBe(true);
    }
  });

  it("reports progress while drawing", () => {
    const t = createLoopTracker(opts);
    const states = circle(60, 0.5).map(([x, y], i) => t.push(x, y, i * 40));
    expect(states.at(-1)!.progress).toBeCloseTo(0.5, 1);
  });

  it("ignores movement that leaves the ring (too close or too far)", () => {
    const near = createLoopTracker(opts);
    expect(circle(10, 1.2).map(([x, y], i) => near.push(x, y, i * 40)).some((s) => s.closed)).toBe(false);
    const far = createLoopTracker(opts);
    expect(circle(200, 1.2).map(([x, y], i) => far.push(x, y, i * 40)).some((s) => s.closed)).toBe(false);
  });

  it("a loop that takes too long starts over", () => {
    const t = createLoopTracker(opts);
    expect(circle(60, 1).map(([x, y], i) => t.push(x, y, i * 400)).some((s) => s.closed)).toBe(false);
  });

  it("wiggling back and forth never adds up to a loop", () => {
    const t = createLoopTracker(opts);
    const wiggle = Array.from({ length: 60 }, (_, i) => {
      const a = (i % 2 ? 1 : -1) * 1.2;
      return [60 * Math.cos(a), 60 * Math.sin(a)] as const;
    });
    expect(wiggle.map(([x, y], i) => t.push(x, y, i * 30)).some((s) => s.closed)).toBe(false);
  });
});
