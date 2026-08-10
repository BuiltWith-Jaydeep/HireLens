import { useState } from "react";
import IntroGate from "../components/intro/IntroGate";
import HeroSection from "../components/hero/HeroSection";
import FeaturesSection from "../components/features/FeaturesSection";
import TeamSection from "../components/team/TeamSection";
import Section4 from "../components/section4/Section4";
import Footer from "../components/footer/Footer";

export default function LandingPage() {
  const [introDone, setIntroDone] = useState<boolean>(() => {
    return sessionStorage.getItem("hirelens_intro_seen") === "true";
  });
  const [isTransitioning, setIsTransitioning] = useState<boolean>(false);

  const handleIntroFinish = () => {
    sessionStorage.setItem("hirelens_intro_seen", "true");
    setIsTransitioning(true);
    setTimeout(() => {
      setIntroDone(true);
      setIsTransitioning(false);
    }, 1000);
  };

  const handleReplayIntro = () => {
    sessionStorage.removeItem("hirelens_intro_seen");
    setIntroDone(false);
  };

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-200 selection:bg-cyan-500/30 selection:text-cyan-200 antialiased relative">
      <HeroSection onReplayIntro={handleReplayIntro} />
      <FeaturesSection />
      <TeamSection />
      <Section4 />
      <Footer />
      {!introDone && <IntroGate onFinish={handleIntroFinish} isFading={isTransitioning} />}
    </main>
  );
}
