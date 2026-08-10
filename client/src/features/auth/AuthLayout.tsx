import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

// Backwards-compatible context to prevent other forms (like Signup) from breaking
export const AuthThemeContext = createContext<{
  theme: "dark" | "light";
  toggleTheme: () => void;
}>({
  theme: "dark",
  toggleTheme: () => {},
});

export const useAuthTheme = () => useContext(AuthThemeContext);

interface AuthLayoutProps {
  title: string;
  description: string;
  children: ReactNode;
  brandText?: string;
  documentTitle?: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  baseAlpha: number;
}

export default function AuthLayout({ title, description, children, brandText, documentTitle }: AuthLayoutProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mousePosRef = useRef({ x: -9999, y: -9999 });
  const [logoError, setLogoError] = useState(false);

  // Force document theme class to dark for static global theme consistency
  useEffect(() => {
    document.documentElement.classList.add("dark");
    document.documentElement.classList.remove("light");
  }, []);

  // Set the browser tab title
  useEffect(() => {
    if (documentTitle) {
      document.title = documentTitle;
    }
  }, [documentTitle]);

  // Sync background canvas updates & interactive particles
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let particles: Particle[] = [];
    let animationFrameId = 0;
    let isVisible = true;

    function resize() {
      if (!canvas) return;
      const parent = canvas.parentElement;
      if (!parent) return;
      width = parent.clientWidth;
      height = parent.clientHeight;
      canvas.width = width;
      canvas.height = height;
      initParticles();
    }

    function initParticles() {
      particles = [];
      const particleCount = width > 768 ? 55 : 25;
      for (let i = 0; i < particleCount; i++) {
        const baseAlpha = 0.12 + Math.random() * 0.28;
        particles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.35,
          vy: (Math.random() - 0.5) * 0.35,
          size: 1.2 + Math.random() * 2.0,
          alpha: baseAlpha,
          baseAlpha: baseAlpha,
        });
      }
    }

    function render() {
      if (!ctx || !canvas) return;
      ctx.clearRect(0, 0, width, height);

      // Draw subtle grid overlay
      ctx.strokeStyle = "rgba(6, 182, 212, 0.015)";
      ctx.lineWidth = 1;
      const spacing = 48;
      for (let x = 0; x < width; x += spacing) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += spacing) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      const mouse = mousePosRef.current;
      const connectionDist = 95;
      const mouseDist = 140;

      // Draw interactive constellation node elements
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;

        // Bounce at boundaries
        if (p.x < 0 || p.x > width) p.vx *= -1;
        if (p.y < 0 || p.y > height) p.vy *= -1;

        // Interactive pulling to mouse position
        if (mouse.x !== -9999 && mouse.y !== -9999) {
          const dx = p.x - mouse.x;
          const dy = p.y - mouse.y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < mouseDist) {
            const force = (mouseDist - dist) / mouseDist;
            p.x -= dx * force * 0.018; // Pull toward cursor
            p.y -= dy * force * 0.018;
            p.alpha = Math.min(0.8, p.baseAlpha + force * 0.35);
          } else {
            p.alpha = p.baseAlpha;
          }
        } else {
          p.alpha = p.baseAlpha;
        }

        // Render point (Neon Teal / Cyan)
        ctx.fillStyle = `rgba(6, 182, 212, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();

        // Connect points with line segments
        for (let j = i + 1; j < particles.length; j++) {
          const p2 = particles[j];
          const dx = p.x - p2.x;
          const dy = p.y - p2.y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < connectionDist) {
            const edgeAlpha = (1 - dist / connectionDist) * 0.12;
            ctx.strokeStyle = `rgba(6, 182, 212, ${edgeAlpha * (p.alpha * 2)})`;
            ctx.lineWidth = 0.75;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
          }
        }

        // Render connections to the mouse
        if (mouse.x !== -9999 && mouse.y !== -9999) {
          const dx = p.x - mouse.x;
          const dy = p.y - mouse.y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < mouseDist) {
            const edgeAlpha = (1 - dist / mouseDist) * 0.2;
            ctx.strokeStyle = `rgba(6, 182, 212, ${edgeAlpha})`;
            ctx.lineWidth = 0.95;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(mouse.x, mouse.y);
            ctx.stroke();
          }
        }
      }
    }

    function frame() {
      if (!isVisible) return;
      render();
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

  const staticThemeContextValue = {
    theme: "dark" as const,
    toggleTheme: () => {},
  };

  return (
    <AuthThemeContext.Provider value={staticThemeContextValue}>
      <div 
        ref={containerRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="min-h-screen relative flex items-center justify-center px-4 py-16 sm:px-6 overflow-hidden bg-gradient-to-br from-[#020617] via-[#0b1329] to-[#020617] text-neutral-100"
      >
        {/* Floating Glowing Neon Teal and Deep Blue blobs */}
        <div className="absolute top-1/4 left-1/4 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-gradient-to-tr from-teal-600/10 dark:from-teal-600/10 to-cyan-600/10 dark:to-cyan-600/10 blur-[90px] pointer-events-none animate-pulse duration-[8000ms] z-0" />
        <div className="absolute bottom-1/4 right-1/4 translate-x-1/2 translate-y-1/2 w-[35rem] h-[35rem] rounded-full bg-gradient-to-br from-blue-600/5 dark:from-blue-600/5 to-indigo-900/5 dark:to-indigo-900/5 blur-[130px] pointer-events-none animate-pulse duration-[12000ms] z-0" />

        {/* Constellation Particle Canvas background */}
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block z-0 pointer-events-none" />

        {/* Apple-like Glassmorphic Box container: high contrast translucent white background layer and distinct white 1px border stroke */}
        <div 
          className="w-full max-w-[460px] rounded-[28px] border border-white/15 bg-white/[0.06] backdrop-blur-[32px] shadow-[0_30px_70px_rgba(0,0,0,0.55)] relative overflow-hidden transition-all duration-500 z-10"
        >
          {/* Form Header */}
          <div 
            className="px-8 pt-10 pb-6 text-center border-b border-white/5 bg-neutral-950/20"
          >
            <div className="flex flex-col items-center gap-4 text-center">
              <Link to="/" className="inline-flex items-center gap-2.5 transition hover:opacity-80">
                <img 
                  src="/photoes/noBgColor.png" 
                  alt="HireLens" 
                  className="h-10 w-auto object-contain animate-float-logo" 
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                    setLogoError(true);
                  }}
                />
                {logoError && (
                  <span className="text-sm font-bold tracking-[0.25em] text-white">
                    {brandText || "HIRELENS"}
                  </span>
                )}
              </Link>
              <div className="space-y-1 mt-1">
                <h1 
                  className="text-2xl font-black tracking-tight text-white"
                >
                  {title}
                </h1>
                <p 
                  className="text-xs max-w-xs mx-auto leading-relaxed text-neutral-400"
                >
                  {description}
                </p>
              </div>
            </div>
          </div>

          {/* Form Children Container */}
          <div className="px-8 py-8">
            {children}
          </div>
        </div>
      </div>
    </AuthThemeContext.Provider>
  );
}
