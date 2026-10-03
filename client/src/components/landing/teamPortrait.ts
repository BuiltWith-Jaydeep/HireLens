// Dot portraits for the team section: each cut-out photo becomes a cloud of points
// (brightness → size and glow, with a little depth), drawn as GL points. Switching
// member blends every point to its place in the next face. Raw WebGL, no library.

const COUNT = 11000;
const SAMPLE_W = 150;
const SAMPLE_H = 188;

const VERT = `
attribute vec3 aFrom; attribute vec3 aTo;
attribute float aLumFrom; attribute float aLumTo; attribute float aSeed;
uniform float uMix, uTime, uPx; uniform vec2 uRot, uScale;
varying float vLum;
void main() {
  float t = smoothstep(0.0, 1.0, clamp(uMix * 1.7 - aSeed * 0.7, 0.0, 1.0));
  vec3 p = mix(aFrom, aTo, t);
  float burst = sin(t * 3.14159);
  p += burst * 0.32 * vec3(sin(aSeed * 91.0 + uTime), cos(aSeed * 57.0 + uTime * 0.7), sin(aSeed * 33.0));
  p.x += sin(p.y * 7.0 + uTime * 1.3) * 0.006;
  float cy = cos(uRot.x), sy = sin(uRot.x);
  p = vec3(p.x * cy + p.z * sy, p.y, p.z * cy - p.x * sy);
  float cx = cos(uRot.y), sx = sin(uRot.y);
  p = vec3(p.x, p.y * cx - p.z * sx, p.z * cx + p.y * sx);
  float persp = 1.0 / (1.0 - p.z * 0.45);
  gl_Position = vec4(p.xy * persp * uScale, 0.0, 1.0);
  vLum = mix(aLumFrom, aLumTo, t) * (1.0 - burst * 0.35);
  gl_PointSize = uPx * (0.9 + 2.0 * vLum) * persp;
}`;

const FRAG = `
precision mediump float;
varying float vLum;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  if (dot(c, c) > 0.25) discard;
  vec3 tint = mix(vec3(0.42, 0.62, 0.78), vec3(1.0), vLum * vLum);
  gl_FragColor = vec4(tint * vLum, 1.0);
}`;

export interface PortraitEngine {
  show(index: number): void;
  setPointer(x: number, y: number): void;
  setRunning(running: boolean): void;
  destroy(): void;
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Points for one face: xyz in roughly -1..1, plus a brightness per point. */
function samplePortrait(img: HTMLImageElement) {
  const c = document.createElement("canvas");
  c.width = SAMPLE_W;
  c.height = SAMPLE_H;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, SAMPLE_W, SAMPLE_H);
  const data = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data;
  const found: number[] = [];
  for (let y = 0; y < SAMPLE_H; y++)
    for (let x = 0; x < SAMPLE_W; x++) {
      const p = (y * SAMPLE_W + x) * 4;
      if (data[p + 3] > 130) found.push(x, y, data[p] / 255);
    }
  const total = found.length / 3;
  const pos = new Float32Array(COUNT * 3);
  const lum = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    // more slots than pixels: reuse pixels with a sub-pixel jitter so it reads as dense
    const k = ((i < total ? i : Math.floor(Math.random() * total)) % total) * 3;
    const nx = ((found[k] + Math.random()) / SAMPLE_W) * 2 - 1;
    const ny = 1 - ((found[k + 1] + Math.random()) / SAMPLE_H) * 2;
    const l = found[k + 2];
    // the face sits in the upper half; the shoulders fade into the dark
    const fade = Math.min(1, Math.max(0.12, (ny + 0.95) / 0.75));
    const dome = Math.sqrt(Math.max(0, 1 - nx * nx * 1.6 - (ny - 0.25) * (ny - 0.25) * 1.4));
    pos[i * 3] = nx * 0.8;
    pos[i * 3 + 1] = ny;
    pos[i * 3 + 2] = dome * 0.38 + (l - 0.5) * 0.14;
    lum[i] = Math.pow(l, 1.25) * fade;
  }
  return { pos, lum };
}

export async function createPortraitEngine(canvas: HTMLCanvasElement, sources: string[]): Promise<PortraitEngine | null> {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: true, premultipliedAlpha: false });
  if (!gl) return null;
  const images = await Promise.all(sources.map(loadImage));

  const compile = (type: number, src: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    return shader;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  // every face uses the same shuffled slot order, so a morph looks like a swarm
  const order = new Uint32Array(COUNT);
  for (let i = 0; i < COUNT; i++) order[i] = i;
  for (let i = COUNT - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const buffer = (data: Float32Array) => {
    const b = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  };
  const faces = images.map((img) => {
    const { pos, lum } = samplePortrait(img);
    const p = new Float32Array(COUNT * 3);
    const l = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      const s = order[i];
      p.set(pos.subarray(s * 3, s * 3 + 3), i * 3);
      l[i] = lum[s];
    }
    return { pos: buffer(p), lum: buffer(l) };
  });
  const seeds = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) seeds[i] = Math.random();
  const seedBuffer = buffer(seeds);

  const attr = (name: string, buf: WebGLBuffer, size: number) => {
    const loc = gl.getAttribLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  };
  const uni = (name: string) => gl.getUniformLocation(program, name);
  const uMix = uni("uMix");
  const uTime = uni("uTime");
  const uPx = uni("uPx");
  const uRot = uni("uRot");
  const uScale = uni("uScale");

  attr("aSeed", seedBuffer, 1);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.clearColor(0, 0, 0, 0);

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let from = 0;
  let to = 0;
  let mix = 1;
  let raf = 0;
  let last = 0;
  let running = false;
  const pointer = { x: 0, y: 0 };
  const rot = { x: 0, y: 0 };

  const bind = () => {
    attr("aFrom", faces[from].pos, 3);
    attr("aTo", faces[to].pos, 3);
    attr("aLumFrom", faces[from].lum, 1);
    attr("aLumTo", faces[to].lum, 1);
  };
  bind();

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    // fit a 4:5 portrait inside the canvas
    const fit = Math.min(h, w * 1.25) * 0.86;
    gl.uniform2f(uScale, fit / w, fit / h);
    gl.uniform1f(uPx, (fit / 620) * 1.6);
  };

  const draw = (time: number) => {
    const dt = Math.min(0.05, (time - last) / 1000);
    last = time;
    if (mix < 1) mix = Math.min(1, mix + dt / 1.5);
    const sway = reduced ? 0 : Math.sin(time * 0.0004) * 0.12;
    rot.x += (pointer.x * 0.42 + sway - rot.x) * 0.06;
    rot.y += (pointer.y * 0.2 - rot.y) * 0.06;
    gl.uniform1f(uMix, mix);
    gl.uniform1f(uTime, time * 0.001);
    gl.uniform2f(uRot, rot.x, rot.y);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, COUNT);
  };
  const frame = (time: number) => {
    draw(time);
    raf = requestAnimationFrame(frame);
  };
  const ro = new ResizeObserver(() => {
    resize();
    if (!running) draw(performance.now());
  });
  ro.observe(canvas);
  resize();
  draw(performance.now());

  return {
    show(index) {
      if (index === to) return;
      from = to;
      to = index;
      mix = reduced ? 1 : 0;
      if (reduced) from = to;
      bind();
      if (!running) draw(performance.now());
    },
    setPointer(x, y) {
      pointer.x = x;
      pointer.y = y;
    },
    setRunning(next) {
      if (next === running) return;
      running = next;
      if (running) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      } else cancelAnimationFrame(raf);
    },
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
