// The app's sound language (docs/ui-sound-proposal.md, docs/ui-sound-wiring-map.md).
//
// Every cue is synthesised with the Web Audio API — no audio files, no network, no
// dependency. The character is "warm & tonal": soft sine and triangle voices in a
// D major pentatonic, low-passed at 5 kHz so nothing is ever shrill.
//
// THE ONE RULE: `playCue` can never throw and never blocks. Call sites are
// fire-and-forget and are always added BESIDE existing logic, never in place of it.
// Everything below is wrapped so a missing AudioContext, a blocked autoplay policy
// or a browser quirk can never stop a click from doing its job.

import { useSyncExternalStore } from "react";
import { prefersReducedMotion } from "./motion";

export type Cue =
  // Tier 1 — micro
  | "tap"
  | "press"
  | "toggleOn"
  | "toggleOff"
  | "check"
  | "uncheck"
  | "select"
  | "navigate"
  // Tier 2 — transitions
  | "open"
  | "close"
  | "expand"
  | "collapse"
  | "dragLift"
  | "drop"
  | "invalidDrop"
  // Tier 3 — outcomes
  | "success"
  | "error"
  | "warning"
  | "info"
  | "undo"
  | "remove"
  | "blocked"
  // Tier 4 — moments
  | "notify"
  | "submitted"
  | "celebrate"
  | "aiDone";

const STORE_KEY = "hl-sound";
const VOLUME_KEY = "hl-sound-volume";
/** Two cues closer together than this are one event: only the first is heard. */
const GATE_S = 0.05;
const DEFAULT_VOLUME = 0.3;
export const MAX_VOLUME = 0.6;

/** D major pentatonic, the warm end of it. */
const N = {
  G4: 392.0,
  A4: 440.0,
  B4: 493.88,
  D5: 587.33,
  E5: 659.25,
  Fs5: 739.99,
  G5: 783.99,
  A5: 880.0,
  B5: 987.77,
  D6: 1174.66,
  E6: 1318.51,
  Fs6: 1479.98,
};

// ---------------------------------------------------------------------------
// On/off, remembered on the device (guests included). No server, no migration.
// ---------------------------------------------------------------------------

function readStored(): boolean {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw === "on") return true;
    if (raw === "off") return false;
  } catch {
    // Private mode, blocked storage: fall through to the default.
  }
  // Never chosen: on, unless the person asked their system for less motion.
  return !prefersReducedMotion();
}

function readVolume(): number {
  try {
    const raw = Number(window.localStorage.getItem(VOLUME_KEY));
    if (Number.isFinite(raw) && raw > 0 && raw <= MAX_VOLUME) return raw;
  } catch {
    // ignore
  }
  return DEFAULT_VOLUME;
}

let on = typeof window === "undefined" ? false : readStored();
let volume = typeof window === "undefined" ? DEFAULT_VOLUME : readVolume();
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // A broken subscriber must not stop the others.
    }
  });
}

export function isSoundOn(): boolean {
  return on;
}

export function setSoundOn(next: boolean): void {
  if (on === next) return;
  on = next;
  try {
    window.localStorage.setItem(STORE_KEY, next ? "on" : "off");
  } catch {
    // The choice still holds for this page.
  }
  if (!next) stop();
  notify();
}

export function getVolume(): number {
  return volume;
}

