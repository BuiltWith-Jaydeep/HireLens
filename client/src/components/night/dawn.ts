// The dawn hand-off (design-spec.md section 4): the card brightens, the stars burst outward, light
// opens from the card and the night turns into the dashboard's lilac sky, then the caller navigates.
// Reduced motion: a 300 ms cross-fade, no burst, no ring.

import { burstNightSky } from "./nightSkyBurst";

/** The arrival bloom on the next page reads this flag once (set here, cleared there). */
export const DAWN_FLAG = "hl-dawn-arrival";

const MS = 900;
const MS_REDUCED = 300;

export const DAWN_LABEL = {
  candidate: "Opening your dashboard",
  recruiter: "Opening your hiring board",
  admin: "Opening your company dashboard",
  superadmin: "Opening HireLens control",
} as const;

/** Plays the dawn and resolves when the screen is fully light. Always resolves (never blocks a login). */
export function playDawn(opts: { from?: HTMLElement | null; label: string; reduce: boolean }): Promise<void> {
  // No matchMedia (an old browser, a test) = no motion to promise: the short cross-fade.
  const reduce = opts.reduce || typeof window.matchMedia !== "function";
  const root = document.querySelector<HTMLElement>(".hl-night");
  if (!root) return Promise.resolve();
  const r = opts.from?.getBoundingClientRect();
  const x = r ? r.left + r.width / 2 : window.innerWidth / 2;
  const y = r ? r.top + r.height / 2 : window.innerHeight / 2;

  const el = document.createElement("div");
  el.className = "hl-dawn";
  el.setAttribute("aria-hidden", "true");
  el.style.setProperty("--dx", `${x}px`);
  el.style.setProperty("--dy", `${y}px`);
  el.innerHTML = '<div class="hl-dawn-light"></div><div class="hl-dawn-ring"></div><div class="hl-dawn-label"></div>';
  (el.querySelector(".hl-dawn-label") as HTMLElement).textContent = opts.label;
  root.appendChild(el);

  try {
    sessionStorage.setItem(DAWN_FLAG, "1");
  } catch {
    // Private mode: the arrival simply has no bloom.
  }

  if (!reduce) {
    opts.from?.classList.add("is-dawning");
    burstNightSky(x, y);
  }
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      el.classList.add("is-on");
      window.setTimeout(resolve, reduce ? MS_REDUCED : MS);
    });
  });
}
