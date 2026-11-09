import { useEffect } from "react";

/** Lens focus (signups): the sky blurs up to `max` px while nothing is filled and sharpens to 0 as the form completes. p = 0..1. */
export function useLensFocus(p: number, max = 6) {
  useEffect(() => {
    const blur = (1 - Math.min(1, Math.max(0, p))) * max;
    document.documentElement.style.setProperty("--sky-blur", `${blur.toFixed(2)}px`);
  }, [p, max]);
  useEffect(
    () => () => {
      document.documentElement.style.removeProperty("--sky-blur");
    },
    []
  );
}
