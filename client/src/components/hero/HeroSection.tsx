import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import HeroCanvas from "./HeroCanvas";

/** "pending": hidden behind the intro; "play": rising in as the intro lifts away. */
export type HeroIntroState = "none" | "pending" | "play";

interface HeroSectionProps {
  onReplayIntro: () => void;
  intro?: HeroIntroState;
}

const riseDelay = (i: number) => ({ "--i": i }) as CSSProperties;

export default function HeroSection({ onReplayIntro, intro = "none" }: HeroSectionProps) {
  const introClass = intro === "none" ? "" : ` hero-intro hero-intro--${intro}`;
  return (
    <section className={`relative w-full min-h-screen bg-neutral-950 text-neutral-200 overflow-hidden${introClass}`}>
      {/* Background radial glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-cyan-500/10 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute top-1/3 left-1/3 w-[300px] h-[300px] bg-fuchsia-500/10 blur-[100px] rounded-full pointer-events-none" />

      {/* Glassmorphic Navbar */}
      <header className="hero-rise-nav absolute top-0 inset-x-0 z-50 border-b border-neutral-900/40 bg-neutral-950/50 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center">
            <img 
              src="/photoes/noBgColor.png" 
              alt="HireLens Logo" 
              className="h-8 w-auto object-contain" 
            />
          </div>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-neutral-400">
            <a href="#features" className="hover:text-white transition-colors">Features</a>
            <a href="#team" className="hover:text-white transition-colors">Team</a>
            <button 
              onClick={onReplayIntro} 
              className="hover:text-white transition-colors cursor-pointer bg-transparent border-none p-0 flex items-center gap-1.5 font-medium"
            >
              <svg className="w-4 h-4 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Watch Intro
            </button>
            <a href="#contact" className="hover:text-white transition-colors">Contact</a>
          </nav>

          <div className="flex items-center gap-4">
            <Link to="/login" className="text-sm font-medium text-neutral-300 hover:text-white transition-colors">
              Sign In
            </Link>
            <Link to="/signup" className="px-4 py-2 rounded-lg text-sm font-semibold bg-neutral-100 text-neutral-950 hover:bg-white transition-all hover:shadow-[0_0_15px_rgba(255,255,255,0.3)]">
              Get Started
            </Link>
          </div>
        </div>
      </header>

      {/* Dynamic sci-fi "Cyber Data Grid / Digital Matrix" background belt/band */}
      <div className="absolute top-0 left-0 w-full h-[520px] md:h-[620px] overflow-hidden pointer-events-none z-0">
        <HeroCanvas paused={intro === "pending"} />
        {/* Soft fading gradients to eliminate hard edges at top and bottom borders */}
        <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-neutral-950 to-transparent pointer-events-none" />
        <div className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-neutral-950 to-transparent pointer-events-none" />
      </div>

      {/* Hero Content */}
      <div className="relative z-10 max-w-5xl mx-auto px-6 pt-32 md:pt-44 flex flex-col items-center text-center pb-24">
        {/* Glowing Badge (wrapped so its pulse and the intro rise don't share one animation) */}
        <div className="hero-rise" style={riseDelay(0)}>
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-cyan-500/30 bg-cyan-950/30 text-cyan-300 text-xs font-semibold tracking-wide backdrop-blur-sm animate-pulse mb-8 shadow-[0_0_15px_rgba(6,182,212,0.15)]">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
            ✨ Introducing HireLens v1.0
          </div>
        </div>

        {/* Gradient Headline */}
        <h1 className="text-5xl md:text-7xl font-extrabold tracking-tight text-white leading-[1.1]">
          <span className="hero-line"><span style={riseDelay(1)}>Ditch the spreadsheets.</span></span>
          {intro === "none" && <br />}
          <span className="hero-line">
            <span style={riseDelay(2)}>
              <span className="bg-gradient-to-r from-cyan-400 via-sky-300 to-fuchsia-400 bg-clip-text text-transparent drop-shadow-sm">
                Hire faster.
              </span>
            </span>
          </span>
        </h1>

        {/* Subtitle */}
        <p style={riseDelay(3)} className="hero-rise mt-8 max-w-2xl text-lg md:text-xl text-neutral-400 leading-relaxed">
          HireLens transforms your messy tracking sheets into a streamlined,
          visual recruitment pipeline built for growing teams.
        </p>

        {/* CTA Buttons */}
        <div style={riseDelay(4)} className="hero-rise mt-10 flex flex-col sm:flex-row items-center gap-4 w-full sm:w-auto">
          <Link to="/signup" className="w-full sm:w-auto px-8 py-4 rounded-xl text-neutral-950 font-bold bg-gradient-to-r from-cyan-400 to-cyan-300 hover:from-cyan-300 hover:to-cyan-200 transition-all hover:scale-[1.02] active:scale-[0.98] shadow-[0_4px_20px_rgba(34,211,238,0.3)] text-center">
            Start Free Trial
          </Link>
          <button 
            onClick={onReplayIntro}
            className="w-full sm:w-auto px-8 py-4 rounded-xl text-white font-semibold bg-neutral-900/80 hover:bg-neutral-800 border border-neutral-800 hover:border-neutral-700 transition-all hover:scale-[1.02] active:scale-[0.98] backdrop-blur-sm flex items-center justify-center gap-2"
          >
            <svg className="w-5 h-5 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            Watch Intro
          </button>
        </div>


      </div>
    </section>
  );
}