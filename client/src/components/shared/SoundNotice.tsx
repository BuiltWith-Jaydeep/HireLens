// The one-time "Sound is on" pill (docs/ui-sound-proposal.md).
//
// Sound is on by default, so the first visit says so rather than letting it be a
// surprise. It waits for the first real gesture — browsers block audio until then,
// so that gesture is also the first sound anyone hears — shows the pill beside it,
// and never shows it again on this device.

import { useEffect, useState } from "react";
import { isSoundOn, setSoundOn } from "../../lib/sound";
import { VolumeOffIcon } from "../ui/icons";

const SEEN_KEY = "hl-sound-seen";
const SHOW_MS = 6000;

function alreadySeen(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    // Blocked storage: treat it as seen, so it can never nag on every page.
    return true;
  }
}

function markSeen() {
  try {
    window.localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Nothing to do: it simply may show once more.
  }
}

export function SoundNotice() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (alreadySeen() || !isSoundOn()) return;
    const onFirstGesture = () => {
      markSeen();
      setShow(true);
    };
    // `once` — the listener removes itself after the first gesture.
    document.addEventListener("pointerdown", onFirstGesture, { once: true });
    document.addEventListener("keydown", onFirstGesture, { once: true });
    return () => {
      document.removeEventListener("pointerdown", onFirstGesture);
      document.removeEventListener("keydown", onFirstGesture);
    };
  }, []);

  useEffect(() => {
    if (!show) return;
    const t = window.setTimeout(() => setShow(false), SHOW_MS);
    return () => window.clearTimeout(t);
  }, [show]);

  if (!show) return null;

  return (
    <div
      role="status"
      className="hl-app pointer-events-none fixed bottom-4 left-4 z-toast max-w-[calc(100vw-2rem)]"
      style={{ background: "transparent" }}
    >
      <div className="glass-strong pointer-events-auto flex items-center gap-3 r-md px-4 py-3 elev-3">
        <p className="text-sm text-[var(--ink)]">HireLens makes a little sound.</p>
        <button
          type="button"
          onClick={() => {
            setSoundOn(false);
            setShow(false);
          }}
          className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-2)] underline underline-offset-2 transition-colors hover:text-[var(--ink)]"
        >
          <VolumeOffIcon size={16} aria-hidden /> Mute
        </button>
      </div>
    </div>
  );
}
