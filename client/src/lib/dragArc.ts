// The Kanban drop: the card follows a curve into its column instead of a straight line
// (docs/ui-polish-plan.md §5 `arc`). It plugs into dnd-kit's own `dropAnimation`, so what
// the drop DOES — which column, the confirm, the optimistic move, the Undo — is untouched;
// only the path of the card that is already on its way changes.
//
// The path is a quadratic curve from where the card was let go to where it lands, bowed
// upward by a quarter of the distance (24–80 px). Reduced motion: no animation at all.

import type { DropAnimation, DropAnimationFunction } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { DUR, EASE } from "./motion";

interface Point {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
}

const STEPS = 8;

/** Points along the arc, for `t` from 0 to 1. */
export function arcPoints(from: Point, to: Point, steps = STEPS): Point[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lift = Math.min(80, Math.max(24, Math.hypot(dx, dy) * 0.25));
  // A control point halfway along, pulled upward: the curve bows up, then settles down.
  const cx = from.x + dx / 2;
  const cy = from.y + dy / 2 - lift;
  const out: Point[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    out.push({
      x: u * u * from.x + 2 * u * t * cx + t * t * to.x,
      y: u * u * from.y + 2 * u * t * cy + t * t * to.y,
      scaleX: from.scaleX + (to.scaleX - from.scaleX) * t,
      scaleY: from.scaleY + (to.scaleY - from.scaleY) * t,
    });
  }
  return out;
}

// dnd-kit merges this with its defaults (the original card stays hidden while the copy flies).
export const ARC_DROP_ANIMATION: Exclude<DropAnimation, DropAnimationFunction> = {
  duration: DUR.slow,
  easing: EASE.inOut,
  keyframes: ({ transform }) =>
    arcPoints(transform.initial, transform.final).map((p) => ({ transform: CSS.Transform.toString(p) })),
};
