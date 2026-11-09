// The "dawn arrival" flag (design-spec.md section 9). The auth screens' dawn hand-off sets it
// (components/night/dawn.ts, same key) just before navigating; the role layout reads it ONCE to
// play a short white bloom that fades off the dashboard. A reload finds it already used.

export const ARRIVAL_FLAG = "hl-dawn-arrival";

let taken: boolean | null = null;

/** True once per page load, only straight after a dawn hand-off. Never throws. */
export function takeArrival(): boolean {
  if (taken !== null) return taken;
  try {
    taken = sessionStorage.getItem(ARRIVAL_FLAG) === "1";
    if (taken) sessionStorage.removeItem(ARRIVAL_FLAG);
  } catch {
    taken = false;
  }
  return taken;
}

/** Tests only: forget the cached answer. */
export function resetArrivalForTests() {
  taken = null;
}
