/** Fire the dawn burst: the stars push outward from a point (default the centre). NightSky listens. */
export const NIGHT_BURST_EVENT = "hl-night-burst";
export function burstNightSky(x?: number, y?: number) {
  window.dispatchEvent(new CustomEvent(NIGHT_BURST_EVENT, { detail: { x, y } }));
}
