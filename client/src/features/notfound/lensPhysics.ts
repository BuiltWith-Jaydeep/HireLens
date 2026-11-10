// The 404 page's slingshot game, as plain numbers (UI polish Phase 8).
//
// Pull the hand back, let go, and a lens flies a curved path. The three lost
// papers it touches burst into pixels. This file holds only the maths — no
// React, no DOM — so it can be tested and so the component stays small.
//
// Coordinates are pixels in the playfield, y grows downward.

export interface Vec {
  x: number;
  y: number;
}

export interface Target {
  id: string;
  /** Centre, as a share of the playfield (0-1). */
  fx: number;
  fy: number;
  hit: boolean;
}

export interface Bit extends Vec {
  vx: number;
  vy: number;
  size: number;
  /** Seconds lived. */
  age: number;
  life: number;
  /** Index into the colour list the component reads from the page's tokens. */
  tone: number;
}

/** The farthest the hand can be pulled back, in pixels. On a short window the page gives the hand less room
 *  (see `reach` in LensGame); the throw is then scaled so a full pull always throws just as far. */
export const MAX_PULL = 160;
/** The least room worth playing in. */
export const MIN_REACH = 40;
/** A pull shorter than this is a slip, not a throw. */
export const MIN_PULL = 24;
/** Launch speed of a full pull (px/s). A half pull throws at half this speed. */
export const MAX_SPEED = 1200;
/** Downward pull on the lens (px/s²): this is what bends the path. */
export const GRAVITY = 700;
/** The lens' radius and a target's radius, for the touch test. */
export const LENS_RADIUS = 20;
export const TARGET_RADIUS = 28;
/** A flight ends after this long even if the lens never leaves the screen. */
export const MAX_FLIGHT_S = 3.2;
export const BIT_COUNT = 18;
export const BIT_GRAVITY = 520;

/** The three lost papers. Clear of the middle column where the words and buttons sit. */
export const START_TARGETS: Target[] = [
  { id: "document", fx: 0.14, fy: 0.3, hit: false },
  { id: "link", fx: 0.86, fy: 0.24, hit: false },
  { id: "question", fx: 0.76, fy: 0.62, hit: false },
];

export const freshTargets = (): Target[] => START_TARGETS.map((t) => ({ ...t }));

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Keep a pull (a vector from the hand to the pointer) within reach. */
export function clampPull(pull: Vec, reach: number = MAX_PULL): Vec {
  const len = Math.hypot(pull.x, pull.y);
  if (len <= reach) return pull;
  const k = reach / len;
  return { x: pull.x * k, y: pull.y * k };
}

/** The reach the window allows: the room under the hand, within the usual limits. */
export function reachFor(roomBelow: number): number {
  return clamp(roomBelow, MIN_REACH, MAX_PULL);
}

/** Throwing is the opposite of pulling; a full pull (whatever the reach) is the top speed. */
export function launchVelocity(pull: Vec, reach: number = MAX_PULL): Vec {
  const p = clampPull(pull, reach);
  const k = MAX_SPEED / reach;
  return { x: -p.x * k, y: -p.y * k };
}

/** Keyboard aim: an angle from straight up (radians, right is positive) and a power from 0 to 1. */
export interface Aim {
  angle: number;
  power: number;
}
export const DEFAULT_AIM: Aim = { angle: 0.35, power: 0.8 };
const MAX_ANGLE = (75 * Math.PI) / 180;
const ANGLE_STEP = (5 * Math.PI) / 180;
const POWER_STEP = 0.05;

export function nudgeAim(aim: Aim, key: string): Aim {
  switch (key) {
    case "ArrowLeft":
      return { ...aim, angle: clamp(aim.angle - ANGLE_STEP, -MAX_ANGLE, MAX_ANGLE) };
    case "ArrowRight":
      return { ...aim, angle: clamp(aim.angle + ANGLE_STEP, -MAX_ANGLE, MAX_ANGLE) };
    case "ArrowUp":
      return { ...aim, power: clamp(aim.power + POWER_STEP, 0.3, 1) };
    case "ArrowDown":
      return { ...aim, power: clamp(aim.power - POWER_STEP, 0.3, 1) };
    default:
      return aim;
  }
}

/** The pull that gives this aim (pointing back from the throw). */
export function pullFromAim(aim: Aim, reach: number = MAX_PULL): Vec {
  const len = aim.power * reach;
  return { x: -Math.sin(aim.angle) * len, y: Math.cos(aim.angle) * len };
}

export interface Flight {
  pos: Vec;
  vel: Vec;
  /** Seconds in the air. */
  t: number;
}

export function startFlight(from: Vec, pull: Vec, reach: number = MAX_PULL): Flight {
  return { pos: { ...from }, vel: launchVelocity(pull, reach), t: 0 };
}

/** One step of the flight. Small steps (see `advance`) keep a fast lens from skipping a target. */
export function stepFlight(f: Flight, dt: number): Flight {
  const vy = f.vel.y + GRAVITY * dt;
  return {
    pos: { x: f.pos.x + f.vel.x * dt, y: f.pos.y + vy * dt },
    vel: { x: f.vel.x, y: vy },
    t: f.t + dt,
  };
}

export function touches(lens: Vec, target: Vec): boolean {
  return Math.hypot(lens.x - target.x, lens.y - target.y) <= LENS_RADIUS + TARGET_RADIUS;
}

export function outOfPlay(f: Flight, width: number, height: number): boolean {
  return f.t > MAX_FLIGHT_S || f.pos.y > height + 80 || f.pos.x < -80 || f.pos.x > width + 80;
}

export interface Advance {
  flight: Flight;
  /** Targets the lens touched during this frame, in order. */
  hits: string[];
  done: boolean;
}

/** Move the flight by `dt` seconds in 4 sub-steps and report which targets it touched. */
export function advance(f: Flight, dt: number, targets: Target[], width: number, height: number): Advance {
  const hits: string[] = [];
  let cur = f;
  const sub = dt / 4;
  for (let i = 0; i < 4; i++) {
    cur = stepFlight(cur, sub);
    for (const t of targets) {
      if (t.hit || hits.includes(t.id)) continue;
      if (touches(cur.pos, { x: t.fx * width, y: t.fy * height })) hits.push(t.id);
    }
  }
  return { flight: cur, hits, done: outOfPlay(cur, width, height) };
}

/** A burst of square bits. `rand` is injectable so a test can pin it. */
export function burst(at: Vec, tones: number, rand: () => number = Math.random): Bit[] {
  return Array.from({ length: BIT_COUNT }, () => {
    const a = rand() * Math.PI * 2;
    const speed = 120 + rand() * 280;
    return {
      x: at.x,
      y: at.y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 120,
      size: 4 + Math.round(rand() * 8),
      age: 0,
      life: 0.7 + rand() * 0.6,
      tone: Math.floor(rand() * tones),
    };
  });
}

export function stepBits(bits: Bit[], dt: number): Bit[] {
  return bits
    .map((b) => ({ ...b, x: b.x + b.vx * dt, y: b.y + (b.vy + BIT_GRAVITY * dt) * dt, vy: b.vy + BIT_GRAVITY * dt, age: b.age + dt }))
    .filter((b) => b.age < b.life);
}

/** "4.36" for 4.36 seconds. */
export function formatSeconds(ms: number): string {
  return (ms / 1000).toFixed(2);
}
