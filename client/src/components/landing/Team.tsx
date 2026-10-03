import { useEffect, useRef, useState } from "react";
import { createPortraitEngine, type PortraitEngine } from "./teamPortrait";

const TEAM = [
  { name: "Jaydeep Prajapati", role: "Executive", photo: "/photoes/team/jaydeep.webp" },
  { name: "Het Pagi", role: "Co Founder", photo: "/photoes/team/het.webp" },
  { name: "Harshil Lalluvadiya", role: "Head of Operation", photo: "/photoes/team/harshil.webp" },
];
const HOLD_MS = 8000;
const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ#$@&%*+?_";

/** Text that decodes into place whenever it changes. */
function Scramble({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.textContent = text;
      return;
    }
    let step = 0;
    const timer = window.setInterval(() => {
      step += 1 / 3;
      el.textContent = [...text]
        .map((ch, i) => (ch === " " || i < step ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]))
        .join("");
      if (step >= text.length) window.clearInterval(timer);
    }, 30);
    return () => window.clearInterval(timer);
  }, [text]);
  return <span ref={ref} aria-label={text}>{text}</span>;
}

/** The team, Lusion-style: dot portraits, a round cursor that steers, click to switch. */
export default function Team() {
  const [active, setActive] = useState(0);
  const [side, setSide] = useState<"prev" | "next">("next");
  const [inView, setInView] = useState(false);
  const [fallback, setFallback] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cursorRef = useRef<HTMLSpanElement>(null);
  const engineRef = useRef<PortraitEngine | null>(null);

  const step = (dir: number) => setActive((i) => (i + dir + TEAM.length) % TEAM.length);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    let engine: PortraitEngine | null = null;
    let cancelled = false;
    let visible = false;
    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        setInView(visible);
        engine?.setRunning(visible);
        // the engine (and the three photos) only load once the section is near
        if (visible && !engine && !cancelled) {
          createPortraitEngine(canvas, TEAM.map((m) => m.photo))
            .then((made) => {
              if (cancelled) return made?.destroy();
              if (!made) return setFallback(true);
              engine = engineRef.current = made;
              made.setRunning(visible);
            })
            .catch(() => setFallback(true));
        }
      },
      { rootMargin: "200px" }
    );
    io.observe(stage);
    return () => {
      cancelled = true;
      io.disconnect();
      engine?.destroy();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.show(active);
  }, [active]);

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    engineRef.current?.setPointer(x * 2 - 1, y * 2 - 1);
    if (cursorRef.current) cursorRef.current.style.transform = `translate3d(${e.clientX - r.left}px, ${e.clientY - r.top}px, 0)`;
    setSide(x < 0.5 ? "prev" : "next");
  };

  const member = TEAM[active];

  return (
    <section id="team" className="lp-team">
      <div
        ref={stageRef}
        className="lp-team-stage"
        onPointerMove={onMove}
        onPointerLeave={() => engineRef.current?.setPointer(0, 0)}
        onClick={() => step(side === "prev" ? -1 : 1)}
      >
        {fallback ? (
          <img className="lp-team-photo" src={member.photo} alt="" />
        ) : (
          <canvas ref={canvasRef} className="lp-team-canvas" aria-hidden />
        )}
        <span ref={cursorRef} className="lp-team-cursor" data-side={side} aria-hidden>
          <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.4">
            <path d="M4 12h16M14 6l6 6-6 6" />
          </svg>
        </span>
        <span className="lp-team-marks" aria-hidden />

        <p className="lp-team-count" aria-hidden>
          [[ <Scramble text={`00${active + 1}`} /> ]]
        </p>

        <div className="lp-team-who" aria-live="polite">
          <p className="lp-team-name"><Scramble text={member.name} /></p>
          <p className="lp-team-role"><Scramble text={member.role} /></p>
          <span className="lp-team-bar">
            <i
              key={active}
              style={{ animationDuration: `${HOLD_MS}ms`, animationPlayState: inView ? "running" : "paused" }}
              onAnimationEnd={() => step(1)}
            />
          </span>
        </div>

        <div className="lp-team-controls" onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => step(-1)} aria-label="Previous team member">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M20 12H4M10 6l-6 6 6 6" /></svg>
          </button>
          <button type="button" onClick={() => step(1)} aria-label="Next team member">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M4 12h16M14 6l6 6-6 6" /></svg>
          </button>
        </div>
      </div>

      <div className="lp-team-side">
        <h2 className="lp-team-title">Team</h2>
        <p className="lp-team-text">
          Three of us built HireLens: the product, the pipeline rules behind it and the page you are scrolling. We made
          it because every team we knew was still hiring out of a spreadsheet.
        </p>
      </div>
    </section>
  );
}
