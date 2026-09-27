import { useEffect, useRef } from "react";

// Configurable constants for easy tweaking
const CONFIG = {
  particleCount: 150,           // Total nodes (grid intersections + data packets)
  maxDriftSpeed: 0.25,          // Floating speed for drifting data packets
  connectionDistance: 90,       // Max distance to draw lines between nodes
  mouseRadius: 180,             // Interaction radius for cursor repulsion
  mouseRepulsionStrength: 45,   // Distance nodes get pushed away by cursor
  blockCount: 6,                // Number of active dynamic data processing blocks
  gridSpacing: 50,              // Nominal spacing for the underlying grid layout
  flickerRate: 0.15,            // Probability of line/node flicker in each frame
  colors: {
    background: "#0a0a0a",
    cyan: "rgba(6, 182, 212, 1)",        // tailwind cyan-500
    cyanDim: (a: number) => `rgba(6, 182, 212, ${a})`,
    blue: "rgba(59, 130, 246, 1)",        // tailwind blue-500
    blueDim: (a: number) => `rgba(59, 130, 246, ${a})`,
    tealDim: (a: number) => `rgba(20, 184, 166, ${a})` // tailwind teal-500
  }
};

interface GridNode {
  x: number;
  y: number;
  baseX: number;
  baseY: number;
  vx: number;
  vy: number;
  phase: number;
  phaseSpeed: number;
  size: number;
  baseOpacity: number;
  isDrifter: boolean;
  label?: string;
  labelDelay: number;
}

interface DataBlock {
  x: number;
  y: number;
  w: number;
  h: number;
  targetW: number;
  targetH: number;
  baseX: number;
  baseY: number;
  opacity: number;
  targetOpacity: number;
  resizeSpeed: number;
}

