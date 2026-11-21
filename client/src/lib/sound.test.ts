// The sound engine's promises (docs/ui-sound-wiring-map.md):
// it is silent when muted, it plays one cue at a time, it defaults to off under
// reduced motion, and — above all — it can never throw into a click handler.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { isSoundOn, playCue, resetSoundForTests, setSoundOn, setVolume } from "./sound";

/** A stand-in for Web Audio that counts the voices a cue asks for. */
function fakeAudio() {
  const made = { oscillators: 0, buffers: 0 };
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });
  const node = () => ({ connect: vi.fn(function (this: unknown, next: unknown) { return next; }) });

  class FakeContext {
    state = "running";
    currentTime = 0;
    sampleRate = 48_000;
    destination = node();
    createGain() {
      return { ...node(), gain: param() };
    }
    createBiquadFilter() {
      return { ...node(), type: "lowpass", frequency: param(), Q: param() };
    }
    createOscillator() {
      made.oscillators++;
      return { ...node(), type: "sine", frequency: param(), start: vi.fn(), stop: vi.fn() };
    }
    createBuffer() {
      made.buffers++;
      return { getChannelData: () => new Float32Array(16) };
    }
    createBufferSource() {
      return { ...node(), buffer: null, start: vi.fn(), stop: vi.fn() };
    }
    resume() {
      return Promise.resolve();
    }
    close() {
      return Promise.resolve();
    }
  }

  const held: { ctx: FakeContext | null } = { ctx: null };
  class Spy extends FakeContext {
    constructor() {
      super();
      held.ctx = this;
    }
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (window as any).AudioContext = Spy as any;
  return { made, held };
}

function setReducedMotion(reduce: boolean) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (window as any).matchMedia = (query: string) => ({
    matches: reduce && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
}

beforeEach(() => {
  window.localStorage.clear();
  setReducedMotion(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delete (window as any).AudioContext;
  resetSoundForTests();
});

describe("sound", () => {
  it("is on by default, and off by default under reduced motion", () => {
    expect(isSoundOn()).toBe(true);

    setReducedMotion(true);
    resetSoundForTests();
    expect(isSoundOn()).toBe(false);
  });

  it("plays nothing while it is muted", () => {
    const { made } = fakeAudio();
    setSoundOn(false);
    playCue("success");
    expect(made.oscillators).toBe(0);
  });

  it("plays a cue once it is on", () => {
    const { made } = fakeAudio();
    setSoundOn(true);
    playCue("success");
    expect(made.oscillators).toBeGreaterThan(0);
  });

  it("plays one cue at a time: a second within 50 ms is dropped", () => {
    const { made, held } = fakeAudio();
    setSoundOn(true);

    playCue("press");
    const afterFirst = made.oscillators;
    expect(afterFirst).toBeGreaterThan(0);

    // A click that also raises a toast: the toast must not stack on the press.
    playCue("success");
    expect(made.oscillators).toBe(afterFirst);

    // Once the gate has passed, the next cue is heard.
    held.ctx!.currentTime = 1;
    playCue("success");
    expect(made.oscillators).toBeGreaterThan(afterFirst);
  });

  it("is silent while the tab is in the background", () => {
    const { made } = fakeAudio();
    setSoundOn(true);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    playCue("notify");
    expect(made.oscillators).toBe(0);
    hidden.mockRestore();
  });

  it("remembers the choice, and tells the UI about it", () => {
    setSoundOn(false);
    expect(window.localStorage.getItem("hl-sound")).toBe("off");
    resetSoundForTests();
    expect(isSoundOn()).toBe(false);

    setSoundOn(true);
    expect(window.localStorage.getItem("hl-sound")).toBe("on");
  });

  it("never throws, whatever the browser does", () => {
    setSoundOn(true);
    // No Web Audio at all (the jsdom default, and old browsers).
    expect(() => playCue("success")).not.toThrow();

    // A constructor that blows up (a blocked or exhausted audio context).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).AudioContext = function Broken() {
      throw new Error("no audio for you");
    } as unknown as typeof AudioContext;
    resetSoundForTests();
    setSoundOn(true);
    expect(() => playCue("error")).not.toThrow();

    // A cue name that does not exist (a typo at a call site must not break the click).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(() => playCue("nope" as any)).not.toThrow();
  });

  it("keeps the volume inside its range", () => {
    setVolume(999);
    expect(Number(window.localStorage.getItem("hl-sound-volume"))).toBeLessThanOrEqual(0.6);
    setVolume(-1);
    expect(Number(window.localStorage.getItem("hl-sound-volume"))).toBeGreaterThanOrEqual(0);
  });
});
