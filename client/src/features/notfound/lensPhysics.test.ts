import { describe, expect, it } from "vitest";
import {
  BIT_COUNT,
  DEFAULT_AIM,
  MAX_PULL,
  advance,
  burst,
  clampPull,
  formatSeconds,
  freshTargets,
  launchVelocity,
  MAX_SPEED,
  MIN_REACH,
  reachFor,
  nudgeAim,
  pullFromAim,
  startFlight,
  stepBits,
  touches,
} from "./lensPhysics";

describe("lens game maths", () => {
  it("throws the opposite way to the pull and never past the reach", () => {
    expect(launchVelocity({ x: 0, y: 100 }).y).toBeLessThan(0);
    expect(launchVelocity({ x: -50, y: 0 }).x).toBeGreaterThan(0);
    const far = clampPull({ x: 0, y: 5000 });
    expect(Math.hypot(far.x, far.y)).toBeCloseTo(MAX_PULL);
  });

  it("a full pull throws just as hard whatever room the window gives", () => {
    expect(reachFor(30)).toBe(MIN_REACH);
    expect(reachFor(5000)).toBe(MAX_PULL);
    for (const reach of [80, 120, MAX_PULL]) {
      const v = launchVelocity({ x: 0, y: reach }, reach);
      expect(Math.hypot(v.x, v.y)).toBeCloseTo(MAX_SPEED);
    }
    // half the reach is half the speed
    expect(Math.abs(launchVelocity({ x: 0, y: 60 }, 120).y)).toBeCloseTo(MAX_SPEED / 2);
  });

  it("keyboard aim stays in range and makes a pull that throws upward", () => {
    let aim = DEFAULT_AIM;
    for (let i = 0; i < 50; i++) aim = nudgeAim(aim, "ArrowRight");
    expect(aim.angle).toBeLessThanOrEqual((75 * Math.PI) / 180);
    for (let i = 0; i < 50; i++) aim = nudgeAim(aim, "ArrowUp");
    expect(aim.power).toBe(1);
    expect(nudgeAim(aim, "a")).toEqual(aim);
    expect(launchVelocity(pullFromAim(DEFAULT_AIM)).y).toBeLessThan(0);
  });

  it("a flight bends down and reports a target it touches once", () => {
    const targets = freshTargets();
    const w = 1000;
    const h = 800;
    const t = targets[0];
    // Aim a flight straight at the first target's centre from a point just left of it.
    const f = startFlight({ x: t.fx * w - 30, y: t.fy * h }, { x: 0, y: 0 });
    const step = advance({ ...f, vel: { x: 200, y: 0 } }, 1 / 60, targets, w, h);
    expect(step.hits).toEqual(["document"]);
    expect(step.flight.vel.y).toBeGreaterThan(0);
    expect(touches({ x: 0, y: 0 }, { x: 500, y: 500 })).toBe(false);
  });

  it("a flight that leaves the screen is done", () => {
    const f = startFlight({ x: 500, y: 700 }, { x: 0, y: -10 });
    let cur = f;
    let done = false;
    for (let i = 0; i < 400 && !done; i++) {
      const s = advance(cur, 1 / 60, [], 1000, 800);
      cur = s.flight;
      done = s.done;
    }
    expect(done).toBe(true);
  });

  it("a burst makes the bits and they all die", () => {
    let bits = burst({ x: 10, y: 10 }, 4, () => 0.5);
    expect(bits).toHaveLength(BIT_COUNT);
    for (let i = 0; i < 200; i++) bits = stepBits(bits, 1 / 30);
    expect(bits).toHaveLength(0);
  });

  it("formats the time to two decimals", () => {
    expect(formatSeconds(4360)).toBe("4.36");
  });
});
