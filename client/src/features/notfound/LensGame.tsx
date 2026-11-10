// The 404 page's slingshot game (UI polish Phase 8), HireLens's own take on a
// "pull back and let go" mini-game: drag the hand back, release, and a lens flies a
// curved path. Three lost papers burst into pixels when it touches them.
//
// It is play, never a gate: the real buttons of the page stay clickable above it, the
// playfield itself ignores the pointer except for the hand, and it is not drawn at
// all under reduced motion or in a window too small to pull in (the page is then just the message).
// The loop runs only while something is moving and stops when the tab is hidden.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { usePrefersReducedMotion } from "../../lib/motion";
import { FileTextIcon, HandIcon, HelpIcon, LinkIcon, SearchIcon, UndoIcon } from "../../components/ui/icons";
import {
  DEFAULT_AIM,
  LENS_RADIUS,
  MIN_PULL,
  MAX_PULL,
  advance,
  burst,
  clampPull,
  formatSeconds,
  freshTargets,
  nudgeAim,
  pullFromAim,
  reachFor,
  startFlight,
  stepBits,
} from "./lensPhysics";
import type { Aim, Bit, Flight, Target, Vec } from "./lensPhysics";

/** Colours the bits take, read from the page's own tokens so the game follows the theme. */
const TONES = ["--accent", "--role-candidate", "--role-admin", "--role-recruiter"] as const;
/** Room to play: the hand needs space below it for a pull. A short window gets the compact page (see the CSS);
 *  only a window too small for even that gets the plain 404. */
const PLAYABLE = "(min-width: 640px) and (min-height: 480px)";

