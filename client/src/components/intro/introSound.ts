// Synthesised intro sound (Web Audio, no audio files). Silent until enabled from a
// click, because browsers block audio without a user gesture.

export type IntroCue = "swell" | "tick" | "chime" | "rise" | "statement" | "whoosh";

export interface IntroSound {
  cue(name: IntroCue): void;
  setEnabled(on: boolean): void;
  dispose(): void;
}

type AudioContextCtor = typeof AudioContext;

export function createIntroSound(): IntroSound {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noiseBuf: AudioBuffer | null = null;
  let drone: { gain: GainNode; stop: (at: number) => void } | null = null;
  let enabled = false;

  const ensure = () => {
    if (!ctx) {
      const AC: AudioContextCtor | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  };

  const tone = (freq: number, start: number, dur: number, peak: number, type: OscillatorType = "sine") => {
    if (!ctx || !master) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(peak, start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g).connect(master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  };

  const whoosh = (start: number) => {
    if (!ctx || !master) return;
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = 0.8;
    band.frequency.setValueAtTime(300, start);
    band.frequency.exponentialRampToValueAtTime(2600, start + 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(0.09, start + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
    src.connect(band).connect(g).connect(master);
    src.start(start);
    src.stop(start + 1);
  };

  const startDrone = (start: number) => {
    if (!ctx || !master || drone) return;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 650;
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(0.05, start + 1.5);
    const oscs = [55, 82.41, 110.3].map((f, i) => {
      const o = ctx!.createOscillator();
      o.type = i === 2 ? "triangle" : "sine";
      o.frequency.value = f;
      o.connect(lp);
      o.start(start);
      return o;
    });
    lp.connect(g).connect(master);
    drone = {
      gain: g,
      stop: (at) => {
        g.gain.cancelScheduledValues(at);
        g.gain.setValueAtTime(g.gain.value, at);
        g.gain.linearRampToValueAtTime(0, at + 0.8);
        oscs.forEach((o) => o.stop(at + 0.85));
      },
    };
  };

  return {
    setEnabled(on) {
      enabled = on;
      if (on && !ensure()) return;
      if (!ctx || !master) return;
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(on ? 0.9 : 0, t + 0.15);
    },
    cue(name) {
      if (!enabled || !ctx) return;
      const t = ctx.currentTime + 0.01;
      switch (name) {
        case "swell":
          startDrone(t);
          break;
        case "tick":
          tone(2400, t, 0.07, 0.02);
          tone(1200, t, 0.05, 0.01);
          break;
        case "chime":
          [880, 1318.5, 1760].forEach((f, i) => tone(f, t + i * 0.018, 1.8, 0.035 / (i + 1)));
          break;
        case "rise":
          tone(659.25, t, 0.45, 0.018, "triangle");
          tone(987.77, t + 0.09, 0.45, 0.012, "triangle");
          break;
        case "statement":
          tone(440, t, 1.5, 0.03, "triangle");
          tone(659.25, t + 0.1, 1.5, 0.02);
          break;
        case "whoosh":
          whoosh(t);
          drone?.stop(t);
          break;
      }
    },
    dispose() {
      const c = ctx;
      ctx = null;
      if (c) window.setTimeout(() => void c.close(), 1200); // let the whoosh tail finish
    },
  };
}
