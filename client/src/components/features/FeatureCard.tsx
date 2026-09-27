import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import type { PanInfo } from "framer-motion";

export interface FeatureData {
  id: number;
  title: string;
  description: string;
  videoSrc: string;
}

interface FeatureCardProps {
  feature: FeatureData;
  layout: "stack" | "grid";
  active: boolean;
  offset: number;
  onClick: () => void;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  /** Hold the video (no download, no playback) while the landing intro is on screen. */
  deferMedia?: boolean;
}

export default function FeatureCard({
  feature,
  layout,
  active,
  offset,
  onClick,
  onSwipeLeft,
  onSwipeRight,
  deferMedia = false
}: FeatureCardProps) {
  const isStack = layout === "stack";
  const videoRef = useRef<HTMLVideoElement>(null);
  const wasDeferredRef = useRef(false);

  // IntersectionObserver to pause video playback when off-screen to optimize performance
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (deferMedia) {
      wasDeferredRef.current = true;
      video.pause();
      return;
    }
    // A deferred video sat at preload="none"; start loading it now the intro is gone
    if (wasDeferredRef.current && video.readyState === 0) video.load();
    wasDeferredRef.current = false;

    let observer: IntersectionObserver | undefined;

    if ("IntersectionObserver" in window) {
      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            video.play().catch((err) => {
              console.log("Card video autoplay deferred:", err);
            });
          } else {
            video.pause();
          }
        },
        { threshold: 0.05 }
      );
      observer.observe(video);
    }

    return () => {
      if (observer) {
        observer.disconnect();
      }
    };
  }, [deferMedia]);

  // Stacking parameters for stacked deck view using Framer Motion animation values
  const getLayoutVariants = () => {
    if (!isStack) {
      return {
        x: 0,
        y: 0,
        scale: 1,
        rotate: 0,
        opacity: 1,
        filter: "blur(0px)",
      };
    }

    // Dismissed cards (offset < 0) - slide up/out of view completely
    if (offset < 0) {
      return {
        opacity: 0,
        x: 0,
        y: -180,      // Slide up out of view
        rotate: -6,   // Slight tilt
        scale: 0.9,
      };
    }

    // Active Card (offset === 0) - fully visible on top
    if (offset === 0) {
      return {
        opacity: 1,
        x: 0,
        y: 0,
        rotate: 0,
        scale: 1,
        filter: "blur(0px)",
      };
    }

    // Underneath cards (offset > 0) - shifted down and scaled down progressively
    // to form a physical pile-stacked deck depth peek at the bottom
    if (offset <= 3) {
      return {
        opacity: 1 - offset * 0.18,
        x: 0,
        y: offset * 18,            // shifted down
        rotate: 0,
        scale: 1 - offset * 0.04,   // scaled down progressively
        filter: `blur(${offset * 0.75}px)`, // depth of field blur
      };
    }

    // Deeper stacked cards (offset > 3) - hidden until they move up the pile
    return {
      opacity: 0,
      x: 0,
      y: 72,
      rotate: 0,
      scale: 0.84,
      filter: "blur(4px)",
    };
  };

  // Drag gestures props for stacked active card
  const dragProps = isStack && active ? {
    drag: "x" as const,
    dragConstraints: { left: 0, right: 0 },
    dragElastic: 0.65,
    onDragEnd: (_event: unknown, info: PanInfo) => {
      const swipeThreshold = 75;
      if (info.offset.x < -swipeThreshold && onSwipeLeft) {
        onSwipeLeft();
      } else if (info.offset.x > swipeThreshold && onSwipeRight) {
        onSwipeRight();
      }
    }
  } : {};

  return (
    <motion.div
      layoutId={`card-container-${feature.id}`}
      onClick={onClick}
      {...dragProps}
      animate={getLayoutVariants()}
      transition={{ 
        type: "spring", 
        stiffness: 300, 
        damping: 30,
        mass: 1
      }}
      style={{
        transformStyle: isStack ? "preserve-3d" : "flat",
        touchAction: isStack && active ? "none" : "auto", // prevent scrolling when dragging on mobile
        pointerEvents: !isStack || active ? "auto" : "none", // disable clicks for underlying stacked cards
        zIndex: 100 - offset,
      }}
      className={`
        w-full rounded-2xl overflow-hidden select-none
        border border-neutral-800/80 bg-neutral-950 transition-colors duration-300 transform-gpu
        ${isStack ? "absolute inset-0 m-auto h-[350px]" : "relative cursor-pointer h-[350px]"}
        ${active && isStack 
          ? "border-cyan-500/40 shadow-[0_0_30px_rgba(6,182,212,0.15)] ring-1 ring-cyan-500/20 cursor-grab active:cursor-grabbing" 
          : "hover:border-cyan-500/30 hover:bg-neutral-900/50 hover:-translate-y-1 hover:shadow-lg hover:shadow-cyan-500/5"
        }
      `}
    >
      {/* Background Autoplay Video spanning the entire card layout */}
      <video
        ref={videoRef}
        src={feature.videoSrc}
        autoPlay={!deferMedia}
        muted
        loop
        playsInline
        preload={deferMedia ? "none" : "auto"}
        className="absolute inset-0 w-full h-full object-cover opacity-75 select-none pointer-events-none z-0"
      />

      {/* Progressive "Clear-to-Blur" backdrop filter overlay */}
      <div 
        className="absolute inset-x-0 bottom-0 h-[180px] z-10 backdrop-blur-md pointer-events-none" 
        style={{
          maskImage: "linear-gradient(to top, black 30%, transparent 100%)",
          WebkitMaskImage: "linear-gradient(to top, black 30%, transparent 100%)"
        }}
      />

      {/* Progressive "Clear-to-Blue/Dark" color overlay (blends video bottom into dark cyan/blue text container) */}
      <div className="absolute inset-x-0 bottom-0 h-[180px] z-20 bg-gradient-to-t from-neutral-950 via-cyan-950/30 to-transparent pointer-events-none" />

      {/* Overlay border at the top of the text fade section to frame it subtly */}
      <div className="absolute inset-x-0 bottom-[180px] h-[1px] bg-gradient-to-r from-transparent via-cyan-500/10 to-transparent z-20 pointer-events-none" />

      {/* Bottom Content Area */}
      <div className="relative z-30 mt-auto p-6 md:p-8 flex flex-col justify-end h-[180px] pointer-events-none">
        <h3 className="text-neutral-100 font-bold text-xl mb-2 tracking-tight">
          {feature.title}
        </h3>
        <p className="text-neutral-400 text-sm md:text-base leading-relaxed">
          {feature.description}
        </p>
      </div>
    </motion.div>
  );
}
