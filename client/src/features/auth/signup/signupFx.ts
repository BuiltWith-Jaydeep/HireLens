// The camera shutter and the "card is taken" flight that end a company-side signup
// (design-spec.md section 4). Plain DOM + one canvas: it runs once per signup, so it is
// not worth a component. Under reduced motion, and in tests, nothing moves and nothing waits.

import { useCallback, useEffect, useRef } from "react";

/** True when motion should be skipped: the person asked for less, or this is a test run. */
export function fxReduced(): boolean {
  if (import.meta.env.MODE === "test") return true;
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export const fxWait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, fxReduced() ? 0 : ms));

/** A wait that gives up when the person leaves the page: `await later(ms)` throws STOP then. */
export const STOP = Symbol("stop");
export function useLater(): (ms: number) => Promise<void> {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return useCallback(
    (ms: number) =>
      fxWait(ms).then(() => {
        if (!alive.current) throw STOP;
      }),
    []
  );
}

const SHUTTER_BLADES = 7;

/** A 7-blade iris closes on (cx, cy) in 300 ms, a white flash, then opens in 420 ms. `host` must sit inside `.hl-night`. */
export async function shutter(host: HTMLElement, cx: number, cy: number): Promise<void> {
  if (fxReduced()) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const box = document.createElement("div");
  box.className = "hl-iris";
  const canvas = document.createElement("canvas");
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const flash = document.createElement("div");
  flash.className = "hl-flash";
  const g = canvas.getContext("2d");
  if (!g) return;
  box.appendChild(canvas);
  host.appendChild(box);
  host.appendChild(flash);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);

  const radius = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)) + 40;
  const big = radius * 3;
  const edge = getComputedStyle(host).getPropertyValue("--sg-iris-edge").trim() || "transparent";
  const blade = (k: number) => {
    const shade = 10 + (k % 3) * 5;
    return `rgb(${shade}, ${shade + 3}, ${shade + 10})`; // token-ok: the iris blades are drawn artwork on a canvas
  };

  function paint(r: number, rot: number) {
    if (!g) return;
    g.clearRect(0, 0, w, h);
    for (let k = 0; k < SHUTTER_BLADES; k++) {
      const a = rot + (k * Math.PI * 2) / SHUTTER_BLADES;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      const vx = -uy;
      const vy = ux;
      const px = cx + ux * r;
      const py = cy + uy * r;
      g.fillStyle = blade(k);
      g.beginPath();
      g.moveTo(px - vx * big, py - vy * big);
      g.lineTo(px + vx * big, py + vy * big);
      g.lineTo(px + vx * big + ux * big, py + vy * big + uy * big);
      g.lineTo(px - vx * big + ux * big, py - vy * big + uy * big);
      g.closePath();
      g.fill();
      const s = r * Math.tan(Math.PI / SHUTTER_BLADES);
      g.strokeStyle = edge;
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(px - vx * s, py - vy * s);
      g.lineTo(px + vx * big, py + vy * big);
      g.stroke();
    }
  }

  const tween = (from: number, to: number, ms: number, ease: (k: number) => number, rot0: number, rot1: number) =>
    new Promise<void>((resolve) => {
      const t0 = performance.now();
      const frame = (now: number) => {
        const k = Math.min(1, (now - t0) / ms);
        const e = ease(k);
        paint(from + (to - from) * e, rot0 + (rot1 - rot0) * e);
        if (k < 1) requestAnimationFrame(frame);
        else resolve();
      };
      requestAnimationFrame(frame);
    });

  await tween(radius, 0, 300, (k) => k * k * k, 0, 0.7);
  flash.classList.add("is-on");
  await fxWait(70);
  await tween(0, radius, 420, (k) => 1 - Math.pow(1 - k, 3), 0.7, 1.4);
  box.remove();
  window.setTimeout(() => flash.remove(), 450);
}

/** The card shrinks away toward a point on the screen (whoever approves it). */
export async function flyTo(node: HTMLElement, toX: number, toY: number): Promise<void> {
  if (fxReduced() || typeof node.animate !== "function") {
    node.style.opacity = "0";
    return;
  }
  const r = node.getBoundingClientRect();
  const dx = toX - (r.left + r.width / 2);
  const dy = toY - (r.top + r.height / 2);
  const run = node.animate(
    [
      { transform: "translate(0,0) scale(1) rotate(0deg)", opacity: 1, filter: "blur(0px)" },
      { transform: `translate(${dx * 0.15}px,${dy * 0.15 - 30}px) scale(0.92) rotate(-2deg)`, opacity: 1, offset: 0.25 },
      { transform: `translate(${dx}px,${dy}px) scale(0.12) rotate(-10deg)`, opacity: 0, filter: "blur(2px)" },
    ],
    { duration: 820, easing: "cubic-bezier(0.55,0,0.25,1)", fill: "forwards" } // token-ok: a one-off flight path
  );
  await run.finished.catch(() => undefined);
}

/** Shutter on the card → "taken" pulse → it flies to the approver. */
export async function capture(host: HTMLElement, card: HTMLElement, target: () => { x: number; y: number } | null): Promise<void> {
  const r = card.getBoundingClientRect();
  await shutter(host, r.left + r.width / 2, r.top + r.height / 2);
  card.classList.add("is-captured");
  await fxWait(520);
  const to = target();
  if (to) await flyTo(card, to.x, to.y);
}

/** Puts a card back after a flight (a retry, or a signup that was refused). */
export function landBack(node: HTMLElement): void {
  node.getAnimations?.().forEach((a) => a.cancel());
  node.style.opacity = "";
  node.classList.remove("is-captured");
}
