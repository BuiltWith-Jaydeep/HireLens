import { useEffect, useRef, useState } from "react";
import "./Section4.css";

interface WaveSymbol {
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  shape: "circle" | "cross" | "square" | "triangle";
  baseSize: number;
  size: number;
  rotation: number;
  baseOpacity: number;
  opacity: number;
  phaseOffset: number;
  rotSpeed: number;
  targetScale: number;
}

export default function FooterCTA() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mousePosRef = useRef({ x: -9999, y: -9999 });

  const [, setRevealProgress] = useState(0);
  const revealProgressRef = useRef(0);
  const currentRevealRef = useRef(0);

  // Divide the headline into lines for visually strong typography stacking
  const lines = ["Let's work", "together!"];

  // Track window scroll to trigger floating animation reveal
  useEffect(() => {
    const handleScroll = () => {
      const container = containerRef.current;
      if (!container) return;

      const rect = container.getBoundingClientRect();
      const windowHeight = window.innerHeight;

      // Calculate progress (0 when section enters, 1 when section occupies screen)
      const progress = Math.min(1, Math.max(0, (windowHeight - rect.top) / windowHeight));
      setRevealProgress(progress);
      revealProgressRef.current = progress;
    };

    window.addEventListener("scroll", handleScroll);
    handleScroll();

    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Main Canvas Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let particles: WaveSymbol[] = [];
    let animationFrameId = 0;
    let isVisible = true;

    function resize() {
      if (!canvas || !ctx) return;
      const parent = canvas.parentElement;
      if (!parent) return;

      width = parent.clientWidth;
      height = parent.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      initParticles();
    }

    function initParticles() {
      particles = [];
      // Spacing selected to restrict active particle count between 150 and 250
      const spacing = width > 768 ? 64 : 44;
      const cols = Math.ceil(width / spacing) + 1;
      const rows = Math.ceil(height / spacing) + 1;

      const shapes: Array<"circle" | "cross" | "square" | "triangle"> = [
        "circle",
        "cross",
        "square",
        "triangle"
      ];

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const bx = c * spacing - 10 + (Math.random() * 6 - 3);
          const by = r * spacing - 10 + (Math.random() * 6 - 3);
          
          particles.push({
            baseX: bx,
            baseY: by,
            x: bx,
            y: by,
            shape: shapes[Math.floor(Math.random() * shapes.length)],
            baseSize: 4.5 + Math.random() * 3,
            size: 0,
            rotation: Math.random() * Math.PI * 2,
            baseOpacity: 0.15 + Math.random() * 0.45,
            opacity: 0,
            phaseOffset: Math.random() * 100,
            rotSpeed: (Math.random() - 0.5) * 0.015,
            targetScale: 1.0
          });
        }
      }
    }

    function drawSymbol(cCtx: CanvasRenderingContext2D, p: WaveSymbol) {
      if (p.opacity <= 0) return;

      cCtx.save();
      cCtx.translate(p.x, p.y);
      cCtx.rotate(p.rotation);
      
      // Dual-gradient colors for cyan/blue holographic outline shapes
      cCtx.strokeStyle = p.shape === "cross" || p.shape === "circle" 
        ? `rgba(6, 182, 212, ${p.opacity})` 
        : `rgba(59, 130, 246, ${p.opacity})`;
      cCtx.lineWidth = 1.35;
      cCtx.beginPath();

      if (p.shape === "circle") {
        cCtx.arc(0, 0, p.size, 0, Math.PI * 2);
      } else if (p.shape === "cross") {
        cCtx.moveTo(-p.size, 0);
        cCtx.lineTo(p.size, 0);
        cCtx.moveTo(0, -p.size);
        cCtx.lineTo(0, p.size);
      } else if (p.shape === "square") {
        cCtx.rect(-p.size * 0.85, -p.size * 0.85, p.size * 1.7, p.size * 1.7);
      } else if (p.shape === "triangle") {
        cCtx.moveTo(0, -p.size);
        cCtx.lineTo(p.size, p.size);
        cCtx.lineTo(-p.size, p.size);
        cCtx.closePath();
      }
      
      cCtx.stroke();
      cCtx.restore();
    }

    function updateAndRender(time: number) {
      if (!ctx || !canvas) return;

      // Smooth rise reveal progress (inertia)
      currentRevealRef.current += (revealProgressRef.current - currentRevealRef.current) * 0.075;
      const reveal = currentRevealRef.current;

      // Black background overlay
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, width, height);

      const mouse = mousePosRef.current;
      const mouseRadius = 145;

      // Update particle physics, mouse repulsion, scaling and float drifts
      for (const p of particles) {
        // Floating organic drift to break grid lines completely
        const driftX = Math.sin(time * 0.001 + p.phaseOffset) * 10;
        const driftY = Math.cos(time * 0.001 + p.phaseOffset) * 10;

        const undulate = 0.85 + 0.15 * Math.sin(time * 0.0022 + p.phaseOffset);
        p.size = p.baseSize * p.targetScale * undulate;
        p.rotation += p.rotSpeed;

        let targetX = p.baseX + driftX;
        let targetY = p.baseY + driftY;

        // Mouse displacement ripple (splash)
        if (mouse.x !== -9999 && mouse.y !== -9999) {
          const dx = p.baseX - mouse.x;
          const dy = p.baseY - mouse.y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < mouseRadius) {
            const force = (mouseRadius - dist) / mouseRadius;
            const pushX = (dx / (dist || 1)) * force * 35;
            const pushY = (dy / (dist || 1)) * force * 35;
            
            targetX = p.baseX + driftX + pushX;
            targetY = p.baseY + driftY + pushY;
            p.targetScale = 1.0 + force * 0.6;
            p.rotation += force * 0.22; // spin rapidly
          } else {
            p.targetScale = 1.0;
          }
        } else {
          p.targetScale = 1.0;
        }

        p.x += (targetX - p.x) * 0.1;
        p.y += (targetY - p.y) * 0.1;
      }

      const centerY = height / 2;

      // Target level of wave rises up from bottom based on scroll reveal progress
      const bottomWaveTarget = centerY + 90;
      const currentWaveY = height - reveal * (height - bottomWaveTarget);

      // Render flowing grid ocean / particle tide
      for (const p of particles) {
        // Horizon line behaves like fluid using multi-harmonic sine waves
        const fluidWaveLine = currentWaveY + 
          Math.sin(p.x * 0.0035 + time * 0.0018) * 35 + 
          Math.cos(p.x * 0.0018 - time * 0.0009) * 20 +
          Math.sin(p.x * 0.008 + time * 0.003) * 10;

        const isInsideTextHeading = p.y < centerY + 140 && p.y > centerY - 180;

        if (p.y > fluidWaveLine) {
          // Bottom wave blocks: solid field
          const enterDistance = Math.min(100, p.y - fluidWaveLine) / 100;
          p.opacity = p.baseOpacity * enterDistance * 0.85;
          drawSymbol(ctx, p);
        } else if (isInsideTextHeading) {
          // Symbols inside typography: rise/flood from bottom as progress increases
          const floodThresholdY = height - reveal * height;
          if (p.y > floodThresholdY) {
            p.opacity = p.baseOpacity * 1.35;
            drawSymbol(ctx, p);
          } else {
            p.opacity = 0;
          }
        } else {
          p.opacity = 0;
        }
      }
    }

    function frame(time: number) {
      if (!isVisible) return;
      updateAndRender(time);
      animationFrameId = requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener("resize", resize);

    // IntersectionObserver - Freezes rendering loop when offscreen
    const observer = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
        if (isVisible) {
          cancelAnimationFrame(animationFrameId);
          animationFrameId = requestAnimationFrame(frame);
        } else {
          cancelAnimationFrame(animationFrameId);
        }
      },
      { threshold: 0.05 }
    );
    observer.observe(canvas);

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener("resize", resize);
      observer.disconnect();
    };
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    mousePosRef.current.x = e.clientX - rect.left;
    mousePosRef.current.y = e.clientY - rect.top;
  };

  const handleMouseLeave = () => {
    mousePosRef.current.x = -9999;
    mousePosRef.current.y = -9999;
  };

  const handleScrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  };

  return (
    <div 
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative w-full h-screen bg-black overflow-hidden flex flex-col justify-center items-center select-none transform-gpu-smooth"
    >
      {/* Background Canvas showing symbol wave */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block z-0" />

      {/* Stencil Mask Text Layer (Mix blend mode cuts window shapes showing canvas) */}
      <div 
        className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-10 w-full"
        style={{
          backgroundColor: "#000000",
          mixBlendMode: "multiply"
        }}
      >
        <div className="flex flex-col items-center justify-center text-center select-none w-full max-w-7xl px-4">
          {lines.map((line, lineIdx) => {
            const characters = line.split("");
            return (
              <div 
                key={lineIdx} 
                className="flex flex-wrap justify-center leading-[0.9] pointer-events-auto select-none"
              >
                {characters.map((char, charIdx) => {
                  if (char === " ") return <span key={charIdx} className="w-4 md:w-8">&nbsp;</span>;
                  return (
                    <span 
                      key={charIdx} 
                      className="roll-char-container text-[12vw] md:text-[8vw] font-black uppercase text-white group cursor-default"
                    >
                      <span 
                        className="roll-char-wrapper"
                        style={{ transitionDelay: `${(lineIdx * 10 + charIdx) * 20}ms` }}
                      >
                        <span className="roll-char-item">{char}</span>
                        <span className="roll-char-item">{char}</span>
                      </span>
                    </span>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Accessible Title Tag */}
      <h2 className="sr-only">Lets work together!</h2>

      {/* Interactive CTA Link Button (Positioned outside multiply blend block to remain crisp & color-correct) */}
      <div className="absolute bottom-28 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
        <a 
          href="mailto:contact@hirelens.com"
          className="inline-flex items-center gap-3 px-8 py-3.5 rounded-full border border-cyan-500/30 bg-cyan-950/20 text-cyan-400 text-xs font-semibold uppercase tracking-[0.25em] hover:bg-cyan-500 hover:text-black hover:shadow-[0_0_25px_rgba(6,182,212,0.45)] active:scale-95 transition-all duration-300 pointer-events-auto cursor-pointer"
        >
          <span>Start a project</span>
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M14 5l7 7m0 0l-7 7m7-7H3" />
          </svg>
        </a>
      </div>

      {/* Centered Scroll Button at the bottom visible fold */}
      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-20 select-none pointer-events-auto">
        <button 
          onClick={handleScrollToTop}
          className="px-7 py-3 rounded-full border border-neutral-900 bg-neutral-950/70 backdrop-blur-md text-[9px] font-bold tracking-[0.25em] text-neutral-400 hover:text-white hover:border-cyan-500/40 hover:shadow-[0_0_20px_rgba(6,182,212,0.2)] transition-all cursor-pointer flex items-center gap-3 group active:scale-95 duration-200"
        >
          <span>BACK TO TOP</span>
          <svg className="w-3.5 h-3.5 text-cyan-400 group-hover:-translate-y-0.5 transition-transform duration-300 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 15l7-7 7 7" />
          </svg>
        </button>
      </div>
    </div>
  );
}
