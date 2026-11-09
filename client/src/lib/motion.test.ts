/// <reference types="node" />
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DUR, EASE, KNOB_STRETCH, POP_SCALE, PRESS_SCALE, STAGGER_MAX, STAGGER_ROW_MS, staggerDelay } from "./motion";

// styles/motion.css is the source of the look; motion.ts mirrors it. Fail if they drift.
const css = readFileSync(resolve(process.cwd(), "src/styles/motion.css"), "utf8");
const token = (name: string) =>
  css
    .match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]
    .replace(/\/\*.*?\*\//g, "")
    .trim();
const ms = (name: string) => Number.parseInt(token(name) ?? "", 10);

describe("motion presets", () => {
  it("mirror the CSS variables", () => {
    expect(token("--ease-out")).toBe(EASE.out);
    expect(token("--ease-in")).toBe(EASE.in);
    expect(token("--ease-in-out")).toBe(EASE.inOut);
    expect(ms("--dur-fast")).toBe(DUR.fast);
    expect(ms("--dur-fast-out")).toBe(DUR.fastOut);
    expect(ms("--dur-base")).toBe(DUR.base);
    expect(ms("--dur-base-out")).toBe(DUR.baseOut);
    expect(ms("--dur-slow")).toBe(DUR.slow);
    expect(ms("--dur-slow-out")).toBe(DUR.slowOut);
    expect(ms("--dur-pulse")).toBe(DUR.pulse);
    expect(ms("--dur-wiggle")).toBe(DUR.wiggle);
    expect(ms("--stagger-row")).toBe(STAGGER_ROW_MS);
    expect(Number(token("--press-scale"))).toBe(PRESS_SCALE);
    expect(Number(token("--pop-scale"))).toBe(POP_SCALE);
    expect(Number(token("--knob-stretch"))).toBe(KNOB_STRETCH);
  });

  it("keeps every exit 20% shorter than its entrance", () => {
    expect(DUR.fastOut).toBe(DUR.fast * 0.8);
    expect(DUR.baseOut).toBe(DUR.base * 0.8);
    expect(DUR.slowOut).toBe(DUR.slow * 0.8);
  });

  it("keeps dropdowns and popovers inside 150-250 ms", () => {
    for (const d of [DUR.fast, DUR.base, DUR.baseOut]) {
      expect(d).toBeGreaterThanOrEqual(120);
      expect(d).toBeLessThanOrEqual(250);
    }
    // entrances of dropdowns / popovers / tooltips
    expect(DUR.base).toBeGreaterThanOrEqual(150);
    expect(DUR.base).toBeLessThanOrEqual(250);
  });

  it("staggers rows 30 ms apart and stops adding delay after the tenth", () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(1)).toBe(30);
    expect(staggerDelay(STAGGER_MAX - 1)).toBe(270);
    expect(staggerDelay(50)).toBe(270);
    expect(staggerDelay(-3)).toBe(0);
  });

  it("starts popovers at 0.95, presses at 0.97 and stretches knobs 12%", () => {
    expect(POP_SCALE).toBe(0.95);
    expect(PRESS_SCALE).toBe(0.97);
    expect(KNOB_STRETCH).toBe(1.12);
  });
});

describe("reduced motion in motion.css", () => {
  const reduced = css.slice(css.lastIndexOf("@media (prefers-reduced-motion: reduce)"));

  it("only lets colour and opacity transition", () => {
    expect(reduced).toMatch(/transition-property:[^;]*opacity/);
    expect(reduced).not.toMatch(/transition-property:[^;]*transform/);
  });

  it("turns every transform entrance into a fade and drops stagger, wiggle and the press scale", () => {
    expect(reduced).toMatch(/animation-name:\s*hl-fade-in/);
    expect(reduced).toMatch(/animation-name:\s*hl-fade-out/);
    expect(reduced).toMatch(/hl-stagger[^}]*animation:\s*none/s);
    expect(reduced).toMatch(/\.hl-wiggle\s*\{\s*animation:\s*none/);
    expect(reduced).toMatch(/hl-press:active[^}]*transform:\s*none/s);
  });
});
