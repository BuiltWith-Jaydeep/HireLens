import { useEffect, useRef, useState, type CSSProperties } from "react";
import { SiteLink } from "../site/SiteLink";
import LensGrid from "./LensGrid";

/** "pending": hidden behind the intro; "play": rising in as the intro lifts away. */
export type HeroIntroState = "none" | "pending" | "play";

type Lens = "off" | "asking" | "on" | "blocked";

interface HeroProps {
  onReplayIntro: () => void;
  intro: HeroIntroState;
}

const riseDelay = (i: number) => ({ "--i": i }) as CSSProperties;
const canUseCamera = () => !!navigator.mediaDevices?.getUserMedia && window.isSecureContext;

export default function Hero({ onReplayIntro, intro }: HeroProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const [lens, setLens] = useState<Lens>("off");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [supported] = useState(canUseCamera);

  const turnOn = async () => {
    setLens("asking");
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: "user" },
      });
      setStream(s);
      setLens("on");
    } catch {
      setLens("blocked");
    }
  };

  // The camera never outlives the hero: it stops on scroll-away, tab switch or unmount.
  useEffect(() => {
    if (!stream) return;
    const stop = () => {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
      setLens("off");
    };
    const io = new IntersectionObserver(([entry]) => !entry.isIntersecting && stop());
    if (sectionRef.current) io.observe(sectionRef.current);
    const onHide = () => document.hidden && stop();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onHide);
      stream.getTracks().forEach((track) => track.stop());
    };
  }, [stream]);

  const turnOff = () => {
    setStream(null);
    setLens("off");
  };

  return (
    <section ref={sectionRef} className="lp-hero">
      <LensGrid paused={intro === "pending"} stream={stream} />
      <div className="lp-hero-scrim" aria-hidden />

      <div className="lp-hero-content">
        <div className="lp-hero-copy">
          <h1 className="lp-hero-title">
            <span className="hero-line lp-hero-line">
              <span style={riseDelay(0)}>Ditch the spreadsheets.</span>
            </span>
            <span className="hero-line lp-hero-line">
              <span style={riseDelay(1)}>Hire faster.</span>
            </span>
          </h1>
          <p className="hero-rise lp-hero-sub" style={riseDelay(2)}>
            HireLens turns messy tracking sheets into one visual hiring pipeline that the candidate, the recruiter and
            the company can all see.
          </p>
          <div className="hero-rise lp-hero-actions" style={riseDelay(3)}>
            <SiteLink to="/signup" className="lp-btn lp-btn--go">
              Get started
            </SiteLink>
            <SiteLink to="/jobs" className="lp-btn">
              Browse jobs
            </SiteLink>
            <button type="button" className="lp-btn lp-btn--ghost" onClick={onReplayIntro}>
              Watch intro
            </button>
          </div>
        </div>

        {supported && (
          <div className="hero-rise lp-lens" style={riseDelay(4)} data-state={lens}>
            <button
              type="button"
              className="lp-lens-btn"
              onClick={lens === "on" ? turnOff : turnOn}
              disabled={lens === "asking"}
              aria-pressed={lens === "on"}
            >
              <span className="lp-lens-ring" aria-hidden />
              {lens === "on" ? "Turn off your lens" : lens === "asking" ? "Waiting for your browser" : "Turn on your lens"}
            </button>
            <p className="lp-lens-note" role="status">
              {lens === "blocked"
                ? "The camera is blocked. Allow it in your browser's site settings, then try again."
                : lens === "on"
                  ? "That's you, in pixels. Move and they lift."
                  : "See yourself through the lens. Stays in your browser, nothing is recorded."}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
