import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronsRightIcon as ChevronsRight, VolumeOnIcon as Volume2, VolumeOffIcon as VolumeX } from "../ui/icons";
import { useSoundOn } from "../../lib/sound";
import { createIntroSound, type IntroCue, type IntroSound } from "./introSound";
import "./intro.css";

export const INTRO_SEEN_KEY = "hirelens_intro_seen";
const SOUND_KEY = "hirelens_intro_sound";
const LOGO_SRC = "/photoes/logo.webp";

// Timeline (ms). Phase A (traces → mark → glass) starts on mount; phase B (wordmark →
// statement) waits for the logo image; the handoff waits for the page to be ready.
const PHASE_B_AT = 2300;
const PHASE_B_LEN = 2600;
const HOLD_MAX = 2500; // extra wait on slow loads before handing off anyway
const HARD_STOP = 10000; // never cover the page longer than this
const REDUCED_HOLD = 1700;
const REVEAL_MS = { full: 1250, skip: 900, reduced: 450 };

type Mode = "full" | "lite" | "reduced";

function detectMode(): Mode {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return "reduced";
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if ((nav.hardwareConcurrency ?? 8) <= 2 || (nav.deviceMemory ?? 8) <= 2 || nav.connection?.saveData) return "lite";
  return "full";
}

// Glyph boxes in the logo PNG (3145×812): [x0, x1]. Each glyph is a masked window onto
// that image, so the intro reuses the exact brand lettering the navbar already downloads.
const WORDMARK = { x: 1053, y: 198, w: 1749, glyphs: [[1053, 1287], [1334, 1425], [1472, 1686], [1723, 1909], [1923, 2102], [2138, 2320], [2358, 2578], [2616, 2802]] };
const TAGLINE = { x: 778, y: 495, w: 2298, glyphs: [[778, 845], [930, 998], [1089, 1151], [1237, 1316], [1407, 1426], [1513, 1586], [1674, 1694], [1784, 1863], [1954, 2024], [2231, 2306], [2385, 2464], [2551, 2613], [2696, 2758], [2847, 2917], [3002, 3076]] };
const LOGO_W = 3145;

function glyphStyle(row: typeof WORDMARK, rowVar: string, [x0, x1]: number[], i: number) {
  const unit = (px: number) => `calc(var(${rowVar}) * ${px} / ${row.w})`;
  return {
    box: { left: `${((x0 - row.x) / row.w) * 100}%`, width: `${((x1 - x0) / row.w) * 100}%`, "--i": i } as CSSProperties,
    img: {
      backgroundImage: `url(${LOGO_SRC})`,
      backgroundSize: `${unit(LOGO_W)} auto`,
      backgroundPosition: `${unit(-x0)} ${unit(-row.y)}`,
    } as CSSProperties,
  };
}

// Circuit traces in a 1600×1000 box centred on the viewport (slice-scaled to cover).
// The first six also show on phones; the rest are desktop-only.
const TRACES: { d: string; end: [number, number]; delay: number }[] = [
  { d: "M-10 470H300L330 500H615", end: [615, 500], delay: 0.2 },
  { d: "M1610 470H1300L1270 500H985", end: [985, 500], delay: 0.26 },
  { d: "M560 -10V120L660 220V330L700 370", end: [700, 370], delay: 0.32 },
  { d: "M1040 -10V160L940 260V330L900 370", end: [900, 370], delay: 0.38 },
  { d: "M620 1010V860L700 780V650L730 620", end: [730, 620], delay: 0.29 },
  { d: "M980 1010V820L900 740V650L870 620", end: [870, 620], delay: 0.35 },
  { d: "M-10 300H380L460 380H600L640 420", end: [640, 420], delay: 0.42 },
  { d: "M1610 300H1220L1140 380H1000L960 420", end: [960, 420], delay: 0.47 },
  { d: "M-10 690H250L330 610H560L610 560", end: [610, 560], delay: 0.52 },
  { d: "M1610 690H1350L1270 610H1040L990 560", end: [990, 560], delay: 0.56 },
  { d: "M800 -10V90L760 130V330", end: [760, 330], delay: 0.6 },
  { d: "M800 1010V900L840 860V690", end: [840, 690], delay: 0.64 },
];

