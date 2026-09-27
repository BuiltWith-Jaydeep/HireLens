import { useState } from "react";
import IntroGate, { INTRO_SEEN_KEY } from "../components/intro/IntroGate";
import HeroSection, { type HeroIntroState } from "../components/hero/HeroSection";
import FeaturesSection from "../components/features/FeaturesSection";
import TeamSection from "../components/team/TeamSection";
import Section4 from "../components/section4/Section4";
import Footer from "../components/footer/Footer";

// "skipped": already seen this session, the page renders as-is.
type IntroState = "skipped" | "playing" | "revealing" | "done";

export default function LandingPage() {
  const [intro, setIntro] = useState<IntroState>(() =>
    sessionStorage.getItem(INTRO_SEEN_KEY) === "true" ? "skipped" : "playing"
  );

  const handleReplayIntro = () => {
    sessionStorage.removeItem(INTRO_SEEN_KEY);
    setIntro("playing");
  };

  const heroIntro: HeroIntroState =
    intro === "skipped" ? "none" : intro === "playing" ? "pending" : "play";

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-200 selection:bg-cyan-500/30 selection:text-cyan-200 antialiased relative">
      <HeroSection onReplayIntro={handleReplayIntro} intro={heroIntro} />
      {/* Heavy card videos wait until the intro has handed off */}
      <FeaturesSection deferMedia={intro === "playing" || intro === "revealing"} />
      <TeamSection />
      <Section4 />
      <Footer />
      {(intro === "playing" || intro === "revealing") && (
        <IntroGate onReveal={() => setIntro("revealing")} onFinish={() => setIntro("done")} />
      )}
    </main>
  );
}
