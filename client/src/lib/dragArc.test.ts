import { describe, expect, it } from "vitest";
import { ARC_DROP_ANIMATION, arcPoints } from "./dragArc";
import { DUR, EASE } from "./motion";

const p = (x: number, y: number) => ({ x, y, scaleX: 1, scaleY: 1 });

describe("arcPoints", () => {
  it("starts and ends exactly where the drop does", () => {
    const pts = arcPoints(p(10, 20), p(310, 220));
    expect(pts[0]).toMatchObject({ x: 10, y: 20 });
    expect(pts[pts.length - 1]).toMatchObject({ x: 310, y: 220 });
  });

  it("bows upward: the middle is above the straight line", () => {
    const pts = arcPoints(p(0, 0), p(400, 0));
    expect(pts[Math.floor(pts.length / 2)].y).toBeLessThan(0);
  });

  it("lifts at least 24 px for a short hop and at most 80 for a long one", () => {
    // the curve's peak is half the control point's lift
    expect(arcPoints(p(0, 0), p(10, 0), 2)[1].y).toBeLessThanOrEqual(-12);
    expect(arcPoints(p(0, 0), p(4000, 0), 2)[1].y).toBeGreaterThanOrEqual(-40);
  });

  it("blends the scale", () => {
    const pts = arcPoints({ x: 0, y: 0, scaleX: 1.2, scaleY: 1.2 }, p(100, 0), 4);
    expect(pts[0].scaleX).toBe(1.2);
    expect(pts[4].scaleX).toBe(1);
  });
});

describe("ARC_DROP_ANIMATION", () => {
  it("uses the slow duration and the on-screen easing", () => {
    expect(ARC_DROP_ANIMATION.duration).toBe(DUR.slow);
    expect(ARC_DROP_ANIMATION.easing).toBe(EASE.inOut);
  });
});
