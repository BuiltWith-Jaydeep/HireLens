import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import IntroGate, { INTRO_SEEN_KEY } from "../components/intro/IntroGate";
import SiteNav from "../components/site/SiteNav";
import SiteFooter from "../components/site/SiteFooter";
import ClickEffects from "../components/site/ClickEffects";
import { LANDING_SECTIONS, scrollToSection } from "../components/site/navigation";
import { useSmoothScroll } from "../components/site/useSmoothScroll";
import Hero, { type HeroIntroState } from "../components/landing/Hero";
import Statement from "../components/landing/Statement";
import HowItWorks from "../components/landing/HowItWorks";
import Stories from "../components/landing/Stories";
import RoleDoors from "../components/landing/RoleDoors";
import Team from "../components/landing/Team";
import SignOff from "../components/landing/SignOff";
import "../components/landing/landing.css";

import { usePageMeta, DEFAULT_DESCRIPTION } from "../hooks/usePageMeta";
// "skipped": already seen this session, the page renders as-is.
type IntroState = "skipped" | "playing" | "revealing" | "done";

export default function LandingPage() {
  const [intro, setIntro] = useState<IntroState>(() =>
    sessionStorage.getItem(INTRO_SEEN_KEY) === "true" ? "skipped" : "playing"
  );
  const [section, setSection] = useState<string | undefined>();
  const location = useLocation();
  const introOpen = intro === "playing" || intro === "revealing";
  useSmoothScroll(introOpen);

  usePageMeta("HireLens — hiring, without the spreadsheet", DEFAULT_DESCRIPTION);

  const handleReplayIntro = () => {
    window.scrollTo(0, 0);
    sessionStorage.removeItem(INTRO_SEEN_KEY);
    setIntro("playing");
  };

  // Arriving from another page's "Team" / "Stories" link: jump once the intro is out of the way.
  const wanted = (location.state as { section?: string } | null)?.section;
  useEffect(() => {
    if (wanted && !introOpen) scrollToSection(wanted, true);
  }, [wanted, introOpen]);

  // Name of the section on screen, shown as the tag under the navbar.
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const label = LANDING_SECTIONS.find((s) => s.id === entry.target.id)?.label;
          if (entry.isIntersecting) setSection(label);
          else setSection((current) => (current === label ? undefined : current));
        }
      },
      { rootMargin: "-45% 0px -45% 0px" }
    );
    for (const s of LANDING_SECTIONS) {
      const el = document.getElementById(s.id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, []);

  const heroIntro: HeroIntroState = intro === "skipped" ? "none" : intro === "playing" ? "pending" : "play";

  return (
    <main className="lp">
      {/* the intro's hand-off styles (intro.css) target this wrapper's children */}
      <div className={heroIntro === "none" ? undefined : `hero-intro hero-intro--${heroIntro}`}>
        <SiteNav tag={section} onReplayIntro={handleReplayIntro} />
        <Hero onReplayIntro={handleReplayIntro} intro={heroIntro} />
      </div>
      <Statement />
      <HowItWorks />
      <Stories />
      <RoleDoors />
      <Team />
      <SignOff />
      <SiteFooter />
      <ClickEffects />
      {introOpen && <IntroGate onReveal={() => setIntro("revealing")} onFinish={() => setIntro("done")} />}
    </main>
  );
}
