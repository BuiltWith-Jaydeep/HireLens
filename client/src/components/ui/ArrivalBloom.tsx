// The dashboard's side of the dawn hand-off: a white bloom that fades off as the page rises.
// Shown only straight after a login's dawn (lib/arrival.ts), never on a reload, never under
// reduced motion (the auth side already did a 300 ms cross-fade). It cannot be clicked or focused.

import { useEffect, useState } from "react";
import { takeArrival } from "../../lib/arrival";
import { usePrefersReducedMotion } from "../../lib/motion";

export function ArrivalBloom() {
  const reduce = usePrefersReducedMotion();
  const [show, setShow] = useState(() => takeArrival());

  // The animation ends it; this timer is the net for a browser that skips animations.
  useEffect(() => {
    if (!show) return;
    const t = window.setTimeout(() => setShow(false), 1400);
    return () => window.clearTimeout(t);
  }, [show]);

  if (!show || reduce) return null;
  return <div className="hl-bloom" aria-hidden="true" onAnimationEnd={() => setShow(false)} />;
}
