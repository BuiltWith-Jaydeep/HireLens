// The animated picture at the top of every email (B15): `bun run email:heroes`.
//
// Each hero is drawn here as SVG, one frame at a time, and encoded as a GIF by
// sharp — this file is the source, `src/lib/email/heroes/*.gif` the output.
//
// Rules every hero keeps (email clients differ):
//   • frame 1 is the complete picture — Outlook on Windows shows only that one;
//   • the last frame is the same complete picture, and the GIF plays twice, then rests;
//   • no words inside the picture — anything a reader needs is real text in the email.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

export const ACCENTS = {
  candidate: "#f97362",
  recruiter: "#8b5cf6",
  admin: "#2da8b8",
  superadmin: "#d97706",
} as const;
export type Audience = keyof typeof ACCENTS;

export type HeroFamily = "verify" | "approved" | "stage-start" | "celebrate" | "closed" | "alert";

/** Only the pairs an email really uses are rendered. */
export const HEROES: [HeroFamily, Audience][] = [
  ["verify", "candidate"],
  ["verify", "recruiter"],
  ["verify", "admin"],
  ["approved", "candidate"],
  ["approved", "recruiter"],
  ["approved", "admin"],
  ["stage-start", "candidate"],
  ["celebrate", "candidate"],
  ["closed", "admin"],
  ["closed", "recruiter"],
  ["alert", "recruiter"],
  ["alert", "admin"],
  ["alert", "superadmin"],
];

const W = 560;
const H = 200;
const SCALE = 1.5;
const FRAMES = 22;
const FRAME_MS = 70;
const REST_MS = 1600;

// ---------------------------------------------------------------- helpers ---

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const ease = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
/** 0 at both ends, 1 in the middle. */
const bump = (t: number) => Math.sin(Math.PI * clamp(t));
/** A line that is whole at t = 0, vanishes, and is drawn again. */
const redraw = (t: number) => (t < 0.1 ? 1 - t / 0.1 : ease((t - 0.1) / 0.45));
const n = (v: number) => v.toFixed(1);

function mix(hex: string, withHex: string, amount: number): string {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(withHex.slice(1), 16);
  const ch = (shift: number) => Math.round(((a >> shift) & 255) * (1 - amount) + ((b >> shift) & 255) * amount);
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, "0")).join("")}`;
}

/** A stroked path that can be drawn part of the way. */
const stroke = (d: string, length: number, part: number, color: string, width = 7) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${length}" stroke-dashoffset="${n(length * (1 - clamp(part)))}"/>`;

// ----------------------------------------------------------------- scenes ---

// Still on purpose: a backdrop that moves makes every frame a whole new picture (1.4 MB a GIF).
function backdrop(accent: string): string {
  const tint = mix(accent, "#ffffff", 0.78);
  const tint2 = mix(accent, "#ffffff", 0.9);
  return `
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${tint}"/><stop offset="1" stop-color="${tint2}"/></linearGradient>
  <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="26"/></filter>
  <clipPath id="panel"><rect width="${W}" height="${H}" rx="22"/></clipPath>
</defs>
<g clip-path="url(#panel)">
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <circle cx="90" cy="40" r="70" fill="${mix(accent, "#ffffff", 0.45)}" filter="url(#soft)" opacity=".7"/>
  <circle cx="480" cy="170" r="80" fill="${mix(accent, "#ffffff", 0.3)}" filter="url(#soft)" opacity=".4"/>
</g>`;
}

/** Small glass beads that bob. */
function beads(accent: string, t: number): string {
  const spots = [
    [70, 150, 9],
    [150, 52, 6],
    [410, 44, 8],
    [500, 110, 6],
    [120, 108, 4],
    [455, 150, 4],
  ] as const;
  return spots
    .map(([x, y, r], i) => {
      const dy = Math.sin(2 * Math.PI * t + i * 1.3) * 4 - Math.sin(i * 1.3) * 4;
      return `<circle cx="${x}" cy="${n(y + dy)}" r="${r}" fill="#ffffff" fill-opacity=".7" stroke="${accent}" stroke-opacity=".35" stroke-width="1.5"/>`;
    })
    .join("");
}

