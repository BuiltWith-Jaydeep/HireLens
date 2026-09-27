import { useState } from "react";
import { LayoutGroup, motion } from "framer-motion";
import FeatureCard from "./FeatureCard";
import type { FeatureData } from "./FeatureCard";

const featuresList: FeatureData[] = [
  {
    id: 1,
    title: "Post a job in minutes",
    description: "No spreadsheet, no email thread. One form, live in your pipeline.",
    videoSrc: "/videos/feture-card/1feture-card.mp4"
  },
  {
    id: 2,
    title: "See every candidate in one board",
    description: "Drag a card from Applied to Interview. That's the whole update.",
    videoSrc: "/videos/feture-card/2feture-card.mp4"
  },
  {
    id: 3,
    title: "Score without losing the thread",
    description: "Rate and note each candidate right where their application lives.",
    videoSrc: "/videos/feture-card/3feture-card.mp4"
  },
  {
    id: 4,
    title: "Resume in, resume ready",
    description: "Candidates upload once, you open it from the same card.",
    videoSrc: "/videos/feture-card/4feture-card.mp4"
  },
  {
    id: 5,
    title: "Know who's stuck",
    description: "Spot candidates sitting in one stage too long, at a glance.",
    videoSrc: "/videos/feture-card/5feture-card.mp4"
  },
  {
    id: 6,
    title: "One dashboard per role",
    description: "Candidates see their status. Recruiters see their pipeline. Admins see everything.",
    videoSrc: "/videos/feture-card/6feture-card.mp4"
  }
];

export default function FeaturesSection({ deferMedia = false }: { deferMedia?: boolean }) {
  const [layoutMode, setLayoutMode] = useState<"stack" | "grid">("stack");
  const [activeIdx, setActiveIdx] = useState<number>(0);

  const handleNext = () => {
    if (activeIdx < featuresList.length) {
      setActiveIdx((prev) => {
        const nextVal = prev + 1;
        if (nextVal === featuresList.length) {
          // The moment the 6th (final) card is removed from the stack, 
          // wait for its exit animation to finish, then completely switch to grid mode.
          setTimeout(() => {
            setLayoutMode("grid");
          }, 450);
        }
        return nextVal;
      });
    }
  };

  const handleCardClick = (idx: number) => {
    if (layoutMode === "stack") {
      if (idx === activeIdx) {
        handleNext();
      }
    } else {
      // In grid mode, clicking any card collapses it back to stack mode
      setLayoutMode("stack");
      setActiveIdx(0);
    }
  };

  return (
    <section id="features" className="relative w-full py-28 bg-neutral-950 text-neutral-200 border-t border-neutral-900/60 overflow-hidden">
      {/* Background neon glows matching Hero Section aesthetics */}
      <div className="absolute top-1/2 left-1/4 -translate-y-1/2 w-[400px] h-[400px] bg-cyan-500/5 blur-[100px] rounded-full pointer-events-none" />
      <div className="absolute bottom-10 right-1/4 w-[400px] h-[400px] bg-fuchsia-500/5 blur-[120px] rounded-full pointer-events-none" />

      <div className="max-w-7xl mx-auto px-6 flex flex-col items-center">
        {/* Section Header */}
        <div className="text-center max-w-2xl mb-12">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-neutral-800 bg-neutral-900/40 text-neutral-400 text-xs font-semibold uppercase tracking-wider mb-4">
            ⚡ Powerful Features
          </div>
          <h2 className="text-4xl md:text-5xl font-extrabold tracking-tight text-white mb-5 leading-tight">
            Built for velocity.
            <br />
            Designed for clarity.
          </h2>
          
          {/* Helpful interactive instructions */}
          <p className="text-neutral-400 text-base md:text-lg leading-relaxed max-w-lg mx-auto">
            {layoutMode === "stack" ? (
              <span className="text-cyan-400 font-medium">
                Click or drag the active card, or use the navigation button below to see the next feature.
              </span>
            ) : (
              <span className="text-fuchsia-400 font-medium font-semibold">
                Awesome! You've unlocked all features. Click any card in the grid to stack them back.
              </span>
            )}
          </p>
        </div>

        {/* Layout container */}
        <LayoutGroup>
          <div className="w-full min-h-[500px] flex items-center justify-center relative">
            {layoutMode === "stack" ? (
              /* STACK MODE: CENTERED SWIPEABLE DECK */
              <div className="w-full max-w-4xl flex flex-col items-center">
                {/* Stack perspective wrapper container */}
                <div 
                  className="relative w-full max-w-[500px] h-[400px] mx-auto overflow-visible select-none"
                  style={{ 
                    perspective: "1200px",
                    transformStyle: "preserve-3d",
                  }}
                >
                  {featuresList.map((feature: FeatureData, idx: number) => (
                    <FeatureCard
                      key={feature.id}
                      feature={feature}
                      deferMedia={deferMedia}
                      layout="stack"
                      active={idx === activeIdx}
                      offset={idx - activeIdx}
                      onClick={() => handleCardClick(idx)}
                      onSwipeLeft={handleNext}
                      onSwipeRight={handleNext} // dragging in either direction advances
                    />
                  ))}
                </div>

                {/* Progress Indicators & Navigation Button */}
                <div className="flex flex-col items-center gap-6 mt-8 z-30 select-none">
                  {/* Dots */}
                  <div className="flex items-center gap-2">
                    {featuresList.map((_, idx: number) => (
                      <button
                        key={idx}
                        onClick={() => {
                          if (idx <= activeIdx) setActiveIdx(idx);
                        }}
                        className={`h-2.5 rounded-full transition-all cursor-pointer ${
                          idx === activeIdx 
                            ? "w-7 bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.5)]" 
                            : idx < activeIdx
                            ? "w-2.5 bg-neutral-600 hover:bg-neutral-500"
                            : "w-2.5 bg-neutral-800 hover:bg-neutral-700"
                        }`}
                      />
                    ))}
                  </div>

                  {/* Next Navigation Button */}
                  {activeIdx < featuresList.length && (
                    <button
                      onClick={handleNext}
                      className="px-6 py-2.5 rounded-xl text-sm font-semibold border border-cyan-500/30 bg-cyan-950/40 text-cyan-300 hover:bg-cyan-950/70 hover:border-cyan-400 hover:text-white transition-all shadow-[0_0_15px_rgba(6,182,212,0.15)] flex items-center gap-2 cursor-pointer active:scale-95 duration-200"
                    >
                      <span>{activeIdx === featuresList.length - 1 ? "Reveal Grid" : "Next Feature"}</span>
                      <svg className="w-4 h-4 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* GRID MODE: 3X2 RESPONSIVE GRID (Fades and scales in smoothly) */
              <motion.div 
                className="w-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 justify-items-center px-4 z-20"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.5, ease: "easeOut" }}
              >
                {featuresList.map((feature: FeatureData) => (
                  <FeatureCard
                    key={feature.id}
                    feature={feature}
                    deferMedia={deferMedia}
                    layout="grid"
                    active={false}
                    offset={0}
                    onClick={() => handleCardClick(0)} // reset to stack
                  />
                ))}
              </motion.div>
            )}
          </div>
        </LayoutGroup>
      </div>
    </section>
  );
}
