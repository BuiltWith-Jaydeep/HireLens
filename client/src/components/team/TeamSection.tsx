import { useEffect, useRef, useState } from "react";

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

// Scramble Text Component for Glitch Decryption effect
function ScrambleText({ text }: { text: string }) {
  const [displayedText, setDisplayedText] = useState(text);

  useEffect(() => {
    let iteration = 0;
    const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ#$@&%*+?_";
    // Start decryption animation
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

export default function TeamSection() {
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

  // Mouse position states for custom magnetic cursor
  const [isHovered, setIsHovered] = useState(false);
  const [cursorSide, setCursorSide] = useState<"left" | "right">("right");
  const mousePosRef = useRef({ x: -9999, y: -9999 });
  const pointsRef = useRef<Point[]>([]);

  // 3D parameters
  const rows = 32;
  const cols = 32;
  const perspective = 320;

  // Initialize mesh grid points once on mount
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

    // Load initial shape of the first member
    updateTargets(0, true);
  }, []);

  // Recalculate 3D target coordinates for the points based on selected profile params
  function updateTargets(idx: number, immediate = false) {
    const points = pointsRef.current;
    if (points.length === 0) return;

    const member = teamList[idx];
    const params = member.profileParams;

    const w = 110; // width of cylinder head shape
    const h = 135; // height of head shape

    for (const p of points) {
      const ny = (p.r - (rows - 1) / 2) / ((rows - 1) / 2); // -1 to 1 vertical
      const nx = (p.c - (cols - 1) / 2) / ((cols - 1) / 2); // -1 to 1 horizontal

      // Define head silhouette boundary (oval/ellipse)
      const headLimit = nx * nx + Math.pow(ny + 0.1, 2) * 0.85;
      
      if (headLimit > 0.95) {
        // Discard points outside head silhouette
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

      // Curved skull hemisphere dome
      const zBase = Math.sqrt(Math.max(0, 0.95 - headLimit)) * 75;

      // 1. Nose bridge & tip
      let zNose = 0;
      if (ny > -0.3 && ny < 0.22) {
        const noseXProfile = Math.max(0, 1 - Math.abs(nx) / 0.14);
        const noseYProfile = Math.max(0, 1 - Math.abs(ny - 0.0) / 0.25);
        zNose = Math.pow(noseXProfile, 1.4) * noseYProfile * params.noseSize * 2.2;
      }

      // 2. Eye hollow sockets (recessed depth)
      const eyeY = -0.22;
      const eyeXL = -0.28;
      const eyeXR = 0.28;
      const distEyeL = Math.sqrt(Math.pow(nx - eyeXL, 2) + Math.pow(ny - eyeY, 2));
      const distEyeR = Math.sqrt(Math.pow(nx - eyeXR, 2) + Math.pow(ny - eyeY, 2));
      const eyeHollow = Math.max(0, 1 - Math.min(distEyeL, distEyeR) / 0.16);
      const zEyes = -Math.pow(eyeHollow, 1.8) * params.eyeDepth * 1.6;

      // 3. Brow ridge
      let zBrow = 0;
      if (ny > -0.35 && ny < -0.2) {
        const browProfile = Math.max(0, 1 - Math.abs(nx) / 0.65);
        zBrow = browProfile * 6;
      }

      // 4. Cheekbone expansions
      const cheekY = 0.05;
      const cheekXL = -0.42;
      const cheekXR = 0.42;
      const distCheekL = Math.sqrt(Math.pow(nx - cheekXL, 2) + Math.pow(ny - cheekY, 2));
      const distCheekR = Math.sqrt(Math.pow(nx - cheekXR, 2) + Math.pow(ny - cheekY, 2));
      const cheekVal = Math.max(0, 1 - Math.min(distCheekL, distCheekR) / 0.2);
      const zCheeks = Math.pow(cheekVal, 1.5) * params.cheekBones * 1.3;

      // 5. Mouth / Lips
      let zMouth = 0;
      if (ny > 0.25 && ny < 0.45) {
        const mouthXProfile = Math.max(0, 1 - Math.abs(nx) / 0.24);
        const mouthYProfile = Math.max(0, 1 - Math.abs(ny - 0.35) / 0.08);
        zMouth = mouthXProfile * mouthYProfile * 9;
      }

      // 6. Chin bump
      let zChin = 0;
      if (ny > 0.5 && ny < 0.76) {
        const chinXProfile = Math.max(0, 1 - Math.abs(nx) / 0.2);
        const chinYProfile = Math.max(0, 1 - Math.abs(ny - 0.63) / 0.12);
        zChin = chinXProfile * chinYProfile * params.chinSize * 1.1;
      }

      // Jaw taper based on jawWidth
      const jawAdjustment = 1 - Math.max(0, ny) * (1 - params.jawWidth / 42) * 0.25;

      p.tx = nx * w * jawAdjustment;
      p.ty = ny * h * (params.faceLength / 80);
      p.tz = zBase + zNose + zEyes + zCheeks + zMouth + zChin + zBrow;

      // If immediate, override current position (e.g. on load)
      if (immediate) {
        p.cx = p.tx;
        p.cy = p.ty;
        p.cz = p.tz;
      }
    }
  }

  // Trigger shape update when index toggles
  useEffect(() => {
    updateTargets(activeIdx);
  }, [activeIdx]);

  // 8-second progress bar timer with auto-advancing logic
  useEffect(() => {
    const intervalTime = 100; // tick every 100ms
    const totalDuration = 8000; // 8 seconds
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

  // Main 3D Canvas Loop orchestration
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

      // Clear Canvas
      ctx.clearRect(0, 0, width, height);

      const centerX = width / 2;
      const centerY = height / 2 - 15; // push head slightly up for visual balance

      // Mouse movements rotate face scan slightly Y/X axes
      const relativeMouseX = mousePosRef.current.x === -9999 ? 0 : (mousePosRef.current.x - centerX) / centerX;
      const relativeMouseY = mousePosRef.current.y === -9999 ? 0 : (mousePosRef.current.y - centerY) / centerY;

      // Base Y-rotation of 0.6 ensures the head is angled to highlight 3D profile contours
      const angleY = 0.6 + time * 0.00032 + relativeMouseX * 0.45;
      const angleX = -0.12 + relativeMouseY * 0.22;

      const points = pointsRef.current;

      // 1. Projection and rotation step
      for (const p of points) {
        // Smoothly interpolate current coordinates towards target shape coordinates
        p.cx += (p.tx - p.cx) * 0.075;
        p.cy += (p.ty - p.cy) * 0.075;
        p.cz += (p.tz - p.cz) * 0.075;

        // Continuous undulating wave distortion horizontally
        const waveDistortion = Math.sin(p.cy * 0.035 + time * 0.0035) * 8;

        const rx = p.cx + waveDistortion;
        const ry = p.cy;
        const rz = p.cz;

        // Rotate Y
        const rotX = rx * Math.cos(angleY) - rz * Math.sin(angleY);
        const rotZ = rx * Math.sin(angleY) + rz * Math.cos(angleY);
        const rotY = ry;

        // Rotate X
        const finalY = rotY * Math.cos(angleX) - rotZ * Math.sin(angleX);
        const finalZ = rotY * Math.sin(angleX) + rotZ * Math.cos(angleX);
        const finalX = rotX;

        // Project coordinate 3D -> 2D (widescreen head size *2.8)
        const scale = perspective / (perspective + finalZ + 140);
        p.projX = centerX + finalX * scale * 2.8;
        p.projY = centerY + finalY * scale * 2.8;
        p.scale = scale;
        p.zDepth = finalZ;
      }

      // 2. Draw wireframe connecting grid lines (skip if points are outside boundary)
      ctx.strokeStyle = "rgba(59, 130, 246, 0.075)"; // thin translucent blue wire
      ctx.lineWidth = 0.5;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const p = points[idx];
          if (!p || p.isOutside) continue;

          // Connect to right neighbor
          if (c < cols - 1) {
            const right = points[idx + 1];
            if (right && !right.isOutside && p.scale > 0 && right.scale > 0) {
              ctx.beginPath();
              ctx.moveTo(p.projX, p.projY);
              ctx.lineTo(right.projX, right.projY);
              ctx.stroke();
            }
          }

          // Connect to bottom neighbor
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

      // 3. Draw grid point cloud dots (brighter if closer to camera)
      for (const p of points) {
        if (p.scale <= 0 || p.isOutside) continue;
        const depthAlpha = Math.max(0.08, (110 - p.zDepth) / 185);
        ctx.fillStyle = `rgba(6, 182, 212, ${p.scale * depthAlpha * 0.9})`; // glowing cyan nodes
        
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

    // IntersectionObserver - Freezes loop when out of view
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

  // Capture cursor positions in the Left Column
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!container) return;

    const rect = container.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    mousePosRef.current.x = x;
    mousePosRef.current.y = y;

    // Position custom magnetic cursor immediately using translation styles
    if (cursorRef.current) {
      cursorRef.current.style.left = `${x}px`;
      cursorRef.current.style.top = `${y}px`;
    }

    // Determine direction arrow points based on side of the face cursor is on
    const center = rect.width / 2;
    if (x < center) {
      setCursorSide("left");
    } else {
      setCursorSide("right");
    }
  };

  const handleMouseEnter = () => {
    setIsHovered(true);
  };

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
    <section className="relative w-full min-h-screen bg-neutral-950 text-neutral-200 border-t border-neutral-900/60 overflow-hidden flex flex-col justify-center">
      
      {/* Subtle Matrix background grid layout */}
      <div 
        className="absolute inset-0 select-none pointer-events-none opacity-40"
        style={{
          backgroundSize: "45px 45px",
          backgroundImage: `
            linear-gradient(to right, rgba(34, 211, 238, 0.03) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(34, 211, 238, 0.03) 1px, transparent 1px)
          `
        }}
      />
      <div className="absolute inset-0 bg-radial-at-c from-transparent via-transparent to-neutral-950 pointer-events-none" />

      {/* Grid structure matching landing page design principles */}
      <div className="max-w-7xl mx-auto w-full px-6 grid grid-cols-1 lg:grid-cols-5 relative z-10 py-16 lg:py-24">
        
        {/* Left Column (Interactive Canvas & Member description) */}
        <div 
          ref={containerRef}
          onMouseMove={handleMouseMove}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onClick={handleContainerClick}
          className="lg:col-span-3 h-[500px] lg:h-[600px] relative border border-neutral-900/80 bg-neutral-950/40 rounded-3xl overflow-hidden cursor-none flex flex-col justify-between p-8 backdrop-blur-sm select-none"
        >
          {/* Floating Magnetic circular navigation toggle button */}
          <div
            ref={cursorRef}
            className={`absolute pointer-events-none z-30 w-16 h-16 rounded-full border border-blue-400/40 bg-blue-950/20 shadow-[0_0_20px_rgba(59,130,246,0.3)] backdrop-blur-md flex items-center justify-center transition-opacity duration-300 ${
              isHovered ? "opacity-100 scale-100" : "opacity-0 scale-90"
            }`}
            style={{
              position: "absolute",
              transform: "translate3d(-50%, -50%, 0)"
            }}
          >
            {/* Smoothly rotates the arrow depending on the side */}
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

          {/* Interactive instruction helpers (Removed Holographic texts) */}
          <div className="flex justify-end items-center w-full relative z-10">
            <span className="text-[10px] uppercase font-mono tracking-widest text-neutral-500">
              CLICK CANVAS TO ROTATE MEMBERS
            </span>
          </div>

          {/* Core 3D mesh rendering canvas */}
          <div className="absolute inset-0 w-full h-full flex items-center justify-center pointer-events-none">
            <canvas ref={canvasRef} className="block" />
          </div>

          {/* Bottom Left Corner: Active Member text display & Progress Timer */}
          <div className="relative z-10 select-none pointer-events-none w-full max-w-[280px]">
            <div className="text-cyan-400 font-mono text-[11px] mb-1 tracking-widest">
              [ <ScrambleText text={activeMember.num} /> ]
            </div>
            
            {/* Typewriter digital decryption effect names */}
            <h3 className="text-white text-3xl font-extrabold tracking-tight mb-1">
              <ScrambleText text={activeMember.name} />
            </h3>
            <p className="text-neutral-400 font-mono text-[11px] uppercase tracking-widest mb-4">
              <ScrambleText text={activeMember.role} />
            </p>

            {/* Glowing countdown progress bar */}
            <div className="w-full h-[3px] bg-neutral-900/80 rounded-full overflow-hidden relative">
              <div 
                className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.6)] rounded-full transition-all duration-100 ease-linear"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        </div>

        {/* Right Column (Fixed Branding Content & Philosophy description) */}
        <div className="lg:col-span-2 flex flex-col justify-center items-start lg:pl-16 mt-12 lg:mt-0 relative min-h-[400px]">
          
          {/* Vertical rotated text watermark reading "TEAM" */}
          <div className="absolute right-0 top-1/2 -translate-y-1/2 select-none pointer-events-none opacity-5 overflow-hidden hidden md:block">
            <span 
              className="text-[12rem] font-black tracking-widest text-transparent select-none leading-none"
              style={{ 
                WebkitTextStroke: "2.5px #06b6d4", // Cyan outline stroke
                writingMode: "vertical-rl"
              }}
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
            
            <p className="text-neutral-400 text-base md:text-lg leading-relaxed mb-8">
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
    </section>
  );
}