/** The glass lens in the middle, with a ring that pulses out of it. */
function lens(accent: string, t: number, cx = W / 2, cy = H / 2, r = 54): string {
  const p = clamp((t - 0.2) / 0.6);
  return `
<circle cx="${cx}" cy="${cy}" r="${n(r + 34 * ease(p))}" fill="none" stroke="${accent}" stroke-width="2.5" opacity="${n(0.55 * bump(p))}"/>
<circle cx="${cx}" cy="${cy}" r="${r + 12}" fill="#ffffff" fill-opacity=".35"/>
<circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffffff" fill-opacity=".86" stroke="#ffffff" stroke-width="3"/>
<circle cx="${cx}" cy="${cy}" r="${r - 5}" fill="none" stroke="${accent}" stroke-opacity=".35" stroke-width="1.5"/>`;
}

const SCENES: Record<HeroFamily, (accent: string, t: number) => string> = {
  // A shield whose tick is drawn again.
  verify: (accent, t) => {
    const deep = mix(accent, "#0f172a", 0.25);
    return `${lens(accent, t)}
<path d="M280 66 l28 10 v22 c0 18 -12 30 -28 37 c-16 -7 -28 -19 -28 -37 v-22 z" fill="${mix(accent, "#ffffff", 0.8)}" stroke="${deep}" stroke-width="5" stroke-linejoin="round"/>
${stroke("M267 100 l10 10 l17 -19", 40, redraw(t), deep, 6)}`;
  },

  // A tick in a ring, with sparks.
  approved: (accent, t) => {
    const deep = mix(accent, "#0f172a", 0.25);
    const sparks = [
      [208, 62],
      [352, 70],
      [220, 142],
      [346, 138],
    ]
      .map(([x, y], i) => {
        const s = 0.6 + 0.6 * bump((t - 0.3 - i * 0.06) / 0.4);
        return `<path d="M0 -8 L2 -2 L8 0 L2 2 L0 8 L-2 2 L-8 0 L-2 -2 Z" fill="${accent}" opacity="${n(0.45 + 0.5 * bump((t - 0.3 - i * 0.06) / 0.4))}" transform="translate(${x} ${y}) scale(${n(s)})"/>`;
      })
      .join("");
    return `${lens(accent, t)}${sparks}
<circle cx="280" cy="100" r="30" fill="${accent}"/>
${stroke("M266 101 l10 10 l19 -21", 44, redraw(t), "#ffffff", 7)}
<circle cx="280" cy="100" r="30" fill="none" stroke="${deep}" stroke-opacity=".25" stroke-width="2"/>`;
  },

  // A pipeline track; the first stop is lit and the next ones wait.
  "stage-start": (accent, t) => {
    const xs = [92, 186, 280, 374, 468];
    const pop = 1 + 0.18 * bump((t - 0.15) / 0.5);
    const p = clamp((t - 0.2) / 0.6);
    const stops = xs
      .map((x, i) =>
        i === 0
          ? `<circle cx="${x}" cy="100" r="${n(18 + 30 * ease(p))}" fill="none" stroke="${accent}" stroke-width="2.5" opacity="${n(0.6 * bump(p))}"/>
<circle cx="${x}" cy="100" r="${n(22 * pop)}" fill="${accent}" stroke="#ffffff" stroke-width="4"/>
${stroke(`M${x - 9} 101 l6 6 l12 -13`, 28, redraw(t), "#ffffff", 5)}`
          : `<circle cx="${x}" cy="100" r="15" fill="#ffffff" fill-opacity=".9" stroke="${accent}" stroke-opacity="${i === 4 ? 0.9 : 0.4}" stroke-width="2.5"/>${
              i === 4 ? `<path d="M0 -7 L2 -2 L7 0 L2 2 L0 7 L-2 2 L-7 0 L-2 -2 Z" fill="${accent}" transform="translate(${x} 100)"/>` : ""
            }`
      )
      .join("");
    // A light that runs down the track towards what comes next.
    const run = 92 + (468 - 92) * ease((t - 0.25) / 0.6);
    return `
<line x1="${xs[0]}" y1="100" x2="${xs[4]}" y2="100" stroke="#ffffff" stroke-width="10" stroke-linecap="round" opacity=".9"/>
<line x1="${xs[0]}" y1="100" x2="${xs[4]}" y2="100" stroke="${accent}" stroke-opacity=".3" stroke-width="3" stroke-dasharray="2 9" stroke-linecap="round"/>
<circle cx="${n(run)}" cy="100" r="5" fill="${accent}" opacity="${n(bump((t - 0.25) / 0.6))}"/>
${stops}`;
  },

  // A star in the lens and confetti that lands where it started.
  celebrate: (accent, t) => {
    const colors = [accent, "#34d399", "#22d3ee", "#3b82f6", "#fbbf24", mix(accent, "#ffffff", 0.4)];
    const rest = Array.from({ length: 26 }, (_, i) => {
      const a = (i * 137.5 * Math.PI) / 180;
      const d = 78 + ((i * 53) % 150);
      return [280 + Math.cos(a) * d * 1.25, 100 + Math.sin(a) * d * 0.48, (i * 47) % 180] as const;
    });
    const fly = t < 0.1 ? 1 : ease((t - 0.1) / 0.55);
    const fade = t < 0.1 ? 1 - t / 0.1 : clamp((t - 0.1) / 0.2);
    const confetti = rest
      .map(([x, y, rot], i) => {
        const px = 280 + (x - 280) * fly;
        const py = 100 + (y - 100) * fly - 26 * bump((t - 0.1) / 0.55);
        const spin = rot + 220 * (1 - fly);
        return i % 3 === 0
          ? `<circle cx="${n(px)}" cy="${n(py)}" r="4" fill="${colors[i % colors.length]}" opacity="${n(fade)}"/>`
          : `<rect x="-5" y="-2.5" width="10" height="5" rx="1.5" fill="${colors[i % colors.length]}" opacity="${n(fade)}" transform="translate(${n(px)} ${n(py)}) rotate(${n(spin)})"/>`;
      })
      .join("");
    const beat = 1 + 0.12 * bump((t - 0.1) / 0.4);
    return `${confetti}${lens(accent, t)}
<path d="M0 -30 L8.8 -9.3 L31 -7.4 L14.2 7.3 L19.2 29 L0 17.6 L-19.2 29 L-14.2 7.3 L-31 -7.4 L-8.8 -9.3 Z" fill="${accent}" stroke="${mix(accent, "#0f172a", 0.2)}" stroke-width="2.5" stroke-linejoin="round" transform="translate(280 101) scale(${n(beat)})"/>`;
  },

  // The closing numbers: bars that grow back, and a seal.
  closed: (accent, t) => {
    const deep = mix(accent, "#0f172a", 0.25);
    const bars = (
      [
        [196, 74],
        [232, 52],
        [268, 92],
        [304, 38],
      ] as const
    )
      .map(([x, h], i) => {
        const g = t < 0.1 ? 1 - 0.75 * (t / 0.1) : 0.25 + 0.75 * ease((t - 0.1 - i * 0.05) / 0.4);
        const hh = h * g;
        return `<rect x="${x}" y="${n(150 - hh)}" width="24" height="${n(hh)}" rx="7" fill="${i === 2 ? accent : mix(accent, "#ffffff", 0.45)}"/>`;
      })
      .join("");
    const p = clamp((t - 0.3) / 0.6);
    return `
<rect x="166" y="36" width="228" height="132" rx="20" fill="#ffffff" fill-opacity=".8" stroke="#ffffff" stroke-width="3"/>
<line x1="186" y1="150" x2="340" y2="150" stroke="${deep}" stroke-opacity=".25" stroke-width="2" stroke-linecap="round"/>
${bars}
<circle cx="372" cy="62" r="${n(26 + 20 * ease(p))}" fill="none" stroke="${accent}" stroke-width="2.5" opacity="${n(0.6 * bump(p))}"/>
<circle cx="372" cy="62" r="26" fill="${accent}" stroke="#ffffff" stroke-width="4"/>
${stroke("M361 63 l8 8 l14 -16", 33, redraw(t), "#ffffff", 5.5)}`;
  },

  // A bell that rings.
  alert: (accent, t) => {
    const deep = mix(accent, "#0f172a", 0.25);
    const swing = Math.sin(t * Math.PI * 5) * 14 * bump(t);
    const dot = 1 + 0.35 * bump((t - 0.2) / 0.5);
    return `${lens(accent, t)}
<g transform="rotate(${n(swing)} 280 72)">
  <path d="M280 70 c-15 0 -24 11 -24 26 v14 l-8 12 h64 l-8 -12 v-14 c0 -15 -9 -26 -24 -26 z" fill="${mix(accent, "#ffffff", 0.75)}" stroke="${deep}" stroke-width="5" stroke-linejoin="round"/>
  <path d="M272 128 a8 8 0 0 0 16 0" fill="none" stroke="${deep}" stroke-width="5" stroke-linecap="round"/>
  <line x1="280" y1="64" x2="280" y2="70" stroke="${deep}" stroke-width="5" stroke-linecap="round"/>
</g>
<circle cx="304" cy="76" r="${n(9 * dot)}" fill="${accent}" stroke="#ffffff" stroke-width="3"/>`;
  },
};

