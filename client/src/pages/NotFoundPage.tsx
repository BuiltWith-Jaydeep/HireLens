import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import "./NotFoundPage.css";

import { usePageMeta } from "../hooks/usePageMeta";
export default function NotFoundPage() {
  const [step, setStep] = useState<number>(0);
  const [logoError, setLogoError] = useState<boolean>(false);

  usePageMeta("404 – Page Not Found");

  useEffect(() => {
    // Timing sequence for animations
    // Step 0: Center 404 fades in (instant on load)
    
    // Step 1: Owl flies in from left (after 1.2s)
    const timer1 = setTimeout(() => {
      setStep(1);
    }, 1200);

    // Step 2: Owl lands, tilts head, and lens appears to inspect digit '0' (after 3.5s)
    const timer2 = setTimeout(() => {
      setStep(2);
    }, 3500);

    // Step 3: Bottom error card slides up (after 6.5s)
    const timer3 = setTimeout(() => {
      setStep(3);
    }, 6500);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
    };
  }, []);

  // Blinking eyes animation variants
  const blinkVariants = {
    blink: {
      scaleY: [1, 1, 0.1, 1, 1, 1, 0.1, 1, 1],
      transition: {
        duration: 4,
        repeat: Infinity,
        repeatDelay: 1.5,
        times: [0, 0.45, 0.47, 0.49, 0.51, 0.85, 0.87, 0.89, 1]
      }
    }
  };

  // Sparkles configuration
  const sparkles = [
    { id: 1, top: "25%", right: "20%", size: 16, delay: 0 },
    { id: 2, top: "35%", right: "15%", size: 8, delay: 1.5 },
    { id: 3, top: "50%", right: "22%", size: 12, delay: 0.7 },
  ];

  return (
    <div className="min-h-screen w-full bg-[#030712] text-neutral-200 overflow-hidden flex flex-col justify-between items-center py-8 relative font-outfit select-none">
      
      {/* Cinematic Background Glows */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[300px] h-[300px] md:w-[600px] md:h-[600px] rounded-full bg-cyan-500/10 blur-[100px] md:blur-[150px] pointer-events-none pulse-glow" />
      <div className="absolute top-1/4 left-1/4 w-[250px] h-[250px] rounded-full bg-blue-600/5 blur-[80px] md:blur-[120px] pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-[300px] h-[300px] rounded-full bg-indigo-900/10 blur-[100px] md:blur-[150px] pointer-events-none" />

      {/* 1. Header / Brand Logo */}
      <header className="w-full flex justify-center pt-2 pb-4 z-50">
        <Link to="/" className="flex items-center gap-3 transition hover:opacity-90 active:scale-95">
          <img 
            src="/photoes/logo.webp" 
            width={1200}
            height={310}
            alt="HireLens Logo" 
            className="h-10 w-auto object-contain" 
            onError={() => {
              setLogoError(true);
            }}
          />
          {(!logoError) ? null : (
            <span className="text-base font-black tracking-[0.25em] text-white">
              HIRELENS
            </span>
          )}
        </Link>
      </header>

      {/* 2. Decorative Twinkling Sparkles (Right Side) */}
      <div className="absolute inset-y-0 right-0 w-1/3 pointer-events-none overflow-hidden z-20">
        {sparkles.map((sparkle) => (
          <motion.div
            key={sparkle.id}
            initial={{ opacity: 0, scale: 0 }}
            animate={{ opacity: [0.2, 1, 0.2], scale: [0.8, 1.2, 0.8], rotate: [0, 90, 180] }}
            transition={{
              duration: 4,
              repeat: Infinity,
              delay: sparkle.delay,
              ease: "easeInOut"
            }}
            className="absolute text-cyan-400/70 drop-shadow-[0_0_8px_rgba(6,182,212,0.6)]"
            style={{ top: sparkle.top, right: sparkle.right }}
          >
            <svg width={sparkle.size} height={sparkle.size} viewBox="0 0 24 24" fill="none">
              <path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2L12 0Z" fill="currentColor" />
            </svg>
          </motion.div>
        ))}
      </div>

      {/* Floating dust particles for deep atmosphere */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {[...Array(6)].map((_, i) => (
          <motion.div
            key={i}
            className="absolute w-1 h-1 rounded-full bg-cyan-400/20"
            style={{
              top: `${15 + i * 15}%`,
              left: `${10 + (i * 17) % 80}%`,
            }}
            animate={{
              y: [0, -30, 0],
              x: [0, 15, -15, 0],
              opacity: [0.1, 0.5, 0.1],
            }}
            transition={{
              duration: 8 + i * 2,
              repeat: Infinity,
              ease: "easeInOut",
            }}
          />
        ))}
      </div>

      {/* 3. Main Composition (Owl + 404) */}
      <main className="flex-grow flex flex-col items-center justify-center w-full max-w-5xl px-4 z-30">
        <div className="flex flex-col md:flex-row items-center justify-center gap-8 md:gap-16 w-full max-w-4xl relative">
          
          {/* Owl Mascot Column */}
          <div className="w-52 h-52 flex items-center justify-center relative">
            <AnimatePresence>
              {step >= 1 && (
                <motion.div
                  initial={{ x: -400, y: 100, scale: 0.6, rotate: -25, opacity: 0 }}
                  animate={{ 
                    x: 0, 
                    y: 0, 
                    scale: 1, 
                    rotate: 0, 
                    opacity: 1 
                  }}
                  exit={{ opacity: 0 }}
                  transition={{ 
                    type: "spring",
                    stiffness: 45,
                    damping: 12,
                    mass: 1
                  }}
                  className="w-full h-full flex items-center justify-center"
                >
                  {/* Bobbing floating loop container (starts after landing) */}
                  <motion.div
                    animate={step >= 2 ? {
                      y: [0, -10, 0],
                    } : {}}
                    transition={{
                      duration: 4,
                      repeat: Infinity,
                      ease: "easeInOut"
                    }}
                    className="w-full h-full"
                  >
                    <svg viewBox="0 0 200 200" fill="none" className="w-full h-full filter drop-shadow-[0_15px_30px_rgba(0,0,0,0.5)]">
                      {/* Gradients */}
                      <defs>
                        <linearGradient id="owlBodyGrad" x1="100" y1="60" x2="100" y2="180" gradientUnits="userSpaceOnUse">
                          <stop offset="0%" stopColor="#1e293b" />
                          <stop offset="70%" stopColor="#0f172a" />
                          <stop offset="100%" stopColor="#020617" />
                        </linearGradient>
                        
                        <linearGradient id="owlBellyGrad" x1="100" y1="120" x2="100" y2="180" gradientUnits="userSpaceOnUse">
                          <stop offset="0%" stopColor="#334155" stopOpacity="0.4" />
                          <stop offset="100%" stopColor="#0891b2" stopOpacity="0.15" />
                        </linearGradient>

                        <radialGradient id="owlEyeGrad" cx="50%" cy="50%" r="50%">
                          <stop offset="0%" stopColor="#38bdf8" />
                          <stop offset="55%" stopColor="#0284c7" />
                          <stop offset="85%" stopColor="#0369a1" />
                          <stop offset="100%" stopColor="#0f172a" />
                        </radialGradient>

                        <linearGradient id="beakGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#fbbf24" />
                          <stop offset="100%" stopColor="#d97706" />
                        </linearGradient>
                      </defs>

                      {/* Left Wing */}
                      <motion.g
                        style={{ originX: "65px", originY: "115px" }}
                        animate={step === 1 ? {
                          rotate: [-35, 30, -35],
                        } : {
                          rotate: [0, 4, 0],
                        }}
                        transition={step === 1 ? {
                          repeat: Infinity,
                          duration: 0.22,
                          ease: "easeInOut"
                        } : {
                          repeat: Infinity,
                          duration: 3,
                          ease: "easeInOut"
                        }}
                      >
                        {/* Wing shape */}
                        <path d="M65,115 C45,100 15,120 25,150 C33,172 58,162 65,145 Z" fill="#1e293b" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
                        {/* Wing feathers detail */}
                        <path d="M55,122 C42,112 25,128 32,148" stroke="rgba(6,182,212,0.3)" strokeWidth="1.5" strokeLinecap="round" />
                        <path d="M58,135 C48,128 35,138 40,152" stroke="rgba(6,182,212,0.2)" strokeWidth="1.5" strokeLinecap="round" />
                      </motion.g>

                      {/* Right Wing */}
                      <motion.g
                        style={{ originX: "135px", originY: "115px" }}
                        animate={step === 1 ? {
                          rotate: [35, -30, 35],
                        } : {
                          rotate: [0, -4, 0],
                        }}
                        transition={step === 1 ? {
                          repeat: Infinity,
                          duration: 0.22,
                          ease: "easeInOut"
                        } : {
                          repeat: Infinity,
                          duration: 3,
                          ease: "easeInOut"
                        }}
                      >
                        {/* Wing shape */}
                        <path d="M135,115 C155,100 185,120 175,150 C167,172 142,162 135,145 Z" fill="#1e293b" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
                        {/* Wing feathers detail */}
                        <path d="M145,122 C158,112 175,128 168,148" stroke="rgba(6,182,212,0.3)" strokeWidth="1.5" strokeLinecap="round" />
                        <path d="M142,135 C152,128 165,138 160,152" stroke="rgba(6,182,212,0.2)" strokeWidth="1.5" strokeLinecap="round" />
                      </motion.g>

                      {/* Claws & Perch */}
                      <g>
                        {/* Branch / Perch */}
                        <path d="M40,185 L160,185" stroke="rgba(255,255,255,0.08)" strokeWidth="4" strokeLinecap="round" />
                        <path d="M60,185 C60,188 70,188 70,185" stroke="url(#beakGrad)" strokeWidth="3" strokeLinecap="round" />
                        <path d="M130,185 C130,188 140,188 140,185" stroke="url(#beakGrad)" strokeWidth="3" strokeLinecap="round" />
                      </g>

                      {/* Main Torso / Body */}
                      <path d="M55,120 C55,90 145,90 145,120 C145,160 130,180 100,180 C70,180 55,160 55,120 Z" fill="url(#owlBodyGrad)" stroke="rgba(255,255,255,0.08)" strokeWidth="1.5" />
                      
                      {/* Belly Panel */}
                      <path d="M70,130 C70,115 130,115 130,130 C130,158 120,172 100,172 C80,172 70,158 70,130 Z" fill="url(#owlBellyGrad)" />

                      {/* Soft Feather Patterns on Belly */}
                      <path d="M92,135 Q100,139 108,135" stroke="rgba(6,182,212,0.25)" strokeWidth="1.5" strokeLinecap="round" />
                      <path d="M82,143 Q90,147 98,143" stroke="rgba(6,182,212,0.25)" strokeWidth="1.5" strokeLinecap="round" />
                      <path d="M102,143 Q110,147 118,143" stroke="rgba(6,182,212,0.25)" strokeWidth="1.5" strokeLinecap="round" />
                      <path d="M92,151 Q100,155 108,151" stroke="rgba(6,182,212,0.2)" strokeWidth="1.5" strokeLinecap="round" />

                      {/* Animated Head Group (with tilting motion) */}
                      <motion.g
                        style={{ originX: "100px", originY: "95px" }}
                        animate={
                          step === 2 
                            ? { rotate: -12, y: -2 } 
                            : step >= 3 
                            ? { 
                                rotate: [-12, -8, -12, 5, 0, -12], 
                                y: [-2, 0, -2, 1, 0, -2] 
                              } 
                            : { rotate: 0, y: 0 }
                        }
                        transition={step >= 3 ? {
                          duration: 12,
                          repeat: Infinity,
                          ease: "easeInOut",
                          repeatType: "mirror"
                        } : {
                          type: "spring",
                          stiffness: 60,
                          damping: 10
                        }}
                      >
                        {/* Ears / Tufts */}
                        <path d="M50,80 C45,50 30,30 55,42 C70,36 130,36 145,42 C170,30 155,50 150,80 Z" fill="url(#owlBodyGrad)" stroke="rgba(255,255,255,0.08)" strokeWidth="1.5" />
                        
                        {/* Face Plate (Frosted Glass Mask) */}
                        <path d="M100,88 C100,68 62,68 62,88 C62,106 100,106 100,88 Z" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.05)" />
                        <path d="M100,88 C100,68 138,68 138,88 C138,106 100,106 100,88 Z" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.05)" />

                        {/* LEFT EYE */}
                        <g>
                          {/* Outer Eye Circle */}
                          <circle cx="78" cy="85" r="18" fill="url(#owlEyeGrad)" stroke="rgba(6,182,212,0.4)" strokeWidth="1.5" />
                          
                          {/* Eyelash/Brow highlight */}
                          <path d="M62,75 C70,68 86,68 94,75" stroke="rgba(255,255,255,0.2)" strokeWidth="2.5" strokeLinecap="round" />
                          
                          {/* Pupil & Iris details */}
                          <motion.g
                            animate={step >= 2 ? {
                              x: 3.5,
                              y: 1.5
                            } : {
                              x: 0,
                              y: 0
                            }}
                            transition={{ type: "spring", stiffness: 80, damping: 12 }}
                          >
                            {/* Dark Pupil */}
                            <circle cx="78" cy="85" r="9" fill="#0b0f19" />
                            {/* Inner Cyan Glow */}
                            <circle cx="78" cy="85" r="4" fill="#67e8f9" opacity="0.75" />
                            {/* Eye Shine Reflections */}
                            <circle cx="75" cy="82" r="3.5" fill="white" />
                            <circle cx="81.5" cy="88.5" r="1.5" fill="white" opacity="0.6" />
                          </motion.g>

                          {/* Blinking Eyelid Overlay */}
                          <g clipPath="url(#leftEyeClip)">
                            <clipPath id="leftEyeClip">
                              <circle cx="78" cy="85" r="18" />
                            </clipPath>
                            <motion.rect
                              x="55"
                              y="55"
                              width="46"
                              height="40"
                              fill="#1e293b"
                              style={{ originY: 0 }}
                              variants={blinkVariants}
                              animate="blink"
                            />
                          </g>
                        </g>

                        {/* RIGHT EYE */}
                        <g>
                          {/* Outer Eye Circle */}
                          <circle cx="122" cy="85" r="18" fill="url(#owlEyeGrad)" stroke="rgba(6,182,212,0.4)" strokeWidth="1.5" />
                          
                          {/* Eyelash/Brow highlight */}
                          <path d="M106,75 C114,68 130,68 138,75" stroke="rgba(255,255,255,0.2)" strokeWidth="2.5" strokeLinecap="round" />
                          
                          {/* Pupil & Iris details */}
                          <motion.g
                            animate={step >= 2 ? {
                              x: 3.5,
                              y: 1.5
                            } : {
                              x: 0,
                              y: 0
                            }}
                            transition={{ type: "spring", stiffness: 80, damping: 12 }}
                          >
                            {/* Dark Pupil */}
                            <circle cx="122" cy="85" r="9" fill="#0b0f19" />
                            {/* Inner Cyan Glow */}
                            <circle cx="122" cy="85" r="4" fill="#67e8f9" opacity="0.75" />
                            {/* Eye Shine Reflections */}
                            <circle cx="119" cy="82" r="3.5" fill="white" />
                            <circle cx="125.5" cy="88.5" r="1.5" fill="white" opacity="0.6" />
                          </motion.g>

                          {/* Blinking Eyelid Overlay */}
                          <g clipPath="url(#rightEyeClip)">
                            <clipPath id="rightEyeClip">
                              <circle cx="122" cy="85" r="18" />
                            </clipPath>
                            <motion.rect
                              x="99"
                              y="55"
                              width="46"
                              height="40"
                              fill="#1e293b"
                              style={{ originY: 0 }}
                              variants={blinkVariants}
                              animate="blink"
                            />
                          </g>
                        </g>

                        {/* Cute Beak */}
                        <path d="M95,89 Q100,87 105,89 C102,96 100,101 100,101 C100,101 98,96 95,89 Z" fill="url(#beakGrad)" />
                      </motion.g>
                    </svg>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 404 Hero Slabs Column */}
          <div className="relative flex items-center justify-center p-4">
            
            {/* Dark blurred duplicate shadow for depth (Layer behind) */}
            <div className="absolute inset-0 flex gap-4 md:gap-6 items-center justify-center pointer-events-none -z-10 translate-y-6 translate-x-2 blur-2xl opacity-40 select-none">
              <div className="w-24 h-36 md:w-32 md:h-48 rounded-3xl bg-cyan-600/30 flex items-center justify-center text-7xl md:text-8xl font-black text-black">4</div>
              <div className="w-24 h-36 md:w-32 md:h-48 rounded-3xl bg-cyan-600/30 flex items-center justify-center text-7xl md:text-8xl font-black text-black">0</div>
              <div className="w-24 h-36 md:w-32 md:h-48 rounded-3xl bg-cyan-600/30 flex items-center justify-center text-7xl md:text-8xl font-black text-black">4</div>
            </div>

            {/* Main Interactive Glassy 404 Slabs */}
            <div className="flex gap-4 md:gap-6 items-center justify-center z-10">
              
              {/* Digit '4' (Left) */}
              <motion.div
                initial={{ opacity: 0, y: 30, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 1, ease: "easeOut" }}
                className="glass-card w-24 h-36 md:w-32 md:h-48 rounded-3xl flex items-center justify-center float-slow relative overflow-hidden group hover:border-white/25"
              >
                <span className="text-7xl md:text-8xl font-extrabold chrome-text tracking-tight select-none">4</span>
                <div className="absolute inset-0 bg-gradient-to-t from-cyan-500/5 to-transparent pointer-events-none" />
              </motion.div>

              {/* Digit '0' (Center - Magnifiable) */}
              <div className="relative flex items-center justify-center">
                
                {/* Standard Base '0' */}
                <motion.div
                  initial={{ opacity: 0, y: 30, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 1, ease: "easeOut", delay: 0.15 }}
                  className="glass-card w-24 h-36 md:w-32 md:h-48 rounded-3xl flex items-center justify-center float-medium relative overflow-hidden group hover:border-white/25"
                >
                  <span className="text-7xl md:text-8xl font-extrabold chrome-text tracking-tight select-none">0</span>
                  <div className="absolute inset-0 bg-gradient-to-t from-cyan-500/5 to-transparent pointer-events-none" />
                </motion.div>

                {/* 5. Lens overlay - inspection action (Spawns in Step 2) */}
                <AnimatePresence>
                  {step >= 2 && (
                    <motion.div
                      initial={{ scale: 0, opacity: 0, x: -120, y: 40 }}
                      animate={{ 
                        scale: 1, 
                        opacity: 1,
                        x: [ -120, 0, 15, -10, 0 ], 
                        y: [ 40, -5, -20, 5, 0 ],
                      }}
                      transition={{ 
                        duration: 3.5, 
                        ease: "easeInOut",
                        times: [0, 0.4, 0.65, 0.85, 1]
                      }}
                      className="absolute z-30 w-32 h-32 md:w-40 md:h-40 pointer-events-none select-none"
                    >
                      {/* Interactive Float Container */}
                      <motion.div
                        animate={{
                          y: [0, -4, 0, 4, 0],
                          x: [0, 3, -3, 0, 0],
                        }}
                        transition={{
                          duration: 6,
                          repeat: Infinity,
                          ease: "easeInOut"
                        }}
                        className="w-full h-full relative"
                      >
                        {/* Metallic Ring Glass Lens */}
                        <div 
                          className="w-full h-full rounded-full border-[3px] md:border-4 border-slate-300 shadow-[0_0_25px_rgba(6,182,212,0.45),inset_0_0_15px_rgba(255,255,255,0.25)] flex items-center justify-center overflow-hidden backdrop-blur-[2px] relative"
                          style={{
                            background: "radial-gradient(circle at 35% 35%, rgba(255,255,255,0.25) 0%, rgba(255,255,255,0.04) 50%, rgba(6,182,212,0.12) 80%, rgba(6,182,212,0.3) 100%)",
                          }}
                        >
                          {/* 6. Magnified & Distorted '0' behind the lens */}
                          <span className="text-8xl md:text-9xl font-black text-cyan-200 drop-shadow-[0_0_18px_rgba(6,182,212,0.75)] select-none pointer-events-none scale-125 skew-x-3 rotate-3">
                            0
                          </span>

                          {/* Lens glare sweep */}
                          <motion.div 
                            className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/35 to-transparent -translate-x-full rotate-45"
                            animate={{ x: ["100%", "-100%"] }}
                            transition={{ repeat: Infinity, duration: 2.8, ease: "linear", repeatDelay: 1 }}
                          />

                          {/* Hotspot highlights */}
                          <div className="absolute top-5 left-7 w-2.5 h-2.5 rounded-full bg-white opacity-70 blur-[0.3px]" />
                          <div className="absolute bottom-6 right-8 w-1 h-1 rounded-full bg-cyan-300 opacity-55" />
                        </div>
                        
                        {/* Glass Handle */}
                        <div className="absolute -bottom-6 -left-6 w-3 h-10 md:w-4 md:h-12 lens-handle rounded-b-sm shadow-lg origin-top-right rotate-45" />
                      </motion.div>
                    </motion.div>
                  )}
                </AnimatePresence>

              </div>

              {/* Digit '4' (Right) */}
              <motion.div
                initial={{ opacity: 0, y: 30, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 1, ease: "easeOut", delay: 0.3 }}
                className="glass-card w-24 h-36 md:w-32 md:h-48 rounded-3xl flex items-center justify-center float-fast relative overflow-hidden group hover:border-white/25"
              >
                <span className="text-7xl md:text-8xl font-extrabold chrome-text tracking-tight select-none">4</span>
                <div className="absolute inset-0 bg-gradient-to-t from-cyan-500/5 to-transparent pointer-events-none" />
              </motion.div>

            </div>

          </div>

        </div>
      </main>

      {/* 7. Bottom Glassmorphic Error Message Card (Reveals in Step 3) */}
      <footer className="w-full flex justify-center px-4 pb-12 pt-6 min-h-[200px] z-40">
        <AnimatePresence>
          {step >= 3 && (
            <motion.div
              initial={{ y: 60, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 30, opacity: 0 }}
              transition={{ 
                type: "spring", 
                stiffness: 50, 
                damping: 15 
              }}
              className="w-full max-w-md p-8 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/10 shadow-[0_30px_60px_rgba(0,0,0,0.5),inset_0_1px_1px_rgba(255,255,255,0.1)] flex flex-col items-center text-center relative overflow-hidden"
            >
              {/* Outer decorative neon border animation */}
              <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-500/50 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-white/5 to-transparent" />

              {/* Title & Subtitle */}
              <h1 className="text-2xl font-bold tracking-tight text-white m-0 mb-2">
                Page not found
              </h1>
              
              <p className="text-sm md:text-base text-slate-400 font-normal leading-relaxed mb-6 max-w-sm">
                The link may be broken, or the page may have moved.
              </p>

              {/* Action Button */}
              <Link 
                to="/dashboard" 
                className="btn-sweep relative px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-semibold text-sm tracking-wide shadow-[0_4px_20px_rgba(6,182,212,0.3)] hover:shadow-[0_4px_25px_rgba(6,182,212,0.55)] transition-all duration-300 transform active:scale-95 flex items-center gap-2 border border-cyan-400/20 overflow-hidden"
              >
                <span>Back to Dashboard</span>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                </svg>
              </Link>
            </motion.div>
          )}
        </AnimatePresence>
      </footer>

    </div>
  );
}
