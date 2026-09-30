import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronUp, ArrowRight, Check } from "lucide-react";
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
      const spacing = width > 768 ? 72 : 52;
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
            baseSize: 3.5 + Math.random() * 2.2,
            size: 0,
            rotation: Math.random() * Math.PI * 2,
            baseOpacity: 0.10 + Math.random() * 0.28,
            opacity: 0,
            phaseOffset: Math.random() * 100,
            rotSpeed: (Math.random() - 0.5) * 0.012,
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
      
      cCtx.strokeStyle = p.shape === "cross" || p.shape === "circle" 
        ? `rgba(6, 182, 212, ${p.opacity * 0.4})` 
        : `rgba(59, 130, 246, ${p.opacity * 0.4})`;
      cCtx.lineWidth = 1.1;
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

      currentRevealRef.current += (revealProgressRef.current - currentRevealRef.current) * 0.075;
      const reveal = currentRevealRef.current;

      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, width, height);

      const mouse = mousePosRef.current;
      const mouseRadius = 140;

      for (const p of particles) {
        const driftX = Math.sin(time * 0.0007 + p.phaseOffset) * 8;
        const driftY = Math.cos(time * 0.0007 + p.phaseOffset) * 8;

        const undulate = 0.85 + 0.15 * Math.sin(time * 0.0018 + p.phaseOffset);
        p.size = p.baseSize * p.targetScale * undulate;
        p.rotation += p.rotSpeed;

        let targetX = p.baseX + driftX;
        let targetY = p.baseY + driftY;

        if (mouse.x !== -9999 && mouse.y !== -9999) {
          const dx = p.baseX - mouse.x;
          const dy = p.baseY - mouse.y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < mouseRadius) {
            const force = (mouseRadius - dist) / mouseRadius;
            const pushX = (dx / (dist || 1)) * force * 28;
            const pushY = (dy / (dist || 1)) * force * 28;
            
            targetX = p.baseX + driftX + pushX;
            targetY = p.baseY + driftY + pushY;
            p.targetScale = 1.0 + force * 0.45;
            p.rotation += force * 0.15;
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
      const bottomWaveTarget = centerY + 160;
      const currentWaveY = height - reveal * (height - bottomWaveTarget);

      for (const p of particles) {
        const fluidWaveLine = currentWaveY + 
          Math.sin(p.x * 0.0035 + time * 0.0014) * 30 + 
          Math.cos(p.x * 0.002 - time * 0.0007) * 15;

        if (p.y > fluidWaveLine - 100) {
          const enterDistance = Math.min(120, Math.max(0, p.y - (fluidWaveLine - 100))) / 120;
          p.opacity = p.baseOpacity * enterDistance * 0.7;
          drawSymbol(ctx, p);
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
      className="relative w-full bg-black text-neutral-300 border-t border-neutral-900/60 overflow-hidden flex flex-col justify-between select-none transform-gpu-smooth z-10 font-brand-body"
    >
      {/* Background Canvas showing symbol wave */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block z-0 pointer-events-none" />

      {/* Grid Pattern spanning the section wrapper */}
      <div className="absolute inset-0 select-none pointer-events-none opacity-40 footer-grid-cyber z-0" />
      <div className="absolute inset-0 bg-radial-at-c from-transparent via-transparent to-black pointer-events-none z-0" />

      {/* Upper Area: Minimalist "BACK TO TOP" control */}
      <div className="relative z-20 flex justify-center pt-12 pb-6">
        <button 
          onClick={handleScrollToTop}
          className="inline-flex items-center gap-2.5 px-6 py-2 rounded-full border border-neutral-800 bg-neutral-950/80 hover:bg-neutral-900 hover:border-neutral-700 text-neutral-400 hover:text-white text-[10px] font-mono font-semibold tracking-[0.2em] uppercase transition-all duration-300 group cursor-pointer active:scale-95"
          aria-label="Back to top"
        >
          <span>BACK TO TOP</span>
          <ChevronUp className="w-3.5 h-3.5 text-cyan-400 group-hover:-translate-y-0.5 transition-transform duration-200" />
        </button>
      </div>

      {/* Main Content Grid: Multi-column Spacious Layout with max-w-[1400px] */}
      <div className="max-w-[1400px] mx-auto w-full px-6 sm:px-8 lg:px-12 relative z-20 pt-8 pb-20">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-12">
          
          {/* Column 1: Brand & Platform Description (3 cols) */}
          <div className="lg:col-span-3 flex flex-col items-start gap-4 pr-4">
            <Link to="/" className="flex items-center gap-3 group">
              <img 
                src="/photoes/noBgColor.png" 
                alt="HireLens Brand Icon" 
                className="w-8 h-8 object-contain animate-float-logo"
              />
              <span className="text-xl font-bold tracking-tight text-white group-hover:text-cyan-400 transition-colors font-brand-display">
                HireLens
              </span>
            </Link>
            <p className="text-neutral-400 text-sm leading-relaxed max-w-sm mt-1 font-brand-body">
              Streamlining complex hiring workflows into visual talent intelligence grids. Experience modern team velocity with hardware-accelerated pipeline tools.
            </p>
          </div>

          {/* Column 2: Platform Links (2 cols) */}
          <div className="lg:col-span-2 flex flex-col">
            <h4 className="text-[11px] uppercase font-bold tracking-[0.2em] text-neutral-400 mb-5 font-brand-display">
              Platform
            </h4>
            <ul className="flex flex-col gap-3.5 text-[13.5px]">
              <li>
                <a href="#features" className="text-neutral-400 hover:text-white transition-colors">
                  Grid System
                </a>
              </li>
              <li>
                <a href="#features" className="text-neutral-400 hover:text-white transition-colors">
                  Pipeline Intelligence
                </a>
              </li>
              <li>
                <a href="#security" className="text-neutral-400 hover:text-white transition-colors">
                  HireLens Security
                </a>
              </li>
              <li>
                <a href="#api" className="text-neutral-400 hover:text-white transition-colors">
                  Telemetry API
                </a>
              </li>
              <li>
                <Link to="/jobs" className="text-neutral-400 hover:text-white transition-colors">
                  Public Job Board
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Company Links (2 cols) */}
          <div className="lg:col-span-2 flex flex-col">
            <h4 className="text-[11px] uppercase font-bold tracking-[0.2em] text-neutral-400 mb-5 font-brand-display">
              Company
            </h4>
            <ul className="flex flex-col gap-3.5 text-[13.5px]">
              <li>
                <a href="#about" className="text-neutral-400 hover:text-white transition-colors">
                  Our Mission
                </a>
              </li>
              <li>
                <a href="#team" className="text-neutral-400 hover:text-white transition-colors">
                  Leadership Team
                </a>
              </li>
              <li>
                <a href="#careers" className="text-neutral-400 hover:text-white transition-colors">
                  Careers
                </a>
              </li>
              <li>
                <a href="#philosophy" className="text-neutral-400 hover:text-white transition-colors">
                  Core Philosophy
                </a>
              </li>
              <li>
                <a href="#contact" className="text-neutral-400 hover:text-white transition-colors">
                  Contact Us
                </a>
              </li>
            </ul>
          </div>

          {/* Column 4: Resources / Support (2 cols) */}
          <div className="lg:col-span-2 flex flex-col">
            <h4 className="text-[11px] uppercase font-bold tracking-[0.2em] text-neutral-400 mb-5 font-brand-display">
              Resources
            </h4>
            <ul className="flex flex-col gap-3.5 text-[13.5px]">
              <li>
                <a href="#documentation" className="text-neutral-400 hover:text-white transition-colors">
                  Documentation
                </a>
              </li>
              <li>
                <a href="#api" className="text-neutral-400 hover:text-white transition-colors">
                  API Reference
                </a>
              </li>
              <li>
                <a href="mailto:support@hirelens.com" className="text-neutral-400 hover:text-white transition-colors">
                  Help Center
                </a>
              </li>
              <li>
                <a href="#status" className="text-neutral-400 hover:text-white transition-colors">
                  System Status
                </a>
              </li>
              <li>
                <a href="#changelog" className="text-neutral-400 hover:text-white transition-colors">
                  Release Notes
                </a>
              </li>
            </ul>
          </div>

          {/* Column 5: Newsletter Subscription (3 cols) */}
          <div className="lg:col-span-3 flex flex-col items-start gap-3">
            <h4 className="text-[11px] uppercase font-bold tracking-[0.2em] text-neutral-400 mb-1 font-brand-display">
              Subscribe to dispatch
            </h4>
            <p className="text-xs text-neutral-400 leading-relaxed font-brand-body">
              Receive key pipeline logs, security bulletins, and HireLens platform updates.
            </p>

            {subscribed ? (
              <div className="text-xs font-mono text-cyan-400 bg-cyan-950/30 border border-cyan-500/20 rounded-lg p-3 w-full flex items-center gap-2 mt-1">
                <Check className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>Successfully connected.</span>
              </div>
            ) : (
              <form onSubmit={handleSubscribe} className="w-full flex flex-col gap-3 mt-1">
                <div className="relative w-full border-b border-neutral-800 focus-within:border-cyan-400 transition-colors py-2 flex items-center">
                  <input 
                    type="email" 
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter email address" 
                    required
                    className="bg-transparent text-sm w-full text-neutral-200 placeholder-neutral-500 focus:outline-none pr-8 font-normal font-brand-body"
                  />
                  <button 
                    type="submit" 
                    aria-label="Submit newsletter subscription"
                    className="absolute right-0 text-neutral-400 hover:text-cyan-400 transition-colors cursor-pointer p-1"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            )}
          </div>

        </div>
      </div>

      {/* Subtle Hairline Divider (Logitech-style full container width) */}
      <div className="w-full border-t border-neutral-900" />

      {/* Copyright & Legal Row (Logitech reference format) */}
      <div className="w-full max-w-[1400px] mx-auto px-6 sm:px-8 lg:px-12 py-5 relative z-20 flex flex-col md:flex-row items-center justify-between gap-3 text-xs text-neutral-400 font-normal font-brand-body">
        <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-2.5 gap-y-1.5">
          <span>©{new Date().getFullYear()} HireLens. All rights reserved</span>
          <span className="text-neutral-700">|</span>
          <Link to="/terms" className="hover:text-white transition-colors">Terms of Use</Link>
          <span className="text-neutral-700">|</span>
          <Link to="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link>
          <span className="text-neutral-700">|</span>
          <a href="#cookies" className="hover:text-white transition-colors">Cookie Settings</a>
          <span className="text-neutral-700">|</span>
          <a href="#sitemap" className="hover:text-white transition-colors">Sitemap</a>
        </div>
        <div className="flex items-center gap-2 text-neutral-400 font-mono text-[11px]">
          <span>Support ID: hl-{Math.abs(2026).toString(16)}8f30d81e26</span>
          <span className="relative flex h-2 w-2 ml-1">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
          </span>
        </div>
      </div>

      {/* Bottom Area: Massive 100% Full-Bleed Logitech-style "hirelens" Wordmark */}
      <div className="w-full overflow-hidden select-none pointer-events-none relative z-10 flex justify-center items-end leading-none">
        <svg 
          viewBox="0 0 1000 170" 
          className="w-full h-auto block select-none pointer-events-none"
          preserveAspectRatio="xMidYMax meet"
          xmlns="http://www.w3.org/2000/svg"
        >
          <text 
            x="50%" 
            y="155" 
            textAnchor="middle" 
            textLength="980"
            lengthAdjust="spacing"
            fill="#ffffff"
            fontWeight="900" 
            fontSize="210"
            letterSpacing="-3"
            style={{ 
              fontFamily: "'Outfit', 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
              userSelect: "none"
            }}
          >
            hirelens
          </text>
        </svg>
      </div>

    </footer>
  );
}