export function heroSvg(family: HeroFamily, audience: Audience, t: number): string {
  const accent = ACCENTS[audience];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W * SCALE}" height="${H * SCALE}" viewBox="0 0 ${W} ${H}">${backdrop(accent)}${
    family.startsWith("stage") || family === "closed" ? "" : beads(accent, t)
  }${SCENES[family](accent, t)}</svg>`;
}

export const heroFile = (family: HeroFamily, audience: Audience) => `${family}-${audience}.gif`;

async function build(): Promise<void> {
  const out = path.join(import.meta.dir, "..", "src", "lib", "email", "heroes");
  await mkdir(out, { recursive: true });
  for (const [family, audience] of HEROES) {
    const frames = await Promise.all(
      Array.from({ length: FRAMES }, (_, i) =>
        sharp(Buffer.from(heroSvg(family, audience, i / (FRAMES - 1))))
          .flatten({ background: "#ffffff" })
          .png()
          .toBuffer()
      )
    );
    const gif = await sharp(frames, { join: { animated: true } })
      .gif({ loop: 2, delay: frames.map((_, i) => (i === FRAMES - 1 ? REST_MS : FRAME_MS)), colours: 64, effort: 7, dither: 0, interFrameMaxError: 6, interPaletteMaxError: 20 })
      .toBuffer();
    await writeFile(path.join(out, heroFile(family, audience)), gif);
    console.log(`${heroFile(family, audience).padEnd(28)} ${(gif.length / 1024).toFixed(0)} KB`);
  }
  // The logo as PNG: Outlook on Windows doesn't show WebP.
  const brand = path.join(import.meta.dir, "..", "..", "client", "public", "photoes", "brand");
  for (const name of ["owl", "wordmark"]) {
    await sharp(path.join(brand, `${name}.webp`)).resize({ width: name === "owl" ? 186 : 372 }).png().toFile(path.join(out, `${name}.png`));
  }
}

if (import.meta.main) await build();