export function setVolume(next: number): void {
  volume = Math.min(MAX_VOLUME, Math.max(0, next));
  try {
    window.localStorage.setItem(VOLUME_KEY, String(volume));
  } catch {
    // ignore
  }
  if (master && ctx) master.gain.setValueAtTime(volume, ctx.currentTime);
  notify();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Live `isSoundOn()` for the UI controls. */
export function useSoundOn(): boolean {
  return useSyncExternalStore(subscribe, isSoundOn, () => false);
}

/** Live `getVolume()` for the volume slider. */
export function useSoundVolume(): number {
  return useSyncExternalStore(subscribe, getVolume, () => DEFAULT_VOLUME);
}

// ---------------------------------------------------------------------------
// The audio graph. Built on the first cue that is actually heard, never before:
// a context made before a user gesture starts suspended and wastes nothing.
// ---------------------------------------------------------------------------

type AudioContextCtor = typeof AudioContext;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let warmth: BiquadFilterNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let lastAt = -1;

function stop() {
  const c = ctx;
  ctx = null;
  master = null;
  warmth = null;
  noiseBuf = null;
  lastAt = -1;
  if (!c) return;
  // Let whatever is ringing finish, then release the hardware.
  window.setTimeout(() => void c.close().catch(() => {}), 1500);
}

function ensure(): AudioContext | null {
  if (ctx) {
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    return ctx;
  }
  const AC: AudioContextCtor | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = volume;
  // The "warm" of warm & tonal: nothing above ~5 kHz ever reaches the ear.
  warmth = ctx.createBiquadFilter();
  warmth.type = "lowpass";
  warmth.frequency.value = 5200;
  warmth.Q.value = 0.7;
  warmth.connect(master).connect(ctx.destination);
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx;
}

// --- voices ----------------------------------------------------------------

function tone(
  freq: number,
  at: number,
  dur: number,
  peak: number,
  type: OscillatorType = "sine",
  endFreq?: number
) {
  if (!ctx || !warmth) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, at + dur * 0.8);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + Math.min(0.012, dur * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(warmth);
  o.start(at);
  o.stop(at + dur + 0.03);
}

/** A struck-bell timbre: the note, an inharmonic partial that dies first, and an octave below. */
function bell(freq: number, at: number, dur: number, peak: number) {
  tone(freq, at, dur, peak);
  tone(freq * 2.76, at, dur * 0.45, peak * 0.22);
  tone(freq * 0.5, at, dur * 0.9, peak * 0.3);
}

function noise(at: number, dur: number, peak: number, from: number, to: number, q = 0.9) {
  if (!ctx || !warmth) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.Q.value = q;
  band.frequency.setValueAtTime(from, at);
  band.frequency.exponentialRampToValueAtTime(to, at + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + dur * 0.25);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(band).connect(g).connect(warmth);
  src.start(at);
  src.stop(at + dur + 0.05);
}

function arp(notes: number[], at: number, step: number, dur: number, peak: number, type: OscillatorType = "sine") {
  notes.forEach((f, i) => tone(f, at + i * step, dur, peak * (1 - i * 0.1), type));
}

// --- the cue table ---------------------------------------------------------

const CUES: Record<Cue, (t: number) => void> = {
  // Tier 1 — micro. Under 100 ms, felt more than heard.
  tap: (t) => {
    tone(N.E5, t, 0.045, 0.05, "triangle");
    tone(N.E6, t, 0.03, 0.018);
  },
  press: (t) => {
    tone(N.D5, t, 0.07, 0.07, "triangle");
    tone(N.D6, t, 0.04, 0.02);
  },
  toggleOn: (t) => tone(N.E5, t, 0.12, 0.06, "triangle", N.A5),
  toggleOff: (t) => tone(N.A5, t, 0.12, 0.05, "triangle", N.E5),
  check: (t) => arp([N.A5, N.E6], t, 0.045, 0.14, 0.055),
  uncheck: (t) => tone(N.Fs5, t, 0.09, 0.045, "triangle"),
  select: (t) => tone(N.G5, t, 0.07, 0.05),
  navigate: (t) => {
    tone(N.D5, t, 0.09, 0.045, "triangle");
    noise(t, 0.08, 0.012, 900, 2200);
  },

  // Tier 2 — transitions. Something moved in space.
  open: (t) => {
    arp([N.D5, N.A5], t, 0.05, 0.22, 0.05);
    noise(t, 0.2, 0.014, 500, 2400);
  },
  close: (t) => {
    arp([N.A5, N.D5], t, 0.045, 0.18, 0.042);
    noise(t, 0.16, 0.012, 2200, 450);
  },
  expand: (t) => tone(N.G5, t, 0.14, 0.04, "sine", N.D6),
  collapse: (t) => tone(N.D6, t, 0.13, 0.035, "sine", N.G5),
  dragLift: (t) => {
    tone(N.B4, t, 0.14, 0.05, "triangle", N.Fs5);
    noise(t, 0.12, 0.012, 400, 1600);
  },
  drop: (t) => {
    tone(N.G4 / 2, t, 0.2, 0.09);
    tone(N.G4, t, 0.14, 0.05, "triangle");
  },
  invalidDrop: (t) => {
    tone(233.08, t, 0.18, 0.07, "triangle");
    tone(220.0, t + 0.02, 0.16, 0.05, "triangle");
  },

  // Tier 3 — outcomes. Every finished action.
  success: (t) => {
    arp([N.D5, N.Fs5, N.A5], t, 0.055, 0.5, 0.075);
    tone(N.D6, t + 0.11, 0.6, 0.02);
  },
  error: (t) => {
    tone(N.A4, t, 0.3, 0.07, "triangle");
    tone(349.23, t + 0.1, 0.38, 0.06, "triangle");
    // A whisker of detune: unease, not alarm.
    tone(348.1, t + 0.1, 0.38, 0.03);
  },
  warning: (t) => {
    tone(N.D5, t, 0.16, 0.06, "triangle");
    tone(N.D5, t + 0.19, 0.2, 0.055, "triangle");
  },
  info: (t) => tone(N.G5, t, 0.22, 0.045),
  undo: (t) => arp([N.A5, N.E5], t, 0.06, 0.26, 0.055),
  remove: (t) => {
    tone(220.0, t, 0.26, 0.085);
    noise(t, 0.2, 0.02, 1800, 300);
  },
  blocked: (t) => tone(311.13, t, 0.17, 0.08, "triangle"),

  // Tier 4 — moments. Rare, worth looking up for.
  notify: (t) => {
    bell(N.D6, t, 0.75, 0.055);
    bell(N.A5, t + 0.1, 0.8, 0.035);
  },
  submitted: (t) => {
    arp([N.D5, N.E5, N.A5, N.D6], t, 0.07, 0.55, 0.065);
    noise(t, 0.4, 0.012, 700, 3000);
  },
  celebrate: (t) => {
    arp([N.D5, N.Fs5, N.A5, N.D6, N.Fs6], t, 0.075, 0.9, 0.07);
    bell(N.D6, t + 0.3, 1.0, 0.03);
    noise(t + 0.2, 0.7, 0.01, 1200, 4000, 0.5);
  },
  aiDone: (t) => {
    tone(N.A5, t, 0.5, 0.045);
    tone(N.E6, t + 0.08, 0.55, 0.035);
    noise(t, 0.45, 0.009, 2000, 5000, 0.4);
  },
};

/** Every cue name, for the tests and the preview. */
export const CUE_NAMES = Object.keys(CUES) as Cue[];

// ---------------------------------------------------------------------------

/**
 * Play a cue. Never throws, never blocks, returns nothing.
 *
 * Silent when: sound is off, the tab is in the background, another cue played
 * less than 50 ms ago (a click that also raises a toast plays the toast only),
 * or the browser has no Web Audio.
 */
export function playCue(name: Cue): void {
  try {
    if (!on || typeof window === "undefined") return;
    if (typeof document !== "undefined" && document.hidden) return;
    const make = CUES[name];
    if (!make) return;
    const c = ensure();
    if (!c) return;
    const now = c.currentTime;
    if (lastAt >= 0 && now - lastAt < GATE_S) return;
    lastAt = now;
    make(now + 0.005);
  } catch {
    // Sound is feedback, never a step. A failure here is silence, nothing more.
  }
}

/** Test seam: forget the audio graph and the gate. */
export function resetSoundForTests(): void {
  ctx = null;
  master = null;
  warmth = null;
  noiseBuf = null;
  lastAt = -1;
  on = typeof window === "undefined" ? false : readStored();
  volume = typeof window === "undefined" ? DEFAULT_VOLUME : readVolume();
}
