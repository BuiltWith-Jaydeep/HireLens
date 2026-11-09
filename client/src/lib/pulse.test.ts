import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { firePulse, outcomeMark, pulseElement, signalOutcome, whenSucceededSince } from "./pulse";

describe("pulseElement", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("adds the pulse class and takes it away again", () => {
    const el = document.createElement("div");
    document.body.append(el);
    pulseElement(el);
    expect(el.classList.contains("hl-pulse")).toBe(true);
    vi.advanceTimersByTime(600);
    expect(el.classList.contains("hl-pulse")).toBe(false);
  });

  it("sets and clears its colour", () => {
    const el = document.createElement("div");
    document.body.append(el);
    pulseElement(el, "var(--danger)");
    expect(el.style.getPropertyValue("--pulse-color")).toBe("var(--danger)");
    el.dispatchEvent(new Event("animationend"));
    expect(el.style.getPropertyValue("--pulse-color")).toBe("");
  });

  it("does nothing for a missing or detached element", () => {
    expect(() => pulseElement(null)).not.toThrow();
    expect(() => pulseElement(document.createElement("div"))).not.toThrow();
  });

  it("firePulse finds the element by its data-pulse-id", () => {
    const el = document.createElement("div");
    el.setAttribute("data-pulse-id", "app:42");
    document.body.append(el);
    firePulse("app:42", 100);
    expect(el.classList.contains("hl-pulse")).toBe(false);
    vi.advanceTimersByTime(120);
    expect(el.classList.contains("hl-pulse")).toBe(true);
  });
});

describe("whenSucceededSince", () => {
  afterEach(() => vi.useRealTimers());

  it("fires when a success already came after the mark", () => {
    const mark = outcomeMark();
    signalOutcome("success");
    const fn = vi.fn();
    whenSucceededSince(mark, fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("does not fire when the latest outcome is an error", () => {
    const mark = outcomeMark();
    signalOutcome("success");
    signalOutcome("error");
    const fn = vi.fn();
    whenSucceededSince(mark, fn);
    expect(fn).not.toHaveBeenCalled();
  });

  it("ignores outcomes from before the mark", () => {
    vi.useFakeTimers();
    signalOutcome("success");
    const mark = outcomeMark();
    const fn = vi.fn();
    whenSucceededSince(mark, fn);
    vi.advanceTimersByTime(700);
    expect(fn).not.toHaveBeenCalled();
  });

  it("waits a moment for a success that comes just after", () => {
    vi.useFakeTimers();
    const mark = outcomeMark();
    const fn = vi.fn();
    whenSucceededSince(mark, fn);
    expect(fn).not.toHaveBeenCalled();
    signalOutcome("success");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("gives up after the window", () => {
    vi.useFakeTimers();
    const mark = outcomeMark();
    const fn = vi.fn();
    whenSucceededSince(mark, fn, 300);
    vi.advanceTimersByTime(400);
    signalOutcome("success");
    expect(fn).not.toHaveBeenCalled();
  });
});
