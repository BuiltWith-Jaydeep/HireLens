import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import "./Section4.css";

interface TeamMember {
  id: number;
  num: string;
  name: string;
  role: string;
  philosophy: string;
  profileParams: {
    noseSize: number;
    jawWidth: number;
    eyeDepth: number;
    cheekBones: number;
    faceLength: number;
    chinSize: number;
  };
}

const teamList: TeamMember[] = [
  {
    id: 1,
    num: "001",
    name: "Jaydeep Prajapati",
    role: "Executive",
    philosophy: "We believe in translating complex requirements into highly structured digital architectures. Our goal is to achieve seamless data velocity while maintaining structural beauty.",
    profileParams: {
      noseSize: 28,
      jawWidth: 44,
      eyeDepth: 14,
      cheekBones: 36,
      faceLength: 85,
      chinSize: 20
    }
  },
  {
    id: 2,
    num: "002",
    name: "Harshil Lalluvadiya",
    role: "Head of Operation",
    philosophy: "Optimization is not a phase; it is a fundamental design principle. We align operational workflows with pure visual clarity, driving execution speed and team velocity.",
    profileParams: {
      noseSize: 15,
      jawWidth: 30,
      eyeDepth: 8,
      cheekBones: 22,
      faceLength: 95,
      chinSize: 10
    }
  },
  {
    id: 3,
    num: "003",
    name: "Het Pagi",
    role: "Co Founder",
    philosophy: "Disrupting the spreadsheet paradigm requires high-performance, responsive UI and a unified tech stack. We design products that feel alive and scale infinitely.",
    profileParams: {
      noseSize: 22,
      jawWidth: 38,
      eyeDepth: 20,
      cheekBones: 28,
      faceLength: 75,
      chinSize: 16
    }
  }
];

interface Point {
  r: number;
  c: number;
  cx: number;
  cy: number;
  cz: number;
  tx: number;
  ty: number;
  tz: number;
  projX: number;
  projY: number;
  scale: number;
  zDepth: number;
  isOutside: boolean;
}

function ScrambleText({ text }: { text: string }) {
  const [displayedText, setDisplayedText] = useState(text);

  useEffect(() => {
    let iteration = 0;
    const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ#$@&%*+?_";
    const interval = setInterval(() => {
      setDisplayedText(() => {
        return text
          .split("")
          .map((char, index) => {
            if (char === " ") return " ";
            if (index < iteration) {
              return text[index];
            }
            return chars[Math.floor(Math.random() * chars.length)];
          })
          .join("");
      });

      if (iteration >= text.length) {
        clearInterval(interval);
      }
      iteration += 1 / 3;
    }, 30);

    return () => clearInterval(interval);
  }, [text]);

  return <span>{displayedText}</span>;
}

