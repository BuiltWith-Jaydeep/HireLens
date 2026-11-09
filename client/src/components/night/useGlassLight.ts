import { useEffect, type RefObject } from "react";

/** The glass rim and sheen follow the pointer: sets --mx / --my on the element (rAF-throttled). */
export function useGlassLight(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let pending = false;
    let px = 0;
    let py = 0;
    const apply = () => {
      pending = false;
      const r = el.getBoundingClientRect();
      if (r.bottom < -200 || r.top > window.innerHeight + 200) return;
      el.style.setProperty("--mx", `${(px - r.left).toFixed(0)}px`);
      el.style.setProperty("--my", `${(py - r.top).toFixed(0)}px`);
    };
    const onMove = (e: PointerEvent) => {
      px = e.clientX;
      py = e.clientY;
      if (!pending) {
        pending = true;
        requestAnimationFrame(apply);
      }
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [ref]);
}
