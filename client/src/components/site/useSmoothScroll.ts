import { useEffect, useRef } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { prefersReducedMotion, setActiveLenis } from "./navigation";

/** Inertia scrolling for the marketing pages. Native scrolling under reduced motion. */
export function useSmoothScroll(paused = false) {
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const lenis = new Lenis({ autoRaf: true, lerp: 0.11 });
    lenisRef.current = lenis;
    setActiveLenis(lenis);
    return () => {
      setActiveLenis(null);
      lenisRef.current = null;
      lenis.destroy();
    };
  }, []);

  useEffect(() => {
    const lenis = lenisRef.current;
    if (!lenis) return;
    if (paused) lenis.stop();
    else lenis.start();
  }, [paused]);
}
