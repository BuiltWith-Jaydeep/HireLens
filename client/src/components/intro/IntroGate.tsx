import { useEffect, useRef, useState } from "react";

const INTRO_SEEN_KEY = "hirelens_intro_seen";

interface IntroGateProps {
  onFinish: () => void;
  isFading?: boolean;
}

export default function IntroGate({ onFinish, isFading }: IntroGateProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isMuted, setIsMuted] = useState(true);

  useEffect(() => {
    if (sessionStorage.getItem(INTRO_SEEN_KEY) === "true") {
      onFinish();
    }
  }, [onFinish]);

  const finish = () => {
    if (videoRef.current) {
      videoRef.current.pause();
    }
    sessionStorage.setItem(INTRO_SEEN_KEY, "true");
    onFinish();
  };

  useEffect(() => {
    const video = videoRef.current;
    if (video && !isFading) {
      video.muted = isMuted;
      video.play().catch((err) => {
        console.error("Autoplay blocked or failed:", err);
      });
    }
  }, [isMuted, isFading]);

  useEffect(() => {
    if (isFading && videoRef.current) {
      videoRef.current.pause();
    }
  }, [isFading]);

  if (sessionStorage.getItem(INTRO_SEEN_KEY) === "true") return null;

  return (
    <div 
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black transition-all duration-1000 ease-in-out transform-gpu will-change-[opacity,transform] ${
        isFading ? "opacity-0 scale-105 pointer-events-none" : "opacity-100 scale-100"
      }`}
    >
      <video
        ref={videoRef}
        src="/videos/hirelens-intro.mp4"
        onEnded={finish}
        onError={(e) => {
          console.error("Video failed to play:", e);
          finish();
        }}
        className="w-full h-full object-cover transform-gpu"
        playsInline
        autoPlay
        muted={isMuted}
        preload="auto"
      />

      {/* Control overlay */}
      <div className="absolute inset-0 p-6 flex flex-col justify-between pointer-events-none">
        {/* Top bar controls */}
        <div className="flex justify-between items-center w-full pointer-events-auto">
          {/* Mute/Unmute Toggle */}
          <button
            onClick={() => setIsMuted(!isMuted)}
            className="flex items-center gap-2 px-4 py-2 rounded-full border border-neutral-800 bg-neutral-950/60 text-neutral-300 text-sm hover:border-neutral-700 hover:text-white transition-all backdrop-blur-sm shadow-lg cursor-pointer"
          >
            {isMuted ? (
              <>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                </svg>
                Unmute
              </>
            ) : (
              <>
                <svg className="w-4 h-4 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                </svg>
                Mute
              </>
            )}
          </button>

          {/* Skip Button in Top Right */}
          <button
            onClick={finish}
            className="flex items-center gap-1.5 px-5 py-2.5 rounded-full border border-cyan-500/30 bg-cyan-950/40 text-cyan-300 text-sm font-semibold tracking-wide hover:border-cyan-400 hover:text-cyan-200 transition-all backdrop-blur-sm shadow-[0_0_15px_rgba(6,182,212,0.2)] cursor-pointer"
          >
            Skip Intro
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}