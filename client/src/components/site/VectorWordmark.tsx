import { useEffect, useRef } from "react";

const CELL = 64; // lattice the three handles snap to
const TEXT = "hirelens";

/**
 * Giant wordmark whose solid letters turn into a dotted outline inside a soft disc
 * around the cursor, with three handle squares framing the pointer. Two SVG layers
 * and a CSS mask: pointer moves only write CSS variables and a few attributes.
 */
export default function VectorWordmark() {
  const rootRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const rig = rigRef.current;
    if (!root || !rig || !window.matchMedia("(pointer: fine)").matches) return;
    const squares = rig.querySelectorAll("rect");
    const lines = rig.querySelectorAll("line");
    let raf = 0;
    let px = 0;
    let py = 0;

    const draw = () => {
      raf = 0;
      root.style.setProperty("--wx", `${px}px`);
      root.style.setProperty("--wy", `${py}px`);
      // 2nd to 4th nearest lattice points, so the rig frames the pointer
      const gx = Math.round(px / CELL);
      const gy = Math.round(py / CELL);
      const near: Array<[number, number, number]> = [];
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          const x = (gx + dx) * CELL;
          const y = (gy + dy) * CELL;
          near.push([x, y, (x - px) ** 2 + (y - py) ** 2]);
        }
      near.sort((a, b) => a[2] - b[2]);
      for (let i = 0; i < 3; i++) {
        const [x, y] = near[i + 1];
        squares[i].setAttribute("x", String(x - 4));
        squares[i].setAttribute("y", String(y - 4));
        lines[i].setAttribute("x1", String(px));
        lines[i].setAttribute("y1", String(py));
        lines[i].setAttribute("x2", String(x));
        lines[i].setAttribute("y2", String(y));
      }
    };
    const onMove = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      px = e.clientX - r.left;
      py = e.clientY - r.top;
      root.dataset.live = "true";
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const onLeave = () => {
      root.dataset.live = "false";
    };
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  const text = (className: string) => (
    <svg viewBox="0 0 1000 200" className={className} preserveAspectRatio="xMidYMax meet" aria-hidden>
      <text x="500" y="176" textAnchor="middle" textLength="984" lengthAdjust="spacing">
        {TEXT}
      </text>
    </svg>
  );

  return (
    <div ref={rootRef} className="site-wordmark" data-live="false">
      {text("site-wordmark-solid")}
      {text("site-wordmark-dots")}
      <svg ref={rigRef} className="site-wordmark-rig" aria-hidden>
        <line />
        <line />
        <line />
        <rect width="8" height="8" />
        <rect width="8" height="8" />
        <rect width="8" height="8" />
      </svg>
    </div>
  );
}