// Owl-wing mark traced from the logo PNG (viewBox 580×200).
const MARK_WINGS = "M9 73H204L290 159L376 73H571L547 97H385L290 192L195 97H33Z";
const MARK_STRIPES = ["M42 106H168L192 130H66Z", "M538 106H412L388 130H514Z", "M75 139H201L225 163H99Z", "M505 139H379L355 163H481Z"];
const MARK_HEAD = "M206 8L290 28L374 8L356 30A36 36 0 0 1 305.5 79.5L290 95L274.5 79.5A36 36 0 0 1 224 30Z";
const MARK_EYES = ["M238 42.8L261.6 66.4A16.7 16.7 0 0 1 238 42.8Z", "M342 42.8L318.4 66.4A16.7 16.7 0 0 0 342 42.8Z"];
const MARK_OUTLINES = [MARK_WINGS, ...MARK_STRIPES, MARK_HEAD, ...MARK_EYES];

interface IntroGateProps {
  /** Handoff started: the page underneath is now visible and interactive. */
  onReveal: () => void;
  /** Lift finished: unmount the intro. */
  onFinish: () => void;
}

export default function IntroGate({ onReveal, onFinish }: IntroGateProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const counterRef = useRef<HTMLSpanElement>(null);
  const countNumRef = useRef<HTMLSpanElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const revealTextRef = useRef<SVGTextElement>(null);
  const revealPivotRef = useRef<SVGGElement>(null);
  const soundRef = useRef<IntroSound | null>(null);
  const skipRef = useRef<() => void>(() => {});
  const callbacks = useRef({ onReveal, onFinish });
  useEffect(() => {
    callbacks.current = { onReveal, onFinish };
  });

  const [mode] = useState<Mode>(detectMode);
  const [phaseB, setPhaseB] = useState(false);
  const [phaseC, setPhaseC] = useState(false);
  const [hold, setHold] = useState(false);
  const [soundOn, setSoundOn] = useState(() => sessionStorage.getItem(SOUND_KEY) === "on");
  const appSoundOn = useSoundOn();

  useEffect(() => {
    const timers: number[] = [];
    let disposed = false; // late promise callbacks must not schedule work after cleanup
    const at = (ms: number, fn: () => void) => {
      if (!disposed) timers.push(window.setTimeout(fn, ms));
    };
    const start = performance.now();
    const elapsed = () => performance.now() - start;
    const sound = createIntroSound();
    soundRef.current = sound;
    const cue = (name: IntroCue, ms = 0) => at(ms, () => sound.cue(name));

    let bStarted = false;
    let bDone = false;
    let cStarted = false;
    let raf = 0;

    const ready = { fonts: !document.fonts, logo: false, load: document.readyState === "complete" };
    const allReady = () => ready.fonts && ready.logo && ready.load;
    const target = () => 15 + (ready.fonts ? 30 : 0) + (ready.logo ? 30 : 0) + (ready.load ? 25 : 0);

    const finish = () => {
      cancelAnimationFrame(raf);
      callbacks.current.onFinish();
    };

    // Line the cut-out "100%" up with the on-screen counter, then aim the zoom at the
    // stem of the "1" so the page opens from inside the digit.
    const prepareReveal = (ms: number) => {
      const root = rootRef.current;
      const num = countNumRef.current;
      const text = revealTextRef.current;
      const pivotG = revealPivotRef.current;
      if (!root || !num || !text || !pivotG) return;
      if (counterRef.current) counterRef.current.textContent = "100";
      const r = num.getBoundingClientRect();
      const b = text.getBBox();
      let px = b.x + b.width * 0.08;
      let py = b.y + b.height * 0.5;
      try {
        const one = text.getExtentOfChar(0);
        px = one.x + one.width * 0.55;
        py = one.y + one.height * 0.55;
      } catch {
        // keep the bbox estimate
      }
      pivotG.setAttribute("transform", `translate(${-px} ${-py})`);
      const cx = b.x + b.width / 2 - px; // text centre relative to the pivot
      const cy = b.y + b.height / 2 - py;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const s1 = Math.min((vw * 0.42) / b.width, 7);
      const s2 = Math.hypot(vw, vh) / Math.max(1, b.height * 0.1);
      const set = (k: string, v: number, unit = "px") => root.style.setProperty(k, `${v}${unit}`);
      set("--t0x", r.left + r.width / 2 - cx);
      set("--t0y", r.top + r.height / 2 - cy);
      set("--t1x", vw / 2 - s1 * cx);
      set("--t1y", vh / 2 - s1 * cy);
      set("--t2x", vw / 2);
      set("--t2y", vh / 2);
      set("--s1", s1, "");
      set("--s2", s2, "");
      set("--reveal", ms, "ms");
    };

    const handoff = (kind: "full" | "skip") => {
      if (cStarted) return;
      cStarted = true;
      sessionStorage.setItem(INTRO_SEEN_KEY, "true");
      const ms = mode === "reduced" ? REVEAL_MS.reduced : REVEAL_MS[kind];
      try {
        if (mode !== "reduced") prepareReveal(ms);
      } catch {
        // geometry failed: the sheet still fades out on its own
      }
      setHold(false);
      setPhaseC(true);
      sound.cue("whoosh");
      callbacks.current.onReveal();
      at(ms + 50, finish);
    };
    skipRef.current = () => handoff("skip");

    const maybeHandoff = () => {
      if (!bDone || cStarted) return;
      if (allReady()) return handoff("full");
      setHold(true);
      at(HOLD_MAX, () => handoff("full"));
    };

    const startB = () => {
      if (bStarted || cStarted) return;
      at(Math.max(0, PHASE_B_AT - elapsed()), () => {
        if (cStarted) return;
        bStarted = true;
        setPhaseB(true);
        cue("rise", 300);
        cue("rise", 850);
        cue("statement", 1350);
        at(PHASE_B_LEN, () => {
          bDone = true;
          maybeHandoff();
        });
      });
    };

    const onLoad = () => {
      ready.load = true;
      maybeHandoff();
    };

    try {
      if (window.scrollY > 0) window.scrollTo(0, 0);

      document.fonts?.ready.then(() => {
        ready.fonts = true;
        maybeHandoff();
      });
      if (!ready.load) window.addEventListener("load", onLoad, { once: true });

      const img = new Image();
      img.src = LOGO_SRC;
      img
        .decode()
        .then(() => {
          ready.logo = true;
          if (mode === "reduced") at(Math.max(0, REDUCED_HOLD - elapsed()), () => handoff("full"));
          else startB();
        })
        .catch(() => handoff("skip")); // no logo, no intro: go straight to the page

      if (mode !== "reduced") {
        cue("swell", 200);
        TRACES.forEach((t, i) => i < 6 && cue("tick", (t.delay + 0.82) * 1000));
        cue("chime", 1900);
      }

      // Counter: real milestones, paced so it lands on 100 at the statement.
      const paceMs = mode === "reduced" ? REDUCED_HOLD : PHASE_B_AT + PHASE_B_LEN;
      let shown = 0;
      const tick = () => {
        const cap = Math.min(100, (elapsed() / paceMs) * 100);
        shown += (Math.min(target(), cap) - shown) * 0.12;
        const v = Math.round(shown);
        if (counterRef.current) counterRef.current.textContent = String(v).padStart(3, "0");
        if (progressRef.current) progressRef.current.style.transform = `scaleX(${shown / 100})`;
        if (!cStarted && v < 100) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);

      at(HARD_STOP, () => handoff("full"));
      at(HARD_STOP + 1500, finish);
    } catch {
      handoff("skip");
    }

    return () => {
      disposed = true;
      timers.forEach(clearTimeout);
      cancelAnimationFrame(raf);
      window.removeEventListener("load", onLoad);
      sound.dispose();
      soundRef.current = null;
    };
  }, [mode]);

  // Keep the page still under the intro; Esc skips.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || phaseC) return;
    const stop = (e: Event) => e.preventDefault();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") skipRef.current();
      else if (e.target instanceof HTMLButtonElement) return;
      else if ([" ", "PageDown", "PageUp", "ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) e.preventDefault();
    };
    root.addEventListener("wheel", stop, { passive: false });
    root.addEventListener("touchmove", stop, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      root.removeEventListener("wheel", stop);
      root.removeEventListener("touchmove", stop);
      window.removeEventListener("keydown", onKey);
    };
  }, [phaseC]);

  // The app's Sound setting is the master switch: muting HireLens mutes the intro
  // too, at once. The intro keeps its own opt-in on top of that.
  useEffect(() => {
    soundRef.current?.setEnabled(soundOn && mode !== "reduced" && appSoundOn);
  }, [soundOn, mode, appSoundOn]);

  const toggleSound = () => {
    const next = !soundOn;
    sessionStorage.setItem(SOUND_KEY, next ? "on" : "off");
    setSoundOn(next);
    if (next && !phaseB) soundRef.current?.cue("swell");
  };

  const className = [
    "intro",
    mode === "lite" && "intro--lite",
    mode === "reduced" && "intro--reduced",
    phaseB && "is-b",
    hold && "is-hold",
    phaseC && "is-c",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div ref={rootRef} className={className} role="dialog" aria-label="HireLens intro">
      <div className="intro-stage" aria-hidden="true">
        <div className="intro-stage-fx">
          <div className="intro-grid" />
          <div className="intro-orb intro-orb--cyan" />
          <div className="intro-orb intro-orb--fuchsia" />
          {/* token-ok: intro artwork */}
          <svg className="intro-traces" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
            {[TRACES.slice(0, 6), TRACES.slice(6)].map((set, s) => (
              <g key={s} className={s ? "intro-trace-set--desktop" : undefined}>
                {set.map((t) => (
                  <g key={t.d} style={{ "--d": `${t.delay}s` } as CSSProperties}>
                    <path className="intro-trace" d={t.d} pathLength={1} />
                    <path className="intro-packet" d={t.d} pathLength={1} />
                    <circle className="intro-node-halo" cx={t.end[0]} cy={t.end[1]} r={9} />
                    <circle className="intro-node" cx={t.end[0]} cy={t.end[1]} r={3.2} />
                  </g>
                ))}
              </g>
            ))}
          </svg>
          <div className="intro-bloom" />
          <div className="intro-vignette" />
        </div>
      </div>

      <div className="intro-center" aria-hidden="true">
        <div className="intro-stack">
          <div className="intro-panel">
            <div className="intro-glass" />
            <div className="intro-mark">
              {/* token-ok: intro artwork (the mark) */}
              <svg viewBox="0 0 580 200">
                <g className="intro-ring-g">
                  <circle className="intro-ring" cx={290} cy={100} r={150} pathLength={1} transform="rotate(-90 290 100)" />
                </g>
                <path className="intro-mark-fill" fillRule="evenodd" d={[MARK_WINGS, ...MARK_STRIPES, MARK_HEAD, ...MARK_EYES].join("")} />
                {MARK_OUTLINES.map((d, i) => (
                  <path key={d} className="intro-mark-outline" d={d} pathLength={1} style={{ "--d": `${1.3 + Math.min(i, 5) * 0.05}s` } as CSSProperties} />
                ))}
              </svg>
            </div>

            <div className="intro-wordmark">
              {WORDMARK.glyphs.map((g, i) => {
                const s = glyphStyle(WORDMARK, "--lw", g, i);
                return (
                  <div key={i} className="intro-glyph" style={s.box}>
                    <span style={s.img} />
                  </div>
                );
              })}
              <div
                className="intro-sheen"
                style={{
                  left: `${((1923 - WORDMARK.x) / WORDMARK.w) * 100}%`,
                  WebkitMaskImage: `url(${LOGO_SRC})`,
                  maskImage: `url(${LOGO_SRC})`,
                  WebkitMaskSize: `calc(var(--lw) * ${LOGO_W} / ${WORDMARK.w}) auto`,
                  maskSize: `calc(var(--lw) * ${LOGO_W} / ${WORDMARK.w}) auto`,
                  WebkitMaskPosition: `calc(var(--lw) * -1923 / ${WORDMARK.w}) calc(var(--lw) * -${WORDMARK.y} / ${WORDMARK.w})`,
                  maskPosition: `calc(var(--lw) * -1923 / ${WORDMARK.w}) calc(var(--lw) * -${WORDMARK.y} / ${WORDMARK.w})`,
                  WebkitMaskRepeat: "no-repeat",
                  maskRepeat: "no-repeat",
                }}
              >
                <span />
              </div>
            </div>

            <div className="intro-tagline">
              {TAGLINE.glyphs.map((g, i) => {
                const s = glyphStyle(TAGLINE, "--tag-w", g, Math.abs(i - 7));
                return (
                  <div key={i} className="intro-glyph" style={s.box}>
                    <span style={s.img} />
                  </div>
                );
              })}
            </div>
            <div className="intro-rule" />
          </div>

          <p className="intro-statement">
            <span className="intro-line">
              <span style={{ "--i": 0 } as CSSProperties}>Hiring,</span>
            </span>
            <span className="intro-line">
              <span style={{ "--i": 1 } as CSSProperties}>
                brought into <span className="intro-focus">focus.</span>
              </span>
            </span>
          </p>
        </div>
      </div>

      {/* Dark sheet with "100%" cut out: the page shows through the digits as they grow */}
      {/* token-ok: intro mask artwork */}
      <svg className="intro-reveal" aria-hidden="true">
        <defs>
          <mask id="intro-reveal-hole" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            {/* token-ok: mask must be pure white */}
            <rect width="100%" height="100%" fill="#fff" />
            <g className="intro-reveal-zoom">
              <g ref={revealPivotRef}>
                {/* token-ok: mask must be pure black */}
                <text ref={revealTextRef} fill="#000">
                  100<tspan fontSize="14" dx="2">%</tspan>
                </text>
              </g>
            </g>
          </mask>
        </defs>
        {/* token-ok: sheet colour = --dark-night */}
        <rect width="100%" height="100%" fill="#0a0a0a" mask="url(#intro-reveal-hole)" />
      </svg>

      <span className="sr-only">HireLens. Precision talent. Hiring, brought into focus.</span>

      <div className="intro-chrome">
        <div className="absolute top-4 right-4 sm:top-5 sm:right-6 flex items-center gap-2">
          {mode !== "reduced" && (
            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={soundOn}
              aria-label={soundOn ? "Mute intro sound" : "Play intro sound"}
              className="h-10 w-10 grid place-items-center rounded-full border border-dark-n800 bg-dark-night/60 text-dark-n300 hover:text-ink-invert hover:border-dark-n700 transition-colors backdrop-blur-sm cursor-pointer"
            >
              {soundOn ? <Volume2 className="w-4 h-4 text-dark-accent" /> : <VolumeX className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => skipRef.current()}
            className="h-10 px-4 inline-flex items-center gap-1 rounded-full border border-dark-cyan500/30 bg-dark-cyan950/30 text-dark-cyan200 text-sm font-semibold tracking-wide hover:border-dark-cyan400/60 hover:text-dark-cyan100 transition-colors backdrop-blur-sm shadow-[var(--glow-cyan)] cursor-pointer"
          >
            Skip intro
            <ChevronsRight className="w-4 h-4" />
          </button>
        </div>
        <div className="absolute left-4 bottom-4 sm:left-6 sm:bottom-5 flex items-baseline gap-3 select-none" aria-hidden="true">
          <span className="text-micro uppercase tracking-[0.28em] text-dark-n500">HireLens</span>
          {/* token-ok: intro counter artwork type */}
          <span ref={countNumRef} className="intro-count intro-count-num text-[28px] leading-none font-bold text-dark-n100 tabular-nums">
            <span ref={counterRef}>000</span>
            <span className="text-sm text-dark-n400 ml-1">%</span>
          </span>
        </div>
        <div ref={progressRef} className="intro-progress" />
      </div>
    </div>
  );
}
