import { useEffect, useRef, useState } from "react";

interface SymbolParticle {
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  type: "+" | "*";
  baseSize: number;
  size: number;
  rotation: number;
  baseOpacity: number;
  opacity: number;
  phaseOffset: number;
  rotSpeed: number;
  targetScale: number;
  targetRotation: number;
}

export default function WorkSection() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mousePosRef = useRef({ x: -9999, y: -9999 });

  const [, setRevealProgress] = useState(0);
  const revealProgressRef = useRef(0);
  const currentRevealRef = useRef(0);

  // Track scroll position to trigger entrance flooding animation
  useEffect(() => {
    const handleScroll = () => {
      const section = sectionRef.current;
      if (!section) return;

      const rect = section.getBoundingClientRect();
      const windowHeight = window.innerHeight;

      // Calculate progress (0 when section enters, 1 when section occupies screen)
      const progress = Math.min(1, Math.max(0, (windowHeight - rect.top) / windowHeight));
      setRevealProgress(progress);
      revealProgressRef.current = progress;
    };

    window.addEventListener("scroll", handleScroll);
    handleScroll(); // Trigger initial calculation

    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Main Canvas Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Create an offscreen canvas for stencil masking
    const offscreen = document.createElement("canvas");
    const offCtx = offscreen.getContext("2d");
    if (!offCtx) return;

    let width = 0;
    let height = 0;
    let particles: SymbolParticle[] = [];
    let animationFrameId = 0;
    let isVisible = true;

    // Responsive spacing to adjust symbol density
    function resize() {
      if (!canvas || !ctx || !offCtx) return;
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

      offscreen.width = width * dpr;
      offscreen.height = height * dpr;
      offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

      initParticles();
    }

    function initParticles() {
      particles = [];
      const spacing = width > 768 ? 32 : 24;
      const cols = Math.ceil(width / spacing) + 1;
      const rows = Math.ceil(height / spacing) + 1;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const bx = c * spacing - 10 + (Math.random() * 6 - 3);
          const by = r * spacing - 10 + (Math.random() * 6 - 3);
          
          particles.push({
            baseX: bx,
            baseY: by,
            x: bx,
            y: by,
            type: Math.random() < 0.5 ? "+" : "*",
            baseSize: 4 + Math.random() * 2.5,
            size: 0,
            rotation: Math.random() * Math.PI * 2,
            baseOpacity: 0.15 + Math.random() * 0.5,
            opacity: 0,
            phaseOffset: Math.random() * 100,
            rotSpeed: (Math.random() - 0.5) * 0.015,
            targetScale: 1.0,
            targetRotation: 0
          });
        }
      }
    }

    function drawSymbol(cCtx: CanvasRenderingContext2D, p: SymbolParticle, opacityMultiplier = 1.0) {
      const opacity = p.opacity * opacityMultiplier;
      if (opacity <= 0) return;

      cCtx.save();
      cCtx.translate(p.x, p.y);
      cCtx.rotate(p.rotation);
      cCtx.strokeStyle = `rgba(255, 255, 255, ${opacity})`;
      cCtx.lineWidth = 1.25;
      cCtx.beginPath();

      if (p.type === "+") {
        cCtx.moveTo(-p.size, 0);
        cCtx.lineTo(p.size, 0);
        cCtx.moveTo(0, -p.size);
        cCtx.lineTo(0, p.size);
      } else {
        // Asterisk (6 branches)
        for (let i = 0; i < 3; i++) {
          const angle = (i * Math.PI) / 3;
          cCtx.moveTo(-p.size * Math.cos(angle), -p.size * Math.sin(angle));
          cCtx.lineTo(p.size * Math.cos(angle), p.size * Math.sin(angle));
        }
      }
      
      cCtx.stroke();
      cCtx.restore();
    }

    function updateAndRender(time: number) {
      if (!ctx || !canvas || !offCtx) return;

      // 1. Smoothly interpolate scroll reveal progress to simulate inertia
      currentRevealRef.current += (revealProgressRef.current - currentRevealRef.current) * 0.085;
      const reveal = currentRevealRef.current;

      // Dark background matching Section 3/neutral-950
      ctx.fillStyle = "#0a0a0a";
      ctx.fillRect(0, 0, width, height);

      // Define mouse boundary parameters
      const mouse = mousePosRef.current;
      const mouseRadius = 140;

      // 2. Update particle positions, rotation, scaling and interactive ripples
      for (const p of particles) {
        // Idle scaling undulation
        const undulate = 0.85 + 0.15 * Math.sin(time * 0.002 + p.phaseOffset);
        p.size = p.baseSize * p.targetScale * undulate;

        // Base continuous rotation
        p.rotation += p.rotSpeed;

        let targetX = p.baseX;
        let targetY = p.baseY;

        // Mouse displacement ripple (localized push + rapid rotation)
        if (mouse.x !== -9999 && mouse.y !== -9999) {
          const dx = p.baseX - mouse.x;
          const dy = p.baseY - mouse.y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < mouseRadius) {
            const force = (mouseRadius - dist) / mouseRadius;
            const pushX = (dx / (dist || 1)) * force * 35;
            const pushY = (dy / (dist || 1)) * force * 35;
            
            targetX = p.baseX + pushX;
            targetY = p.baseY + pushY;
            p.targetScale = 1.0 + force * 0.6;
            p.rotation += force * 0.15; // rapid spin near cursor
          } else {
            p.targetScale = 1.0;
          }
        } else {
          p.targetScale = 1.0;
        }

        // Interpolate symbol coordinates for smooth easing physics
        p.x += (targetX - p.x) * 0.12;
        p.y += (targetY - p.y) * 0.12;
      }

      const centerY = height / 2;

      // 3. Define fluid liquid bottom wave outline
      // Target wave fills the bottom 45% of the viewport at full scroll reveal
      const bottomWaveTarget = centerY + 80;
      const currentWaveY = height - reveal * (height - bottomWaveTarget);

      // 4. Render solid bottom fluid wave
      for (const p of particles) {
        // Fluid line oscillates over time
        const fluidWaveLine = currentWaveY + Math.sin(p.x * 0.005 + time * 0.003) * 24 + Math.cos(p.x * 0.002 - time * 0.001) * 14;

        if (p.y > fluidWaveLine) {
          // Linear fade-in as symbols enter from bottom
          const enterDistance = Math.min(100, p.y - fluidWaveLine) / 100;
          p.opacity = p.baseOpacity * enterDistance;
          drawSymbol(ctx, p, 0.7); // render directly on main canvas
        } else {
          p.opacity = 0;
        }
      }

      // 5. Render stencil masked text "Let's work together!"
      // Clear offscreen canvas
      offCtx.clearRect(0, 0, width, height);

      // Draw thick masked text
      const fontSize = Math.min(width * 0.088, 96);
      offCtx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
      offCtx.textAlign = "center";
      offCtx.textBaseline = "middle";
      offCtx.fillStyle = "white";
      offCtx.fillText("Let's work together!", width / 2, centerY - 20);

      // Change composition mode to clip symbols inside letters
      offCtx.globalCompositeOperation = "source-in";

      // Draw grid symbols within the text clip bounds (representing the shimmering, living fill)
      // Flooding threshold rises up from bottom based on reveal progress
      const floodThresholdY = height - reveal * height;

      for (const p of particles) {
        // Shimmering fill inside text
        const isInsideTextRegion = p.y < centerY + 120 && p.y > centerY - 160;
        if (isInsideTextRegion && p.y > floodThresholdY) {
          // Increase opacity and size slightly inside typography to highlight shape
          p.opacity = p.baseOpacity * 1.35;
          drawSymbol(offCtx, p, 1.0);
        }
      }

      // Restore composition mode
      offCtx.globalCompositeOperation = "source-over";

      // Overlay the offscreen canvas (the masked text) onto main canvas
      ctx.drawImage(offscreen, 0, 0, width, height);
    }

    function frame(time: number) {
      if (!isVisible) return;
      updateAndRender(time);
      animationFrameId = requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener("resize", resize);

    // IntersectionObserver - pauses rendering when not in viewport to save GPU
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

  const handleScrollDown = () => {
    window.scrollBy({
      top: window.innerHeight,
      behavior: "smooth"
    });
  };

  return (
    <section 
      ref={sectionRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative w-full h-screen bg-[#0a0a0a] overflow-hidden flex flex-col justify-center items-center"
    >
      
      {/* Background HTML5 Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block z-0" />

      {/* Accessible Title overlays (Screen-Reader Friendly) */}
      <div className="relative z-10 flex flex-col justify-center items-center text-center p-6 pointer-events-none select-none -mt-16 md:-mt-24">
        {/* Tagline */}
        <span className="text-cyan-400 text-xs md:text-sm font-semibold font-mono tracking-[0.35em] mb-4 select-none uppercase drop-shadow-[0_0_10px_rgba(6,182,212,0.3)]">
          IS YOUR BIG IDEA READY TO GO WILD?
        </span>

        {/* Screen-reader header */}
        <h2 className="sr-only">Let's work together!</h2>
      </div>

      {/* Center Scroll Button at the bottom visible fold */}
      <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-10 select-none">
        <button 
          onClick={handleScrollDown}
          className="px-7 py-3 rounded-full border border-neutral-800 bg-neutral-950/70 backdrop-blur-md text-[10px] font-bold tracking-[0.25em] text-neutral-400 hover:text-white hover:border-cyan-500/40 hover:shadow-[0_0_20px_rgba(6,182,212,0.2)] transition-all cursor-pointer flex items-center gap-3 group active:scale-95 duration-200"
        >
          <span>CONTINUE TO SCROLL</span>
          <svg className="w-3.5 h-3.5 text-cyan-400 group-hover:translate-y-0.5 transition-transform duration-300 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      </div>

    </section>
  );
}
