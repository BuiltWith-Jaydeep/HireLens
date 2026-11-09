// The welcome loader on /signup: "Welcome" in four languages, then HireLens, once per browser session.
//
// It is a veil over a page that is already built and running: the form, its robot check and any error
// are underneath from the first frame, so the loader never delays or hides them. Any click, key press
// or Esc skips it. Under reduced motion there is no loader at all (and it is not marked as seen).
// Timing: 5 words x 280 ms, then a 100 ms fade = 1.5 s at most.

import { useEffect, useState } from "react";
import { prefersReducedMotion } from "../../lib/motion";

const WORDS = ["Welcome", "स्वागत है", "સ્વાગત છે", "வரவேற்கிறோம்", "HireLens"] as const;
const WORD_MS = 280;
const FADE_MS = 100;
const SEEN_KEY = "hl-welcome-seen";

function alreadySeen(): boolean {
  try {
    return sessionStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function markSeen() {
  try {
    sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Private mode: it simply plays again next visit.
  }
}

export function WelcomeLoader() {
  const [live] = useState(() => !prefersReducedMotion() && !alreadySeen());
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(!live);

  useEffect(() => {
    if (!live || gone) return;
    markSeen();
    const timers: number[] = [];
    const finish = () => {
      setLeaving(true);
      timers.push(window.setTimeout(() => setGone(true), FADE_MS));
    };
    for (let i = 1; i < WORDS.length; i++) timers.push(window.setTimeout(() => setIndex(i), i * WORD_MS));
    timers.push(window.setTimeout(finish, WORDS.length * WORD_MS));
    const skip = () => {
      timers.forEach((t) => window.clearTimeout(t));
      finish();
    };
    window.addEventListener("pointerdown", skip, { once: true });
    window.addEventListener("keydown", skip, { once: true });
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("pointerdown", skip);
      window.removeEventListener("keydown", skip);
    };
  }, [live, gone]);

  if (gone) return null;
  return (
    <div className={`hl-welcome${leaving ? " is-out" : ""}`} aria-hidden="true">
      <span key={index} className={`hl-welcome-word${index === WORDS.length - 1 ? " is-brand" : ""}`}>
        {WORDS[index]}
      </span>
    </div>
  );
}
