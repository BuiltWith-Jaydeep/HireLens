import { useEffect, useRef } from "react";

interface LensGridProps {
  /** Held while the intro covers the hero. */
  paused: boolean;
  /** The visitor's camera once they turn the lens on; null draws the idle field. */
  stream: MediaStream | null;
}

const BANDS = 14; // hue steps across the width (logo green → cyan → blue)
const LEVELS = 40; // brightness steps
const TINT = [
  [0, 251, 148],
  [0, 201, 207],
  [0, 165, 250],
];

function buildPalette() {
  const lut: string[] = [];
  for (let b = 0; b < BANDS; b++) {
    const t = (b / (BANDS - 1)) * 2;
    const i = Math.min(1, Math.floor(t));
    const f = t - i;
    const rgb = TINT[i].map((c, k) => c + (TINT[i + 1][k] - c) * f);
    for (let l = 0; l < LEVELS; l++) {
      const v = l / (LEVELS - 1);
      // a little white in the highlights so faces keep their shape
      const w = v * v * 70;
      // token-ok: generated colour ramp for the canvas lenses
      lut.push(`rgb(${rgb.map((c) => Math.min(255, Math.round(c * v * 0.92 + w))).join(",")})`);
    }
  }
  return lut;
}

/**
 * The hero's pixel grid. Idle, it is a slow field that lifts under the pointer; with a
 * camera stream it shows the visitor in pixels and lifts wherever they move.
 * One canvas, fixed-size buffers, no per-frame allocation, and it only runs on screen.
 */
export default function LensGrid({ paused, stream }: LensGridProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const pausedRef = useRef(paused);
  const liveRef = useRef(false);
  const syncRef = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    const ctx = canvas?.getContext("2d", { alpha: false });
    if (!canvas || !video || !ctx) return;
    const sample = document.createElement("canvas");
    const sctx = sample.getContext("2d", { willReadFrequently: true });
    const palette = buildPalette();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let W = 0;
    let H = 0;
    let cell = 24;
    let cols = 0;
    let rows = 0;
    let lum = new Float32Array(0);
    let elev = new Float32Array(0);
    let cam = new Float32Array(0); // last camera brightness per cell
    let move = new Float32Array(0); // decaying motion per cell
    let band = new Uint8Array(0);
    let raf = 0;
    let visible = true;
    let lastSample = 0;
    const pointer = { x: -1e4, y: -1e4 };

    const resize = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = canvas.width = Math.round(w * dpr);
      H = canvas.height = Math.round(h * dpr);
      const css = w < 640 ? 18 : Math.max(20, Math.min(30, w / 68));
      cell = Math.round(css * dpr);
      cols = Math.ceil(W / cell);
      rows = Math.ceil(H / cell);
      const n = cols * rows;
      lum = new Float32Array(n);
      elev = new Float32Array(n);
      cam = new Float32Array(n);
      move = new Float32Array(n);
      band = new Uint8Array(cols);
      for (let c = 0; c < cols; c++) band[c] = Math.min(BANDS - 1, Math.floor((c / cols) * BANDS));
      sample.width = cols;
      sample.height = rows;
      if (!raf) draw(performance.now());
    };

    const readCamera = (time: number) => {
      if (!sctx || video.readyState < 2 || time - lastSample < 33) return;
      lastSample = time;
      // cover-crop the video into the grid, mirrored like a mirror
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const scale = Math.max(cols / vw, rows / vh);
      const sw = cols / scale;
      const sh = rows / scale;
      sctx.setTransform(-1, 0, 0, 1, cols, 0);
      sctx.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, cols, rows);
      const data = sctx.getImageData(0, 0, cols, rows).data;
      for (let i = 0, p = 0; i < cam.length; i++, p += 4) {
        const l = (data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114) / 255;
        const d = Math.abs(l - cam[i]);
        move[i] = Math.max(move[i] * 0.86, Math.min(1, d * 7));
        cam[i] = l;
      }
    };

    const draw = (time: number) => {
      const live = liveRef.current;
      if (live) readCamera(time);
      const t = time * 0.001;
      const pc = pointer.x / cell;
      const pr = pointer.y / cell;
      const size = cell - Math.max(1, Math.round(cell * 0.1));

      // token-ok: canvas clear colour (= --dark-night)
      ctx.fillStyle = "#0a0a0a";
      ctx.fillRect(0, 0, W, H);

      for (let r = 0, i = 0; r < rows; r++) {
        // text sits bottom-left, so the field dims towards the bottom
        const fade = 1 - 0.55 * Math.max(0, (r / rows - 0.45) / 0.55);
        for (let c = 0; c < cols; c++, i++) {
          const dx = c - pc;
          const dy = r - pr;
          const glow = Math.exp(-(dx * dx + dy * dy) / 26);
          let target: number;
          let lift: number;
          if (live) {
            target = Math.min(0.86, Math.max(0, (cam[i] - 0.06) * 1.1)) * fade + glow * 0.15;
            lift = Math.max(move[i], glow * 0.7);
          } else {
            const wave = Math.sin(c * 0.21 + t * 0.5) * Math.sin(r * 0.27 - t * 0.37) + Math.sin((c + r) * 0.11 + t * 0.23);
            target = (0.1 + 0.075 * wave) * fade + glow * 0.5;
            lift = glow;
          }
          lum[i] += (target - lum[i]) * 0.2;
          elev[i] += (lift - elev[i]) * 0.16;

          const level = Math.min(LEVELS - 1, Math.round(lum[i] * (LEVELS - 1)));
          if (level < 2) continue;
          const x = c * cell;
          const y = r * cell;
          const e = elev[i] * cell * 0.55;
          const base = band[c] * LEVELS;
          if (e > 1) {
            // lifted cell: a darker block where it stood, the face shifted up-left
            ctx.fillStyle = palette[base + (level >> 1)];
            ctx.fillRect(x, y, size, size);
            ctx.fillStyle = palette[base + Math.min(LEVELS - 1, level + 5)];
            ctx.fillRect(Math.round(x - e * 0.6), Math.round(y - e), size, size);
          } else {
            ctx.fillStyle = palette[base + level];
            ctx.fillRect(x, y, size, size);
          }
        }
      }
    };

    const frame = (time: number) => {
      draw(time);
      raf = requestAnimationFrame(frame);
    };
    const sync = () => {
      const run = visible && !pausedRef.current && !document.hidden && (!reduced || liveRef.current);
      if (run && !raf) raf = requestAnimationFrame(frame);
      if (!run && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    syncRef.current = sync;

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const k = W / rect.width;
      pointer.x = (e.clientX - rect.left) * k;
      pointer.y = (e.clientY - rect.top) * k;
    };
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    const ro = new ResizeObserver(resize);
    io.observe(canvas);
    ro.observe(canvas);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", sync);
    resize();
    sync();

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  useEffect(() => {
    pausedRef.current = paused;
    syncRef.current();
  }, [paused]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    liveRef.current = !!stream;
    if (stream) video.play().catch(() => {});
    syncRef.current();
  }, [stream]);

  return (
    <>
      <canvas ref={canvasRef} className="lp-lens-canvas" aria-hidden />
      <video ref={videoRef} className="lp-lens-video" playsInline muted aria-hidden />
    </>
  );
}
