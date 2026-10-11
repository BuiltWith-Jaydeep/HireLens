// A KPI tile that points at a section of its own page scrolls there and
// flashes it, so the eye finds the thing behind the number.

import { toast } from "../../stores/uiStore";

export function scrollToSection(id: string): void {
  const el = document.getElementById(id);
  if (!el) {
    // Never a silent click (rules.md Rule 9.3): say why nothing moved.
    toast.info("Nothing more to show", "That part of the page is empty right now.");
    return;
  }
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  el.classList.remove("hl-flash");
  // Re-adding in the next frame restarts the animation when it is clicked again.
  requestAnimationFrame(() => {
    el.classList.add("hl-flash");
    window.setTimeout(() => el.classList.remove("hl-flash"), 1500);
  });
}
