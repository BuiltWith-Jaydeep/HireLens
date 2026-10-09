// The hidden door to the HireLens super-admin panel.
//
// Nothing on the login page hints at it. Trace a full circle AROUND the
// HireLens lens logo with the pointer (hover — no click) and a glowing trail
// follows the stroke; close the loop and the lens "focuses" and a tiny
// passphrase field fades in under the logo. The right passphrase opens the
// super-admin panel. Anything else and the field quietly dissolves as if
// nothing happened — the same for Escape, clicking away or waiting. After a
// few wrong tries the adapter keeps the gate shut for a while (silently).
//
// Security: the passphrase is never in the code, the repo or the browser —
// the server compares it with a bcrypt hash from its own environment, behind
// a lock, a per-network limit and a "not a robot" check (phases.md B5, B18).
// That check must not give the gate away: Cloudflare's script is loaded only
// once the circle is drawn, and its box shows only if it wants a click.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { unlockSuperAdmin } from "../../lib/api";
import { createLoopTracker } from "../../lib/gesture/loop";
import { useTurnstile } from "./Turnstile";
import type { User } from "@shared/types";

type Phase = "idle" | "focus" | "ask" | "checking" | "dissolve" | "granted";

interface Point {
  x: number;
  y: number;
  t: number;
}

/** Ring the pointer must circle in, in px from the logo's centre. */
export const GATE_INNER = 24;
export const GATE_OUTER = 120;
const TRAIL_MS = 900;
const IDLE_CLOSE_MS = 20000;
const RING_R = 46;
/** How long Enter waits for the robot check before sending anyway. */
const HUMAN_WAIT_MS = 15000;

