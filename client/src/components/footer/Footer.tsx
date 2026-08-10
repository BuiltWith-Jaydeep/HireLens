import { useEffect, useRef, useState } from "react";
import "./Footer.css";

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

export default function Footer() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mousePosRef = useRef({ x: -9999, y: -9999 });

  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);
  const [, setRevealProgress] = useState(0);
  const revealProgressRef = useRef(0);
  const currentRevealRef = useRef(0);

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
      // Spacing selected to restrict active particle count between 120 and 185
      const spacing = width > 768 ? 74 : 52;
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
            baseSize: 4.0 + Math.random() * 2.5,
            size: 0,
            rotation: Math.random() * Math.PI * 2,
            baseOpacity: 0.12 + Math.random() * 0.38,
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
      
      // Cyan and blue holographic outlines matching the dark tech theme
      cCtx.strokeStyle = p.shape === "cross" || p.shape === "circle" 
        ? `rgba(6, 182, 212, ${p.opacity * 0.45})` 
        : `rgba(59, 130, 246, ${p.opacity * 0.45})`;
      cCtx.lineWidth = 1.25;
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

      // Pure Black background for the dark-themed final footer to blend seamlessly
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, width, height);

      const mouse = mousePosRef.current;
      const mouseRadius = 135;

      // Update particle physics, mouse repulsion, scaling and float drifts
      for (const p of particles) {
        // Floating organic drift to break grid lines completely
        const driftX = Math.sin(time * 0.0008 + p.phaseOffset) * 8;
        const driftY = Math.cos(time * 0.0008 + p.phaseOffset) * 8;

        const undulate = 0.85 + 0.15 * Math.sin(time * 0.002 + p.phaseOffset);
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
            const pushX = (dx / (dist || 1)) * force * 30;
            const pushY = (dy / (dist || 1)) * force * 30;
            
            targetX = p.baseX + driftX + pushX;
            targetY = p.baseY + driftY + pushY;
            p.targetScale = 1.0 + force * 0.5;
            p.rotation += force * 0.18; // spin rapidly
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
      const bottomWaveTarget = centerY + 130;
      const currentWaveY = height - reveal * (height - bottomWaveTarget);

      // Render flowing grid ocean / particle tide
      for (const p of particles) {
        // Horizon line behaves like fluid using multi-harmonic sine waves
        const fluidWaveLine = currentWaveY + 
          Math.sin(p.x * 0.0035 + time * 0.0015) * 30 + 
          Math.cos(p.x * 0.002 - time * 0.0008) * 15;

        const isInsideTextHeading = p.y < centerY + 240 && p.y > centerY - 80;

        if (p.y > fluidWaveLine) {
          // Bottom wave blocks: solid field
          const enterDistance = Math.min(100, p.y - fluidWaveLine) / 100;
          p.opacity = p.baseOpacity * enterDistance * 0.8;
          drawSymbol(ctx, p);
        } else if (isInsideTextHeading) {
          // Symbols inside typography: rise/flood from bottom as progress increases
          const floodThresholdY = height - reveal * height;
          if (p.y > floodThresholdY) {
            p.opacity = p.baseOpacity * 1.25;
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

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (email.trim()) {
      setSubscribed(true);
      setEmail("");
    }
  };

  return (
    <footer 
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative w-full bg-black text-neutral-300 border-t border-neutral-900/60 overflow-hidden flex flex-col justify-between pt-24 select-none transform-gpu-smooth z-10"
    >
      {/* Background Canvas showing symbol wave */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block z-0" />

      {/* Grid Pattern spanning the section wrapper */}
      <div className="absolute inset-0 select-none pointer-events-none opacity-40 footer-grid-cyber z-0" />
      <div className="absolute inset-0 bg-radial-at-c from-transparent via-transparent to-black pointer-events-none z-0" />

      {/* Upper Area: Premium Brand area & Footer Navigation Grid */}
      <div className="max-w-7xl mx-auto w-full px-6 relative z-20 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-16 pb-24 border-b border-neutral-900/60">
        
        {/* Left Side: Brand mark & Description */}
        <div className="lg:col-span-2 flex flex-col items-start gap-4">
          <div className="flex items-center gap-3">
            <img 
              src="/photoes/noBgColor.png" 
              alt="HireLens Brand Icon" 
              className="w-10 h-10 object-contain animate-float-logo"
            />
            <span className="text-xl font-bold tracking-tight text-white">
              HireLens
            </span>
          </div>
          <p className="text-neutral-400 text-sm max-w-sm leading-relaxed mt-2">
            Streamlining complex hiring workflows into visual talent intelligence grids. Experience modern team velocity with hardware-accelerated pipeline tools.
          </p>
        </div>

        {/* Center: Footer Navigation Links */}
        <div>
          <h4 className="text-xs uppercase font-mono font-bold tracking-widest text-neutral-500 mb-6">
            Platform
          </h4>
          <ul className="flex flex-col gap-3.5 text-sm font-medium">
            <li>
              <a href="#features" className="text-neutral-400 hover:text-cyan-400 transition-colors">
                Grid System
              </a>
            </li>
            <li>
              <a href="#security" className="text-neutral-400 hover:text-cyan-400 transition-colors">
                HireLens Security
              </a>
            </li>
            <li>
              <a href="#api" className="text-neutral-400 hover:text-cyan-400 transition-colors">
                Telemetry API
              </a>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-xs uppercase font-mono font-bold tracking-widest text-neutral-500 mb-6">
            Company
          </h4>
          <ul className="flex flex-col gap-3.5 text-sm font-medium">
            <li>
              <a href="#about" className="text-neutral-400 hover:text-cyan-400 transition-colors">
                Our Mission
              </a>
            </li>
            <li>
              <a href="#careers" className="text-neutral-400 hover:text-cyan-400 transition-colors">
                Careers
              </a>
            </li>
            <li>
              <a href="#philosophy" className="text-neutral-400 hover:text-cyan-400 transition-colors">
                Core Philosophy
              </a>
            </li>
          </ul>
        </div>

        {/* Right Side: Newsletter Signup Block */}
        <div className="flex flex-col items-start gap-4">
          <h4 className="text-xs uppercase font-mono font-bold tracking-widest text-neutral-500 mb-2">
            Subscribe to dispatch
          </h4>
          
          {subscribed ? (
            <div className="text-xs font-mono text-cyan-400 bg-cyan-950/30 border border-cyan-500/20 rounded-lg p-3 w-full">
              ✓ Successfully connected.
            </div>
          ) : (
            <form onSubmit={handleSubscribe} className="w-full flex flex-col gap-3">
              <div className="relative w-full border-b border-neutral-800 focus-within:border-cyan-400 transition-colors py-1.5 flex items-center">
                <input 
                  type="email" 
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter email address" 
                  required
                  className="bg-transparent text-sm w-full text-neutral-200 placeholder-neutral-500 focus:outline-none pr-8 font-medium"
                />
                <button 
                  type="submit" 
                  className="absolute right-0 text-neutral-400 hover:text-cyan-400 transition-colors cursor-pointer"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                  </svg>
                </button>
              </div>
              <p className="text-[10px] text-neutral-500 font-mono tracking-wide leading-normal">
                Receive key pipeline logs, security bulletins, and HireLens platform updates.
              </p>
            </form>
          )}
        </div>

      </div>

      {/* Bottom Area: Massive Stencil Masked brand typography */}
      <div 
        className="footer-stencil-container flex items-center justify-center py-8 w-full"
        style={{ mixBlendMode: "multiply" }}
      >
        <h2 className="text-[14vw] font-black uppercase text-white select-none pointer-events-none tracking-tighter leading-none text-center">
          HireLens
        </h2>
      </div>

    </footer>
  );
}