export default function HeroCanvas({ paused = false }: { paused?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseRef = useRef({ x: -9999, y: -9999 });
  // Held while the intro covers the hero, so the loop doesn't compete with it
  const pausedRef = useRef(paused);
  const resumeRef = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let nodes: GridNode[] = [];
    let blocks: DataBlock[] = [];
    let animationFrameId = 0;
    let isVisible = true;

    // Resizing handles window updates dynamically without state reset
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

      // Re-initialize elements fit to the new dimensions
      initGrid();
      initBlocks();
    }

    // Initialize regular grid nodes + floating drifting nodes
    function initGrid() {
      nodes = [];
      const cols = Math.ceil(width / CONFIG.gridSpacing) + 1;
      const rows = Math.ceil(height / CONFIG.gridSpacing) + 1;

      // 1. Structured Grid Nodes with random offsets
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          const bx = c * CONFIG.gridSpacing - 10 + (Math.random() * 20 - 10);
          const by = r * CONFIG.gridSpacing - 10 + (Math.random() * 20 - 10);
          
          // Generate a label for about 8% of the nodes
          const hasLabel = Math.random() < 0.08;
          let label: string | undefined;
          if (hasLabel) {
            const labels = ["0.8412", "9.0531", "SYS_OK", "IDX.40", "CNCT_1", "DATA_L", "0.2658", "0.4579"];
            label = labels[Math.floor(Math.random() * labels.length)];
          }

          nodes.push({
            x: bx,
            y: by,
            baseX: bx,
            baseY: by,
            vx: 0,
            vy: 0,
            phase: Math.random() * Math.PI * 2,
            phaseSpeed: 0.01 + Math.random() * 0.02,
            size: 1 + Math.random() * 1.5,
            baseOpacity: 0.15 + Math.random() * 0.45,
            isDrifter: false,
            label,
            labelDelay: Math.random() * 100
          });
        }
      }

      // 2. Extra Drifting Data Packets
      const extraPacketsCount = Math.floor(width / 25);
      for (let i = 0; i < extraPacketsCount; i++) {
        const rx = Math.random() * width;
        const ry = Math.random() * height;
        nodes.push({
          x: rx,
          y: ry,
          baseX: rx,
          baseY: ry,
          vx: (Math.random() - 0.5) * CONFIG.maxDriftSpeed,
          vy: (Math.random() - 0.5) * CONFIG.maxDriftSpeed,
          phase: Math.random() * Math.PI * 2,
          phaseSpeed: 0.02 + Math.random() * 0.03,
          size: 2 + Math.random() * 2,
          baseOpacity: 0.35 + Math.random() * 0.4,
          isDrifter: true,
          label: Math.random() < 0.25 ? `PKT_${Math.floor(Math.random() * 99)}` : undefined,
          labelDelay: Math.random() * 50
        });
      }
    }

    // Initialize tech data blocks
    function initBlocks() {
      blocks = [];
      for (let i = 0; i < CONFIG.blockCount; i++) {
        const bx = Math.random() * (width - 150);
        const by = Math.random() * (height - 100);
        const w = 40 + Math.random() * 80;
        const h = 30 + Math.random() * 60;
        blocks.push({
          x: bx,
          y: by,
          w,
          h,
          targetW: w,
          targetH: h,
          baseX: bx,
          baseY: by,
          opacity: 0,
          targetOpacity: 0.05 + Math.random() * 0.12,
          resizeSpeed: 0.02 + Math.random() * 0.04
        });
      }
    }

    // Render loop
    function updateAndRender(time: number) {
      if (!ctx || !canvas) return;

      // Clear with dark tone matching neutral-950
      ctx.fillStyle = CONFIG.colors.background;
      ctx.fillRect(0, 0, width, height);

      // Track cursor position
      const mouse = mouseRef.current;

      // 1. Update and Draw Dynamic Data Blocks (corner brackets + dense subgrids)
      for (const b of blocks) {
        // Slowly morph block dimensions
        b.w += (b.targetW - b.w) * b.resizeSpeed;
        b.h += (b.targetH - b.h) * b.resizeSpeed;
        b.opacity += (b.targetOpacity - b.opacity) * 0.05;

        // Choose a new size once size morph completes
        if (Math.abs(b.w - b.targetW) < 2 && Math.abs(b.h - b.targetH) < 2) {
          b.targetW = 30 + Math.random() * 110;
          b.targetH = 20 + Math.random() * 80;
          b.targetOpacity = 0.05 + Math.random() * 0.12;
        }

        // Draw block translucent background
        ctx.fillStyle = CONFIG.colors.tealDim(b.opacity);
        ctx.fillRect(b.x, b.y, b.w, b.h);

        // Draw HUD tech corner brackets
        const bracketLen = 6;
        ctx.strokeStyle = CONFIG.colors.cyanDim(b.opacity * 3.5);
        ctx.lineWidth = 1;

        // Top-Left
        ctx.beginPath();
        ctx.moveTo(b.x, b.y + bracketLen);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(b.x + bracketLen, b.y);
        ctx.stroke();

        // Top-Right
        ctx.beginPath();
        ctx.moveTo(b.x + b.w, b.y + bracketLen);
        ctx.lineTo(b.x + b.w, b.y);
        ctx.lineTo(b.x + b.w - bracketLen, b.y);
        ctx.stroke();

        // Bottom-Left
        ctx.beginPath();
        ctx.moveTo(b.x, b.y + b.h - bracketLen);
        ctx.lineTo(b.x, b.y + b.h);
        ctx.lineTo(b.x + bracketLen, b.y + b.h);
        ctx.stroke();

        // Bottom-Right
        ctx.beginPath();
        ctx.moveTo(b.x + b.w, b.y + b.h - bracketLen);
        ctx.lineTo(b.x + b.w, b.y + b.h);
        ctx.lineTo(b.x + b.w - bracketLen, b.y + b.h);
        ctx.stroke();

        // Subgrid dots inside block
        ctx.fillStyle = CONFIG.colors.cyanDim(b.opacity * 1.5);
        const subGridGap = 10;
        for (let sx = b.x + 5; sx < b.x + b.w - 5; sx += subGridGap) {
          for (let sy = b.y + 5; sy < b.y + b.h - 5; sy += subGridGap) {
            ctx.fillRect(sx, sy, 1, 1);
          }
        }
      }

      // 2. Update particle positions with slight jitter, drift, and mouse force
      for (const n of nodes) {
        n.phase += n.phaseSpeed;

        if (n.isDrifter) {
          // Drifters drift freely
          n.baseX += n.vx;
          n.baseY += n.vy;

          // Wrap boundaries
          if (n.baseX < -10) n.baseX = width + 10;
          if (n.baseX > width + 10) n.baseX = -10;
          if (n.baseY < -10) n.baseY = height + 10;
          if (n.baseY > height + 10) n.baseY = -10;
        }

        // Apply idle jitter
        const jitterX = Math.sin(time * 0.003 + n.phase) * 0.4;
        const jitterY = Math.cos(time * 0.0025 + n.phase) * 0.4;

        let targetX = n.baseX + jitterX;
        let targetY = n.baseY + jitterY;

        // Apply mouse interaction (repulsion)
        if (mouse.x !== -9999 && mouse.y !== -9999) {
          const dx = n.baseX - mouse.x;
          const dy = n.baseY - mouse.y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < CONFIG.mouseRadius) {
            // Stronger push when closer
            const force = (CONFIG.mouseRadius - dist) / CONFIG.mouseRadius;
            const pushDirX = dx / (dist || 1);
            const pushDirY = dy / (dist || 1);
            targetX += pushDirX * force * CONFIG.mouseRepulsionStrength;
            targetY += pushDirY * force * CONFIG.mouseRepulsionStrength;
          }
        }

        // Smooth position interpolation for high response fluidity
        n.x += (targetX - n.x) * 0.12;
        n.y += (targetY - n.y) * 0.12;
      }

      // 3. Draw proximity-based connections & constellations (geometric webs)
      for (let i = 0; i < nodes.length; i++) {
        const nodeA = nodes[i];
        
        for (let j = i + 1; j < nodes.length; j++) {
          const nodeB = nodes[j];

          // Compute distance
          const dx = nodeA.x - nodeB.x;
          const dy = nodeA.y - nodeB.y;
          // Fast box-distance filtering before Math.sqrt to improve frame performance
          if (Math.abs(dx) > CONFIG.connectionDistance || Math.abs(dy) > CONFIG.connectionDistance) {
            continue;
          }

          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < CONFIG.connectionDistance) {
            const alphaRatio = 1 - dist / CONFIG.connectionDistance;
            let lineAlpha = alphaRatio * 0.22;

            // Faint flickering to simulate data transmissions
            if (Math.random() < CONFIG.flickerRate) {
              lineAlpha *= 0.5;
            }

            // Render connecting lines
            ctx.strokeStyle = CONFIG.colors.cyanDim(lineAlpha);
            ctx.lineWidth = 0.5 + alphaRatio * 0.5;
            ctx.beginPath();
            ctx.moveTo(nodeA.x, nodeA.y);
            ctx.lineTo(nodeB.x, nodeB.y);
            ctx.stroke();

            // Detect and fill small triangles/constellations to create depth
            for (let k = j + 1; k < nodes.length; k++) {
              const nodeC = nodes[k];
              const dxAC = nodeA.x - nodeC.x;
              const dyAC = nodeA.y - nodeC.y;
              const dxBC = nodeB.x - nodeC.x;
              const dyBC = nodeB.y - nodeC.y;

              if (
                Math.abs(dxAC) < CONFIG.connectionDistance &&
                Math.abs(dyAC) < CONFIG.connectionDistance &&
                Math.abs(dxBC) < CONFIG.connectionDistance &&
                Math.abs(dyBC) < CONFIG.connectionDistance
              ) {
                const distAC = Math.sqrt(dxAC * dxAC + dyAC * dyAC);
                const distBC = Math.sqrt(dxBC * dxBC + dyBC * dyBC);

                if (distAC < CONFIG.connectionDistance && distBC < CONFIG.connectionDistance) {
                  // Draw filled data mesh structure
                  ctx.fillStyle = CONFIG.colors.blueDim(0.015 * alphaRatio);
                  ctx.beginPath();
                  ctx.moveTo(nodeA.x, nodeA.y);
                  ctx.lineTo(nodeB.x, nodeB.y);
                  ctx.lineTo(nodeC.x, nodeC.y);
                  ctx.closePath();
                  ctx.fill();
                }
              }
            }
          }
        }
      }

      // 4. Render Nodes and Data Labels
      for (const n of nodes) {
        // Varying opacities to build deep visual layers & holographic look
        const opacityFlicker = 0.75 + 0.25 * Math.sin(time * 0.002 + n.phase);
        const currentOpacity = n.baseOpacity * opacityFlicker;

        // Glowing core dot
        ctx.fillStyle = n.isDrifter 
          ? CONFIG.colors.blueDim(currentOpacity * 1.2) 
          : CONFIG.colors.cyanDim(currentOpacity);
        
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.size, 0, Math.PI * 2);
        ctx.fill();

        // Render small digital coordinate/label next to nodes
        if (n.label) {
          const textAlpha = currentOpacity * 0.8;
          ctx.font = "9px ui-monospace, Consolas, 'SF Mono', monospace";
          ctx.fillStyle = CONFIG.colors.cyanDim(textAlpha);
          ctx.fillText(n.label, n.x + 8, n.y + 3);

          // Draw small link line to the label
          ctx.strokeStyle = CONFIG.colors.cyanDim(textAlpha * 0.3);
          ctx.lineWidth = 0.5;
          ctx.beginPath();
          ctx.moveTo(n.x + 1, n.y);
          ctx.lineTo(n.x + 6, n.y);
          ctx.stroke();
        }
      }
    }

    // Animation frame orchestrator
    function frame(time: number) {
      if (!isVisible || pausedRef.current) return;
      updateAndRender(time);
      animationFrameId = requestAnimationFrame(frame);
    }

    // Window/Section-wide cursor position capture
    function handleMouseMove(e: MouseEvent) {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      // Relative mouse tracking coordinates
      mouseRef.current.x = e.clientX - rect.left;
      mouseRef.current.y = e.clientY - rect.top;
    }

    function handleMouseLeave() {
      mouseRef.current.x = -9999;
      mouseRef.current.y = -9999;
    }

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseout", handleMouseLeave);

    // "If the user can't see it, freeze it" - Using IntersectionObserver to pause loop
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
    resumeRef.current = () => {
      cancelAnimationFrame(animationFrameId);
      if (isVisible) animationFrameId = requestAnimationFrame(frame);
    };

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseout", handleMouseLeave);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    pausedRef.current = paused;
    if (!paused) resumeRef.current();
  }, [paused]);

  return (
    <canvas 
      ref={canvasRef} 
      className="absolute inset-0 w-full h-full block bg-black" 
      style={{ mixBlendMode: "screen" }}
    />
  );
}