export default function TeamShowcase() {
  const [activeIdx, setActiveIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  // Reset progress whenever the active member changes (adjust state during render, not in an effect).
  const [progressIdx, setProgressIdx] = useState(0);
  if (progressIdx !== activeIdx) {
    setProgressIdx(activeIdx);
    setProgress(0);
  }
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);

  const [isHovered, setIsHovered] = useState(false);
  const [cursorSide, setCursorSide] = useState<"left" | "right">("right");
  const mousePosRef = useRef({ x: -9999, y: -9999 });
  const pointsRef = useRef<Point[]>([]);

  const rows = 32;
  const cols = 32;
  const perspective = 320;

  useEffect(() => {
    const gridPoints: Point[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        gridPoints.push({
          r,
          c,
          cx: 0,
          cy: 0,
          cz: 0,
          tx: 0,
          ty: 0,
          tz: 0,
          projX: 0,
          projY: 0,
          scale: 0,
          zDepth: 0,
          isOutside: false
        });
      }
    }
    pointsRef.current = gridPoints;
    updateTargets(0, true);
  }, []);

  function updateTargets(idx: number, immediate = false) {
    const points = pointsRef.current;
    if (points.length === 0) return;

    const member = teamList[idx];
    const params = member.profileParams;

    const w = 110;
    const h = 135;

    for (const p of points) {
      const ny = (p.r - (rows - 1) / 2) / ((rows - 1) / 2);
      const nx = (p.c - (cols - 1) / 2) / ((cols - 1) / 2);

      const headLimit = nx * nx + Math.pow(ny + 0.1, 2) * 0.85;
      
      if (headLimit > 0.95) {
        p.isOutside = true;
        p.tx = nx * w;
        p.ty = ny * h;
        p.tz = -100;
        if (immediate) {
          p.cx = p.tx;
          p.cy = p.ty;
          p.cz = p.tz;
        }
        continue;
      }

      p.isOutside = false;
      const zBase = Math.sqrt(Math.max(0, 0.95 - headLimit)) * 75;

      // 1. Nose
      let zNose = 0;
      if (ny > -0.3 && ny < 0.22) {
        const noseXProfile = Math.max(0, 1 - Math.abs(nx) / 0.14);
        const noseYProfile = Math.max(0, 1 - Math.abs(ny - 0.0) / 0.25);
        zNose = Math.pow(noseXProfile, 1.4) * noseYProfile * params.noseSize * 2.2;
      }

      // 2. Eyes
      const eyeY = -0.22;
      const eyeXL = -0.28;
      const eyeXR = 0.28;
      const distEyeL = Math.sqrt(Math.pow(nx - eyeXL, 2) + Math.pow(ny - eyeY, 2));
      const distEyeR = Math.sqrt(Math.pow(nx - eyeXR, 2) + Math.pow(ny - eyeY, 2));
      const eyeHollow = Math.max(0, 1 - Math.min(distEyeL, distEyeR) / 0.16);
      const zEyes = -Math.pow(eyeHollow, 1.8) * params.eyeDepth * 1.6;

      // 3. Brow
      let zBrow = 0;
      if (ny > -0.35 && ny < -0.2) {
        const browProfile = Math.max(0, 1 - Math.abs(nx) / 0.65);
        zBrow = browProfile * 6;
      }

      // 4. Cheeks
      const cheekY = 0.05;
      const cheekXL = -0.42;
      const cheekXR = 0.42;
      const distCheekL = Math.sqrt(Math.pow(nx - cheekXL, 2) + Math.pow(ny - cheekY, 2));
      const distCheekR = Math.sqrt(Math.pow(nx - cheekXR, 2) + Math.pow(ny - cheekY, 2));
      const cheekVal = Math.max(0, 1 - Math.min(distCheekL, distCheekR) / 0.2);
      const zCheeks = Math.pow(cheekVal, 1.5) * params.cheekBones * 1.3;

      // 5. Mouth
      let zMouth = 0;
      if (ny > 0.25 && ny < 0.45) {
        const mouthXProfile = Math.max(0, 1 - Math.abs(nx) / 0.24);
        const mouthYProfile = Math.max(0, 1 - Math.abs(ny - 0.35) / 0.08);
        zMouth = mouthXProfile * mouthYProfile * 9;
      }

      // 6. Chin
      let zChin = 0;
      if (ny > 0.5 && ny < 0.76) {
        const chinXProfile = Math.max(0, 1 - Math.abs(nx) / 0.2);
        const chinYProfile = Math.max(0, 1 - Math.abs(ny - 0.63) / 0.12);
        zChin = chinXProfile * chinYProfile * params.chinSize * 1.1;
      }

      const jawAdjustment = 1 - Math.max(0, ny) * (1 - params.jawWidth / 42) * 0.25;

      p.tx = nx * w * jawAdjustment;
      p.ty = ny * h * (params.faceLength / 80);
      p.tz = zBase + zNose + zEyes + zCheeks + zMouth + zChin + zBrow;

      if (immediate) {
        p.cx = p.tx;
        p.cy = p.ty;
        p.cz = p.tz;
      }
    }
  }

  useEffect(() => {
    updateTargets(activeIdx);
  }, [activeIdx]);

  // Progress timer (8s loop)
  useEffect(() => {
    const intervalTime = 100;
    const totalDuration = 8000;
    const increment = (intervalTime / totalDuration) * 100;

    const timer = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          setActiveIdx((current) => (current + 1) % teamList.length);
          return 0;
        }
        return prev + increment;
      });
    }, intervalTime);

    return () => clearInterval(timer);
  }, [activeIdx]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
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
    }

    function render(time: number) {
      if (!ctx || !canvas) return;
      ctx.clearRect(0, 0, width, height);

      const centerX = width / 2;
      const centerY = height / 2 - 15;

      const relativeMouseX = mousePosRef.current.x === -9999 ? 0 : (mousePosRef.current.x - centerX) / centerX;
      const relativeMouseY = mousePosRef.current.y === -9999 ? 0 : (mousePosRef.current.y - centerY) / centerY;

      const angleY = 0.6 + time * 0.00032 + relativeMouseX * 0.45;
      const angleX = -0.12 + relativeMouseY * 0.22;

      const points = pointsRef.current;

      for (const p of points) {
        p.cx += (p.tx - p.cx) * 0.075;
        p.cy += (p.ty - p.cy) * 0.075;
        p.cz += (p.tz - p.cz) * 0.075;

        const waveDistortion = Math.sin(p.cy * 0.035 + time * 0.0035) * 8;
        const rx = p.cx + waveDistortion;
        const ry = p.cy;
        const rz = p.cz;

        const rotX = rx * Math.cos(angleY) - rz * Math.sin(angleY);
        const rotZ = rx * Math.sin(angleY) + rz * Math.cos(angleY);
        const rotY = ry;

        const finalY = rotY * Math.cos(angleX) - rotZ * Math.sin(angleX);
        const finalZ = rotY * Math.sin(angleX) + rotZ * Math.cos(angleX);
        const finalX = rotX;

        const scale = perspective / (perspective + finalZ + 140);
        p.projX = centerX + finalX * scale * 2.8;
        p.projY = centerY + finalY * scale * 2.8;
        p.scale = scale;
        p.zDepth = finalZ;
      }

      ctx.strokeStyle = "rgba(59, 130, 246, 0.075)";
      ctx.lineWidth = 0.5;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const p = points[idx];
          if (!p || p.isOutside) continue;

          if (c < cols - 1) {
            const right = points[idx + 1];
            if (right && !right.isOutside && p.scale > 0 && right.scale > 0) {
              ctx.beginPath();
              ctx.moveTo(p.projX, p.projY);
              ctx.lineTo(right.projX, right.projY);
              ctx.stroke();
            }
          }

          if (r < rows - 1) {
            const bottom = points[idx + cols];
            if (bottom && !bottom.isOutside && p.scale > 0 && bottom.scale > 0) {
              ctx.beginPath();
              ctx.moveTo(p.projX, p.projY);
              ctx.lineTo(bottom.projX, bottom.projY);
              ctx.stroke();
            }
          }
        }
      }

      for (const p of points) {
        if (p.scale <= 0 || p.isOutside) continue;
        const depthAlpha = Math.max(0.08, (110 - p.zDepth) / 185);
        ctx.fillStyle = `rgba(6, 182, 212, ${p.scale * depthAlpha * 0.9})`;
        ctx.beginPath();
        ctx.arc(p.projX, p.projY, p.scale * 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function frame(time: number) {
      if (!isVisible) return;
      render(time);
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
    const container = containerRef.current;
    if (!container) return;

    const rect = container.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    mousePosRef.current.x = x;
    mousePosRef.current.y = y;

    if (cursorRef.current) {
      cursorRef.current.style.left = `${x}px`;
      cursorRef.current.style.top = `${y}px`;
    }

    const center = rect.width / 2;
    if (x < center) {
      setCursorSide("left");
    } else {
      setCursorSide("right");
    }
  };

  const handleMouseEnter = () => setIsHovered(true);
  const handleMouseLeave = () => {
    setIsHovered(false);
    mousePosRef.current.x = -9999;
    mousePosRef.current.y = -9999;
  };

  const handleContainerClick = () => {
    if (cursorSide === "left") {
      setActiveIdx((prev) => (prev - 1 + teamList.length) % teamList.length);
    } else {
      setActiveIdx((prev) => (prev + 1) % teamList.length);
    }
  };

  const activeMember = teamList[activeIdx];

  return (
    <div className="w-full grid grid-cols-1 lg:grid-cols-5 gap-8 lg:gap-12 relative z-10 py-8">
      {/* Left Column (Interactive Canvas) */}
      <div 
        ref={containerRef}
        role="button"
        tabIndex={0}
        aria-label="Interactive team canvas. Click left or right to switch the active member."
        onMouseMove={handleMouseMove}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={handleContainerClick}
        onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
          if (event.key === "ArrowLeft") {
            setActiveIdx((prev) => (prev - 1 + teamList.length) % teamList.length);
          }
          if (event.key === "ArrowRight") {
            setActiveIdx((prev) => (prev + 1) % teamList.length);
          }
        }}
        className="lg:col-span-3 h-[450px] lg:h-[520px] relative border border-neutral-900/80 bg-neutral-950/40 rounded-3xl overflow-hidden cursor-none flex flex-col justify-between p-8 backdrop-blur-sm select-none transform-gpu-smooth"
      >
        {/* Floating Custom Cursor */}
        <div
          ref={cursorRef}
          className={`absolute pointer-events-none z-35 w-16 h-16 rounded-full border border-blue-400/40 bg-blue-950/20 shadow-[0_0_20px_rgba(59,130,246,0.3)] backdrop-blur-md flex items-center justify-center transition-opacity duration-300 cursor-translate ${
            isHovered ? "opacity-100 scale-100" : "opacity-0 scale-90"
          }`}
          style={{ position: "absolute" }}
        >
          <svg 
            className={`w-6 h-6 text-blue-400 transition-transform duration-300 ${
              cursorSide === "left" ? "rotate-180" : "rotate-0"
            }`} 
            fill="none" 
            viewBox="0 0 24 24" 
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
          </svg>
        </div>

        {/* Floating Scanner Label */}
        <div className="flex justify-end items-center w-full relative z-10">
          <span className="text-[10px] uppercase font-mono tracking-widest text-neutral-500">
            CLICK CANVAS TO ROTATE MEMBERS
          </span>
        </div>

        {/* 3D mesh rendering canvas */}
        <div className="absolute inset-0 w-full h-full flex items-center justify-center pointer-events-none">
          <canvas ref={canvasRef} className="block" />
        </div>

        {/* Name, Role & Countdown progress bar */}
        <div className="relative z-10 w-full max-w-[280px]">
          <div className="text-cyan-400 font-mono text-[11px] mb-1 tracking-widest">
            [ <ScrambleText text={activeMember.num} /> ]
          </div>
          <h3 className="text-white text-3xl font-extrabold tracking-tight mb-1">
            <ScrambleText text={activeMember.name} />
          </h3>
          <p className="text-neutral-400 font-mono text-[11px] uppercase tracking-widest mb-4">
            <ScrambleText text={activeMember.role} />
          </p>

          <div className="w-full h-[3px] bg-neutral-900/80 rounded-full overflow-hidden relative">
            <div 
              className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.6)] rounded-full transition-all duration-100 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>

      {/* Right Column (Philosophy & Watermark) */}
      <div className="lg:col-span-2 flex flex-col justify-center items-start lg:pl-8 relative min-h-[350px]">
        {/* Outline watermark */}
        <div className="absolute right-0 top-1/2 -translate-y-1/2 select-none pointer-events-none opacity-5 overflow-hidden hidden md:block">
          <span 
            className="text-[11rem] font-black tracking-widest text-transparent leading-none watermark-vertical select-none"
            style={{ WebkitTextStroke: "2.5px #06b6d4" }}
          >
            TEAM
          </span>
        </div>
        {/* Branding Content Area */}
        <div className="relative z-10 max-w-md select-none">
          {/* Tech tag */}
          <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-cyan-500/20 bg-cyan-950/20 text-cyan-400 text-xs font-semibold uppercase tracking-wider mb-6">
            👥 HireLens Core
          </div>

          <h2 className="text-4xl md:text-5xl font-black tracking-tight text-white mb-6 leading-tight">
            The minds behind the matrix.
          </h2>
          
          <p className="text-neutral-400 text-sm md:text-base leading-relaxed mb-8">
            Our team bridges the gap between raw data processing and immersive, human-centered UI design. By utilizing high-velocity grid architectures, geometric point-clouds, and hardware-accelerated rendering, we build applications that feel alive, responsive, and secure. We believe that complexity should never compromise clarity.
          </p>

          {/* Glowing border decoration block */}
          <div className="border border-neutral-900 bg-neutral-950/50 rounded-2xl p-6 relative overflow-hidden backdrop-blur-sm">
            <div className="absolute top-0 left-0 w-2 h-[1px] bg-cyan-400" />
            <div className="absolute top-0 left-0 w-[1px] h-2 bg-cyan-400" />
            
            <h4 className="text-xs uppercase font-mono tracking-widest text-cyan-400 mb-2">
              ACTIVE PROFILE STATEMENT
            </h4>
            <p className="text-neutral-300 text-sm leading-relaxed italic">
              "{activeMember.philosophy}"
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
