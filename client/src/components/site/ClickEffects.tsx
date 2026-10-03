import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./navigation";

/** Crosshair burst wherever the visitor clicks or taps (four dashes shooting outward). */
export default function ClickEffects() {
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer || prefersReducedMotion()) return;
    const onClick = (e: MouseEvent) => {
      const hit = document.createElement("span");
      hit.className = "site-click";
      hit.style.left = `${e.clientX}px`;
      hit.style.top = `${e.clientY}px`;
      for (let i = 0; i < 4; i++) hit.appendChild(document.createElement("i"));
      hit.addEventListener("animationend", () => hit.remove(), { once: true });
      layer.appendChild(hit);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return <div ref={layerRef} className="site-click-layer" aria-hidden />;
}