export function LensGate({ children, onUnlock }: { children: ReactNode; onUnlock: (user: User) => void }) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const tracker = useRef(createLoopTracker({ inner: GATE_INNER, outer: GATE_OUTER, maxMs: 3500 }));
  const [trail, setTrail] = useState<Point[]>([]);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [value, setValue] = useState("");
  // The window listener reads the phase through a ref (kept in sync below).
  const phaseRef = useRef<Phase>("idle");
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  const timers = useRef<number[]>([]);
  // Asked for only while the passphrase field is on screen: its box lives under that field.
  const human = useTurnstile({ enabled: phase === "ask" || phase === "checking", bare: true });

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const dissolve = useCallback(() => {
    setPhase((p) => (p === "ask" || p === "checking" || p === "focus" ? "dissolve" : p));
    later(() => {
      setPhase("idle");
      setValue("");
      setProgress(0);
      setTrail([]);
    }, 480);
  }, []);

  // Follow the pointer anywhere on the page; only moves near the logo count.
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (phaseRef.current !== "idle") return;
      const box = anchorRef.current?.getBoundingClientRect();
      if (!box) return;
      const dx = e.clientX - (box.left + box.width / 2);
      const dy = e.clientY - (box.top + box.height / 2);
      const near = Math.hypot(dx, dy) <= GATE_OUTER;
      const now = performance.now();
      const state = tracker.current.push(dx, dy, now);
      if (!near) {
        setProgress((p) => (p === 0 ? p : 0));
        return;
      }
      setTrail((prev) => [...prev.filter((p) => now - p.t < TRAIL_MS), { x: dx, y: dy, t: now }].slice(-48));
      setProgress(state.progress);
      if (state.closed) {
        setPhase("focus");
        later(() => setPhase((p) => (p === "focus" ? "ask" : p)), 650);
      }
    };
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  // Fade the trail out when the pointer stops.
  useEffect(() => {
    if (!trail.length) return;
    const t = window.setTimeout(() => setTrail([]), TRAIL_MS);
    return () => window.clearTimeout(t);
  }, [trail]);

  // Close by itself if left open.
  useEffect(() => {
    if (phase !== "ask") return;
    const t = window.setTimeout(dissolve, IDLE_CLOSE_MS);
    return () => window.clearTimeout(t);
  }, [phase, value, human.status, dissolve]);

  const submit = async () => {
    if (phase !== "ask" || !value) return;
    // Cloudflare is waiting for a click on its box: Enter does nothing until then
    // (the box under the field is the only hint — the gate stays silent).
    if (human.status === "click") return;
    setPhase("checking");
    try {
      // Without a token the server refuses silently, like a wrong passphrase.
      const user = await unlockSuperAdmin(value, await human.waitForToken(HUMAN_WAIT_MS));
      setPhase("granted");
      later(() => onUnlock(user), 520);
    } catch {
      dissolve();
    }
  };

  const drawing = phase === "idle" && progress > 0;
  const open = phase === "ask" || phase === "checking" || phase === "dissolve" || phase === "granted";
  const ringColor = phase === "granted" ? "#fbbf24" : "#22d3ee";
  const C = 2 * Math.PI * RING_R;
  const size = GATE_OUTER * 2;

  return (
    <div ref={anchorRef} data-testid="lens-gate" className="relative inline-flex items-center justify-center">
      {children}

      {/* The glowing stroke and the lens ring — decorative only. */}
      <svg
        aria-hidden
        width={size}
        height={size}
        viewBox={`${-GATE_OUTER} ${-GATE_OUTER} ${size} ${size}`}
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-visible"
      >
        <defs>
          <linearGradient id="hl-lens-trail" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor="#fbbf24" />
          </linearGradient>
        </defs>
        {trail.length > 1 && phase === "idle" && (
          <polyline
            points={trail.map((p) => `${p.x},${p.y}`).join(" ")}
            fill="none"
            stroke="url(#hl-lens-trail)"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ filter: "drop-shadow(0 0 6px rgba(34,211,238,0.8))" }}
          />
        )}
        {(drawing || phase !== "idle") && (
          <circle
            cx={0}
            cy={0}
            r={RING_R}
            fill="none"
            stroke={ringColor}
            strokeWidth={phase === "focus" || phase === "granted" ? 3 : 1.5}
            strokeDasharray={C}
            strokeDashoffset={phase === "idle" ? C * (1 - progress) : 0}
            transform="rotate(-90)"
            className={
              phase === "focus" || phase === "granted" ? "hl-lens-focus" : phase === "checking" ? "hl-lens-spin" : undefined
            }
            style={{
              opacity: phase === "dissolve" ? 0 : drawing ? 0.35 + progress * 0.5 : 0.95,
              transition: "opacity 450ms ease, stroke 300ms ease, stroke-dashoffset 120ms linear",
              filter: `drop-shadow(0 0 8px ${ringColor})`,
            }}
          />
        )}
      </svg>

      {open && (
        <div
          className="absolute left-1/2 top-[calc(100%+0.5rem)] z-20 w-52 transition-all duration-500"
          style={{
            opacity: phase === "dissolve" ? 0 : 1,
            filter: phase === "dissolve" ? "blur(6px)" : "none",
            transform: `translateX(-50%) scale(${phase === "dissolve" ? 0.92 : 1})`,
          }}
        >
          <input
            type="password"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            aria-label="Passphrase"
            value={value}
            disabled={phase !== "ask"}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void submit();
              }
              if (e.key === "Escape") dissolve();
            }}
            onBlur={() => {
              // A click on Cloudflare's box (it sits inside the gate) takes the
              // focus away too: that isn't "clicking away". Looked at a moment
              // later, once the browser has moved the focus.
              window.setTimeout(() => {
                if (phaseRef.current === "ask" && !anchorRef.current?.contains(document.activeElement)) dissolve();
              }, 0);
            }}
            placeholder="• • •"
            className="w-full rounded-full border border-cyan-400/40 bg-slate-950/85 px-4 py-1.5 text-center text-xs tracking-[0.4em] text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.25)] outline-none backdrop-blur-md placeholder:text-cyan-200/30 focus:border-amber-300/70"
          />
          {/* Nothing, unless Cloudflare wants a click. */}
          <div className="absolute left-1/2 top-[calc(100%+0.5rem)] -translate-x-1/2">{human.widget}</div>
        </div>
      )}
    </div>
  );
}
