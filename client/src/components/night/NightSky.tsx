// The night sky of the auth screens: a living constellation (design-spec.md §4).
// Three depth layers with parallax, links only between similar depths, a cursor
// lens that brightens and threads the stars near it, light pulses along links.
// It pauses when the tab is hidden; under reduced motion it draws ONE still frame.
//
// Colours are not written here: the three tint stops are read from the CSS tokens
// `--sky-1/2/3` of the `[data-tint]` wrapper (night.css), so the palette lives in one place.

import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "../../lib/motion";
import { NIGHT_BURST_EVENT } from "./nightSkyBurst";

export type NightTint = "brand" | "candidate" | "recruiter" | "company" | "superadmin";


type Rgb = [number, number, number];
interface Star {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  r: number;
  ph: number;
  sp: number;
  g: number;
  X: number;
  Y: number;
}
interface Pulse {
  a: Star;
  b: Star;
  t: number;
  d: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const LENS = 190;
const TAU = Math.PI * 2;

/** The one place a colour string is built for the canvas. */
const paint = (c: Rgb, a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`; // token-ok: canvas colour from the sky tokens

function parseHex(raw: string, fallback: Rgb): Rgb {
  const h = raw.trim().replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return fallback;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function readStops(el: HTMLElement): Rgb[] {
  const cs = getComputedStyle(el);
  const fb: Rgb = [0, 201, 207];
  return [1, 2, 3].map((n) => parseHex(cs.getPropertyValue(`--sky-${n}`), fb));
}

export function NightSky({ tint = "brand" }: { tint?: NightTint }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduce = usePrefersReducedMotion();
  // The live engine hands the tint through here, so a tint change does not rebuild the stars.
  const retint = useRef<(() => void) | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const cv = canvasRef.current;
    const ctx = cv?.getContext("2d");
    if (!wrap || !cv || !ctx) return;

    let W = 0;
    let H = 0;
    let stars: Star[] = [];
    const pulses: Pulse[] = [];
    let stops = readStops(wrap);
    let target: Rgb[] = stops.map((c) => [...c] as Rgb);
    const ptr = { x: -1e4, y: -1e4, sx: -1e4, sy: -1e4, on: false, ox: 0, oy: 0 };
    let burst: { x: number; y: number; t: number } | null = null;
    let raf = 0;
    let last = 0;
    let lastPulse = 0;
    let running = false;

    // A soft glow sprite for the cursor lens, drawn once.
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 256;
    const sg = sprite.getContext("2d");
    if (sg) {
      const rg = sg.createRadialGradient(128, 128, 0, 128, 128, 128);
      const white: Rgb = [255, 255, 255];
      rg.addColorStop(0, paint(white, 0.1));
      rg.addColorStop(0.45, paint(white, 0.035));
      rg.addColorStop(1, paint(white, 0));
      sg.fillStyle = rg;
      sg.fillRect(0, 0, 256, 256);
    }

    const colorAt = (t: number): Rgb => {
      const k0 = clamp(t, 0, 1);
      const [a, b, k] = k0 < 0.5 ? [stops[0], stops[1], k0 / 0.5] : [stops[1], stops[2], (k0 - 0.5) / 0.5];
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    };

    function seed() {
      const n = Math.round(clamp((W * H) / 8200, 34, 175));
      stars = [];
      for (let i = 0; i < n; i++) {
        const r = Math.random();
        const z = r < 0.46 ? 0.28 : r < 0.82 ? 0.62 : 1; // far / mid / near
        stars.push({
          x: Math.random() * W,
          y: Math.random() * H,
          z,
          vx: (Math.random() - 0.5) * 0.16 * (0.45 + z),
          vy: (Math.random() - 0.5) * 0.16 * (0.45 + z),
          r: (0.55 + Math.random() * 0.85) * (0.75 + z * 1.05),
          ph: Math.random() * TAU,
          sp: 0.5 + Math.random() * 1.3,
          g: 0,
          X: 0,
          Y: 0,
        });
      }
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      cv!.width = Math.round(W * dpr);
      cv!.height = Math.round(H * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
      if (!running) draw(performance.now(), 0);
    }

    function draw(now: number, dt: number) {
      const c = ctx!;
      c.clearRect(0, 0, W, H);
      for (let s = 0; s < 3; s++) for (let k = 0; k < 3; k++) stops[s][k] += (target[s][k] - stops[s][k]) * Math.min(1, 0.05 * (dt || 20));
      if (ptr.on) {
        if (ptr.sx < -1e3) {
          ptr.sx = ptr.x;
          ptr.sy = ptr.y;
        }
        ptr.sx += (ptr.x - ptr.sx) * 0.12 * (dt || 1);
        ptr.sy += (ptr.y - ptr.sy) * 0.12 * (dt || 1);
      }
      const tox = ptr.on ? (ptr.sx - W / 2) * -0.03 : 0;
      const toy = ptr.on ? (ptr.sy - H / 2) * -0.03 : 0;
      ptr.ox += (tox - ptr.ox) * 0.06 * (dt || 1);
      ptr.oy += (toy - ptr.oy) * 0.06 * (dt || 1);

      const t = now / 1000;
      let bk = 0;
      if (burst) {
        bk = (now - burst.t) / 1100;
        if (bk > 1) {
          burst = null;
          bk = 0;
        }
      }

      for (const n of stars) {
        if (dt) {
          n.x += n.vx * dt;
          n.y += n.vy * dt;
          if (burst) {
            const bx = n.x - burst.x;
            const by = n.y - burst.y;
            const bd = Math.sqrt(bx * bx + by * by) + 1;
            const push = (1 - bk) * (1 - bk) * 9 * n.z * dt;
            n.x += (bx / bd) * push;
            n.y += (by / bd) * push;
          }
          if (n.x < -40) n.x = W + 40;
          else if (n.x > W + 40) n.x = -40;
          if (n.y < -40) n.y = H + 40;
          else if (n.y > H + 40) n.y = -40;
        }
        n.X = n.x + ptr.ox * n.z;
        n.Y = n.y + ptr.oy * n.z;
        let gl = 0;
        if (ptr.on) {
          const dx = n.X - ptr.sx;
          const dy = n.Y - ptr.sy;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < LENS) {
            gl = 1 - d / LENS;
            gl = gl * gl * (3 - 2 * gl);
            if (dt) {
              n.x -= dx * gl * 0.004 * dt; // a gentle pull into focus
              n.y -= dy * gl * 0.004 * dt;
            }
          }
        }
        n.g += (gl - n.g) * 0.14 * (dt || 1);
      }

      // Links between neighbours of a similar depth.
      c.lineWidth = 0.8;
      for (let i = 0; i < stars.length; i++) {
        const n = stars[i];
        const col = colorAt(n.X / W);
        for (let j = i + 1; j < stars.length; j++) {
          const m = stars[j];
          if (Math.abs(n.z - m.z) > 0.4) continue;
          const L = 70 + 70 * Math.min(n.z, m.z);
          const ddx = n.X - m.X;
          if (ddx > L || ddx < -L) continue;
          const ddy = n.Y - m.Y;
          if (ddy > L || ddy < -L) continue;
          const dd = Math.sqrt(ddx * ddx + ddy * ddy);
          if (dd > L) continue;
          const a = (1 - dd / L) * (0.08 + 0.17 * Math.min(n.z, m.z)) * (1 + 3.2 * Math.max(n.g, m.g));
          if (a < 0.012) continue;
          c.strokeStyle = paint(col, Math.min(0.75, a));
          c.beginPath();
          c.moveTo(n.X, n.Y);
          c.lineTo(m.X, m.Y);
          c.stroke();
        }
      }

      // Light pulses travelling along links: signals moving through the network.
      if (dt && !reduce && now - lastPulse > (W < 700 ? 1100 : 650)) {
        lastPulse = now;
        const a0 = stars[(Math.random() * stars.length) | 0];
        let best: Star | null = null;
        let bd2 = 1e9;
        for (const m of stars) {
          if (m === a0 || Math.abs(m.z - a0.z) > 0.4) continue;
          const qx = m.X - a0.X;
          const qy = m.Y - a0.Y;
          const q = qx * qx + qy * qy;
          if (q < bd2 && q > 400) {
            bd2 = q;
            best = m;
          }
        }
        if (best && bd2 < 140 * 140) pulses.push({ a: a0, b: best, t: now, d: 900 + Math.random() * 900 });
      }
      for (let i = pulses.length - 1; i >= 0; i--) {
        const p = pulses[i];
        const k = (now - p.t) / p.d;
        if (k >= 1) {
          pulses.splice(i, 1);
          continue;
        }
        const e = k * k * (3 - 2 * k);
        const px = p.a.X + (p.b.X - p.a.X) * e;
        const py = p.a.Y + (p.b.Y - p.a.Y) * e;
        const fade = Math.sin(k * Math.PI);
        c.fillStyle = paint(colorAt(px / W), 0.22 * fade);
        c.beginPath();
        c.arc(px, py, 5.5, 0, TAU);
        c.fill();
        c.fillStyle = paint([255, 255, 255], 0.85 * fade);
        c.beginPath();
        c.arc(px, py, 1.4, 0, TAU);
        c.fill();
      }

      // Stars.
      for (const n of stars) {
        const cc = colorAt(n.X / W);
        const tw = reduce ? 0.8 : 0.62 + 0.38 * Math.sin(t * n.sp + n.ph);
        const al = Math.min(1, (0.28 + 0.6 * n.z) * tw + n.g * 0.9);
        const rr = n.r * (1 + n.g * 1.25);
        if (n.z === 1 || n.g > 0.15) {
          c.fillStyle = paint(cc, al * 0.16);
          c.beginPath();
          c.arc(n.X, n.Y, rr * 3.2, 0, TAU);
          c.fill();
        }
        c.fillStyle = n.g > 0.5 ? paint([(cc[0] + 255) / 2, (cc[1] + 255) / 2, (cc[2] + 255) / 2], al) : paint(cc, al);
        c.beginPath();
        c.arc(n.X, n.Y, rr, 0, TAU);
        c.fill();
      }

      // The lens itself: a soft bloom, a faint rim, threads to the stars in focus.
      if (ptr.on && !reduce) {
        c.globalCompositeOperation = "lighter";
        c.drawImage(sprite, ptr.sx - LENS, ptr.sy - LENS, LENS * 2, LENS * 2);
        c.globalCompositeOperation = "source-over";
        c.strokeStyle = paint([255, 255, 255], 0.045);
        c.lineWidth = 1;
        c.beginPath();
        c.arc(ptr.sx, ptr.sy, LENS * 0.58, 0, TAU);
        c.stroke();
        const lc = colorAt(ptr.sx / W);
        let drawn = 0;
        for (let i = 0; i < stars.length && drawn < 7; i++) {
          const n = stars[i];
          if (n.g < 0.42 || n.z < 0.6) continue;
          drawn++;
          c.strokeStyle = paint(lc, 0.3 * n.g);
          c.beginPath();
          c.moveTo(ptr.sx, ptr.sy);
          c.lineTo(n.X, n.Y);
          c.stroke();
        }
      }
    }

    function frame(now: number) {
      const dt = last ? Math.min(3, (now - last) / 16.667) : 1;
      last = now;
      draw(now, dt);
      raf = requestAnimationFrame(frame);
    }
    function start() {
      if (running || reduce) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    }
    function stop() {
      running = false;
      cancelAnimationFrame(raf);
    }

    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resize, 120);
    };
    const onMove = (e: PointerEvent) => {
      ptr.x = e.clientX;
      ptr.y = e.clientY;
      ptr.on = true;
    };
    const onLeave = () => {
      ptr.on = false;
      ptr.sx = ptr.sy = -1e4;
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    const onBurst = (e: Event) => {
      if (reduce) return; // no movement under reduced motion
      const d = (e as CustomEvent<{ x?: number; y?: number }>).detail ?? {};
      burst = { x: d.x ?? W / 2, y: d.y ?? H / 2, t: performance.now() };
    };

    retint.current = () => {
      target = readStops(wrap);
      if (reduce) {
        stops = target.map((c) => [...c] as Rgb);
        draw(performance.now(), 0);
      }
    };

    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", onLeave);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener(NIGHT_BURST_EVENT, onBurst);
    resize();
    start();

    return () => {
      stop();
      window.clearTimeout(resizeTimer);
      retint.current = null;
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(NIGHT_BURST_EVENT, onBurst);
    };
  }, [reduce]);

  // A new tint eases in (or, under reduced motion, snaps and redraws the still frame).
  useEffect(() => {
    retint.current?.();
  }, [tint]);

  return (
    <>
      <div ref={wrapRef} className="hl-sky" data-tint={tint} aria-hidden="true">
        <canvas ref={canvasRef} />
      </div>
      <div className="hl-horizon" aria-hidden="true" />
    </>
  );
}