function subscribeWide(onChange: () => void) {
  const mq = window.matchMedia(PLAYABLE);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
const isWide = () => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(PLAYABLE).matches;

const TARGET_ICON = { document: FileTextIcon, link: LinkIcon, question: HelpIcon } as const;

type Phase = "ready" | "flying" | "won";

interface Props {
  /** True from the first throw until "Try again": the page dims its big 404 while it is. */
  onStartedChange?: (started: boolean) => void;
}

export default function LensGame(props: Props) {
  const reduced = usePrefersReducedMotion();
  const roomy = useSyncExternalStore(subscribeWide, isWide, () => false);
  if (reduced || !roomy) return null;
  return <Playfield {...props} />;
}

function Playfield({ onStartedChange }: Props) {
  const field = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const rope = useRef<HTMLDivElement>(null);
  const flyer = useRef<HTMLDivElement>(null);
  const hand = useRef<HTMLButtonElement>(null);

  const [targets, setTargets] = useState<Target[]>(freshTargets);
  const [phase, setPhase] = useState<Phase>("ready");
  const [seconds, setSeconds] = useState("");
  const [lensKey, setLensKey] = useState(0);

  // Everything that changes every frame lives in refs: no re-render per frame.
  const targetsRef = useRef(targets);
  const phaseRef = useRef<Phase>("ready");
  const flight = useRef<Flight | null>(null);
  const bits = useRef<Bit[]>([]);
  const raf = useRef(0);
  /** The frame function, held in a ref so it can ask for its own next frame. */
  const loop = useRef<(ts: number) => void>(() => {});
  const last = useRef(0);
  const startedAt = useRef(0);
  const hiddenAt = useRef(0);
  const dragging = useRef(false);
  const pull = useRef<Vec>({ x: 0, y: 0 });
  const aim = useRef<Aim>(DEFAULT_AIM);
  const keyboardAim = useRef(false);
  /** Where the pointer was when the pull began: a pull is measured from here. */
  const grab = useRef<Vec>({ x: 0, y: 0 });
  /** How far the hand may be pulled right now: the room under it, so it never leaves the window. */
  const reach = useRef(MAX_PULL);

  const setPhaseBoth = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  /** Draw the hand, the lens in its grip and the dotted line for the current pull. */
  const showPull = useCallback((p: Vec, spring: boolean) => {
    const g = group.current;
    const r = rope.current;
    if (g) {
      g.dataset.spring = spring ? "true" : "false";
      g.dataset.dy = String(p.y);
      g.style.transform = `translate(${p.x}px, ${p.y}px)`;
    }
    if (r) {
      const len = Math.hypot(p.x, p.y);
      r.style.opacity = len > 4 ? "1" : "0";
      r.style.width = `${len}px`;
      r.style.transform = `rotate(${Math.atan2(p.y, p.x)}rad)`;
    }
  }, []);

  /** Where the lens sits in the field right now (its centre), from the anchor plus the pull. */
  const lensCentre = useCallback((p: Vec): Vec => {
    const f = field.current!.getBoundingClientRect();
    const a = anchor.current!.getBoundingClientRect();
    return { x: a.left + a.width / 2 - f.left + p.x, y: a.top + a.height / 2 - f.top + p.y };
  }, []);

  /** The room under the hand, measured when a pull starts (the window may have been resized). */
  const measureReach = useCallback(() => {
    const f = field.current;
    const h = hand.current;
    if (!f || !h) return;
    const gap = 12;
    const room = f.getBoundingClientRect().bottom - h.getBoundingClientRect().bottom - gap;
    reach.current = reachFor(room + (Number(group.current?.dataset.dy) || 0));
  }, []);

  const colours = useCallback(() => {
    const style = getComputedStyle(field.current!);
    return TONES.map((t) => style.getPropertyValue(t).trim() || "currentColor");
  }, []);

  const draw = useCallback(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const palette = colours();
    for (const b of bits.current) {
      ctx.globalAlpha = Math.max(0, 1 - b.age / b.life);
      ctx.fillStyle = palette[b.tone] ?? palette[0];
      ctx.fillRect(b.x - b.size / 2, b.y - b.size / 2, b.size, b.size);
    }
    ctx.globalAlpha = 1;
  }, [colours]);

  const tick = useCallback(
    (ts: number) => {
      const f = field.current;
      if (!f) return;
      const dt = last.current ? Math.min((ts - last.current) / 1000, 1 / 30) : 1 / 60;
      last.current = ts;
      const w = f.clientWidth;
      const h = f.clientHeight;

      const flying = flight.current;
      if (flying) {
        const step = advance(flying, dt, targetsRef.current, w, h);
        flight.current = step.flight;
        const el = flyer.current;
        if (el) el.style.transform = `translate(${step.flight.pos.x - LENS_RADIUS}px, ${step.flight.pos.y - LENS_RADIUS}px)`;
        if (step.hits.length) {
          const next = targetsRef.current.map((t) => (step.hits.includes(t.id) ? { ...t, hit: true } : t));
          targetsRef.current = next;
          setTargets(next);
          for (const id of step.hits) {
            const t = next.find((n) => n.id === id)!;
            bits.current = bits.current.concat(burst({ x: t.fx * w, y: t.fy * h }, TONES.length));
          }
          if (next.every((t) => t.hit)) {
            setSeconds(formatSeconds(performance.now() - startedAt.current));
            setPhaseBoth("won");
          }
        }
        if (step.done) {
          flight.current = null;
          if (el) el.style.visibility = "hidden";
          if (phaseRef.current === "flying") setPhaseBoth("ready");
          setLensKey((k) => k + 1); // a fresh lens pops into the hand
        }
      }

      bits.current = stepBits(bits.current, dt);
      draw();

      if (flight.current || bits.current.length) raf.current = requestAnimationFrame(loop.current);
      else {
        raf.current = 0;
        last.current = 0;
      }
    },
    [draw]
  );

  useEffect(() => {
    loop.current = tick;
  }, [tick]);

  const run = useCallback(() => {
    if (!raf.current && !document.hidden) raf.current = requestAnimationFrame(loop.current);
  }, []);

  // Size the canvas to the playfield (and keep it sharp on dense screens).
  useEffect(() => {
    const f = field.current;
    const c = canvas.current;
    if (!f || !c) return;
    const fit = () => {
      const dpr = window.devicePixelRatio || 1;
      c.width = f.clientWidth * dpr;
      c.height = f.clientHeight * dpr;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(f);
    return () => ro.disconnect();
  }, []);

  // Stop while the tab is hidden; the clock does not count that time.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf.current);
        raf.current = 0;
        last.current = 0;
        hiddenAt.current = performance.now();
      } else {
        if (hiddenAt.current && startedAt.current) startedAt.current += performance.now() - hiddenAt.current;
        hiddenAt.current = 0;
        if (flight.current || bits.current.length) run();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      cancelAnimationFrame(raf.current);
    };
  }, [run]);

  const release = useCallback(
    (p: Vec) => {
      dragging.current = false;
      if (phaseRef.current !== "ready" || Math.hypot(p.x, p.y) < MIN_PULL) {
        showPull({ x: 0, y: 0 }, true);
        return;
      }
      const from = lensCentre(p);
      flight.current = startFlight(from, p, reach.current);
      if (!startedAt.current) {
        startedAt.current = performance.now();
        onStartedChange?.(true);
      }
      setPhaseBoth("flying");
      const el = flyer.current;
      if (el) {
        el.style.visibility = "visible";
        el.style.transform = `translate(${from.x - LENS_RADIUS}px, ${from.y - LENS_RADIUS}px)`;
      }
      showPull({ x: 0, y: 0 }, true);
      run();
    },
    [lensCentre, onStartedChange, run, showPull]
  );

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (phaseRef.current !== "ready" || e.button !== 0) return;
    keyboardAim.current = false;
    dragging.current = true;
    measureReach();
    grab.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!dragging.current) return;
    pull.current = clampPull({ x: e.clientX - grab.current.x, y: e.clientY - grab.current.y }, reach.current);
    showPull(pull.current, false);
  };
  const onPointerUp = () => {
    if (!dragging.current) return;
    release(pull.current);
    pull.current = { x: 0, y: 0 };
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (phaseRef.current !== "ready") return;
    if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      aim.current = nudgeAim(aim.current, e.key);
      keyboardAim.current = true;
      measureReach();
      showPull(pullFromAim(aim.current, reach.current), true);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      measureReach();
      const p = pullFromAim(aim.current, reach.current);
      keyboardAim.current = false;
      release(p);
    }
  };
  const onBlur = () => {
    if (keyboardAim.current && !dragging.current) {
      keyboardAim.current = false;
      showPull({ x: 0, y: 0 }, true);
    }
  };

  const tryAgain = () => {
    const fresh = freshTargets();
    targetsRef.current = fresh;
    setTargets(fresh);
    bits.current = [];
    flight.current = null;
    startedAt.current = 0;
    aim.current = DEFAULT_AIM;
    setSeconds("");
    setPhaseBoth("ready");
    setLensKey((k) => k + 1);
    onStartedChange?.(false);
    draw();
  };

  // If the page goes away mid-game, hand the 404 its full colour back.
  useEffect(() => () => onStartedChange?.(false), [onStartedChange]);

  const found = targets.filter((t) => t.hit).length;

  return (
    <div ref={field} className="nf-field" data-phase={phase}>
      <canvas ref={canvas} className="nf-bits" aria-hidden />

      {targets.map((t) => {
        const Icon = TARGET_ICON[t.id as keyof typeof TARGET_ICON];
        return (
          <span
            key={t.id}
            className="nf-target"
            data-hit={t.hit}
            style={{ left: `${t.fx * 100}%`, top: `${t.fy * 100}%` }}
            aria-hidden
          >
            <Icon size={24} />
          </span>
        );
      })}

      <div ref={flyer} className="nf-lens nf-flyer" aria-hidden>
        <SearchIcon size={24} />
      </div>

      <div ref={anchor} className="nf-anchor">
        <div ref={rope} className="nf-rope" aria-hidden />
        <div ref={group} className="nf-grip" data-spring="true">
          {phase === "ready" && (
            <div key={lensKey} className="nf-lens nf-held" aria-hidden>
              <SearchIcon size={24} />
            </div>
          )}
          <button
            ref={hand}
            type="button"
            className="nf-hand"
            aria-label="Pull me: pull the lens back and let go. With a keyboard, the arrow keys aim and Space throws."
            disabled={phase === "won"}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={onKeyDown}
            onBlur={onBlur}
          >
            <HandIcon size={24} />
            <span className="nf-hand-label" aria-hidden>
              Pull me
            </span>
          </button>
        </div>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {phase === "won" ? `All found. It took you ${seconds} seconds.` : found > 0 ? `${found} of 3 found.` : ""}
      </p>

      {phase === "won" && (
        <div className="nf-win glass-strong" role="group" aria-label="Game finished">
          <p className="nf-win-title">All found!</p>
          <p className="nf-win-line">It took you {seconds} seconds.</p>
          <button type="button" className="nf-again hl-press" onClick={tryAgain}>
            <UndoIcon size={16} />
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
