// "Tokens only" check (docs/rules.md rule 22, docs/design.md §2/§5).
//
// Components use the design tokens, never a raw colour, radius, shadow, global
// z-index or text size. This script lists every offender in client/src and
// exits 1 when there is one. Run it with `bun run lint` (or on its own:
// `node scripts/checkTokens.mjs`, add `--summary` for counts per file).
//
// What is NOT an offender:
//  - a line that declares a custom property (`--name: value;`) — that is where a
//    token is defined;
//  - tests, src/test/, comments;
//  - a line (or the line after) marked `token-ok: <reason>` — artwork or a value that
//    must stay literal (a canvas colour ramp, an SVG mask). The reason is the review;
//  - the files in BRAND below (logo drawings, the gate's ring) — for good;
//  - the files in TEMPORARY below — screens a later phase rewrites or deletes.
//    Phase 4 (auth port) and Phase 8 (404) must EMPTY that list.
//
// Warnings (printed, do not fail): motion and half-step spacing in the MOTION_LATER
// files (landing, site, intro: Phase 9). Everywhere else both fail (Phase 5 removed
// the half steps; the 2 px icon nudge is the `mt-nudge` token).

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../src", import.meta.url));

/** Brand drawings and the gate: they are artwork, not UI. Exempt for good. */
const BRAND = [
  "components/site/VectorWordmark.tsx",
  "components/landing/signaturePaths.ts",
  "components/landing/teamPortrait.ts",
  "features/auth/LensGate.tsx",
  "components/night/ChooserArt.tsx", // the role chooser's lanyard and review seal drawings (brand art)
];

/** Rewritten or deleted by a later phase. Phase 4 emptied the auth ones, Phase 8 the 404. */
const TEMPORARY = [
  // Phase 8 (new 404)
  /^pages\/NotFoundPage\.(tsx|css)$/,
];

/**
 * Motion that keeps its own timing until a later phase rewrites it: the landing, site, intro and
 * marketing CSS (Phase 9) and the email web view. A raw duration or easing there is a warning;
 * everywhere else it fails (rules.md Rule 23). The auth screens and the old 404 are in TEMPORARY.
 */
const MOTION_LATER = [
  /^components\/(landing|site|intro)\//,
  /^layouts\/marketing\.css$/,
  /^pages\/public\/EmailViewPage\.tsx$/,
];
const isMotionRule = (rule) => rule === "duration" || rule === "easing" || rule === "spacing";

const PAL = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const COLOR_UTIL = "bg|text|border|from|to|via|ring|fill|stroke|divide|outline|decoration|placeholder|caret|accent|shadow";

/** [rule, message, regex, severity] — checked on every non-comment, non-token line. */
const RULES = [
  ["colour", "raw colour", /(?<![\w&/-])#[0-9a-fA-F]{3,8}\b(?![\w-])/, "error"],
  ["colour", "raw colour", /\b(rgba?|hsla?|oklch|oklab|lab|lch)\((?![^)]*var\()/, "error"],
  ["colour", "Tailwind palette colour", new RegExp(`\\b(${COLOR_UTIL})-(${PAL})-\\d{2,3}\\b`), "error"],
  ["colour", "white/black utility", /\b(bg|text|border|ring|from|to|via|fill|stroke|divide)-(white|black)(\/\d+)?(?![\w-])/, "error"],
  ["colour", "arbitrary colour", /\b(bg|text|border|ring|fill|stroke)-\[#/, "error"],
  ["radius", "Tailwind radius (use r-sm / r-md / r-lg / r-xl)", /\brounded(-(t|b|l|r|tl|tr|bl|br|s|e|ss|se|es|ee))?-(sm|md|lg|xl|2xl|3xl)\b/, "error"],
  ["radius", "arbitrary radius", /\brounded(-[a-z]+)?-\[/, "error"],
  ["radius", "literal border-radius", /border-radius:\s*(?!var\(|0\b|inherit|50%|999|9999|100%|none)[0-9.]/, "error"],
  ["shadow", "Tailwind shadow (use elev-1 … elev-5)", /(?<![\w-])shadow-(sm|md|lg|xl|2xl|inner|\[(?!var\())/, "error"],
  ["shadow", "bare shadow class (use elev-1 … elev-5)", /(?:className|cn\()[^\n]*[\s"'`]shadow[\s"'`]/, "error"],
  ["shadow", "literal box-shadow", /box-shadow:\s*(?!var\(|none|inherit|initial)[0-9a-z-]/i, "error"],
  ["z-index", "global z-index (use a --z-* layer)", /\bz-(\[|[3-9]\d|[1-9]\d{2,})/, "error"],
  ["z-index", "global z-index (use a --z-* layer)", /z-index:\s*([3-9]\d|[1-9]\d{2,})\b/, "error"],
  ["z-index", "global zIndex (use a --z-* layer)", /zIndex:\s*([3-9]\d|[1-9]\d{2,})\b/, "error"],
  ["type", "arbitrary text size (use the type scale)", /\btext-\[\d+(\.\d+)?(px|rem)\]/, "error"],
  ["icon", "inline <svg> (use an icon from components/ui/icons.tsx)", /<svg\b/, "error"],
  ["spacing", "half-step spacing (use the 4-px scale; mt-nudge for a 2 px icon nudge)", /(?<![\w-])-?(p|px|py|pt|pb|pl|pr|ps|pe|m|mx|my|mt|mb|ml|mr|ms|me|gap|gap-x|gap-y|space-x|space-y)-(0\.5|1\.5|2\.5|3\.5)(?![\w.-])/, "error"],
  // Motion presets only (Phase 2, rules.md Rule 23): a duration or an easing curve is a token.
  ["duration", "raw duration (use --dur-* or Tailwind duration-(--dur-*))", /(?<![\w-])duration-\d+|\bduration:\s*[0-9.]+|(transition|animation)(-duration|-delay)?:[^;]*\b\d+(\.\d+)?m?s\b/, "error"],
  ["duration", "raw duration in CSS (use a --dur-* token)", /\b\d+(\.\d+)?(ms|s)\b/, "error", "css"],
  ["easing", "raw easing curve (use --ease-out / --ease-in / --ease-in-out)", /cubic-bezier\(/, "error"],
  ["easing", "Tailwind easing class (the default is already --ease-out; use a token via ease-(--ease-in))", /(?<![\w-])ease-(in|out|in-out|linear)(?![\w-])/, "error", "ts"],
];

const isExempt = (rel) => BRAND.includes(rel) || TEMPORARY.some((r) => r.test(rel));

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === "test" ? [] : walk(p);
    return /\.(tsx?|css)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

const hits = [];
for (const file of walk(src)) {
  const rel = relative(src, file).replaceAll("\\", "/");
  if (isExempt(rel)) continue;
  const css = rel.endsWith(".css");
  let inBlockComment = false;
  let inTokenValue = false;
  let prevRaw = "";
  readFileSync(file, "utf8").split(/\r?\n/).forEach((raw, i) => {
    const before = prevRaw;
    prevRaw = raw;
    let line = raw;
    if (inBlockComment) {
      if (!line.includes("*/")) return;
      line = line.slice(line.indexOf("*/") + 2);
      inBlockComment = false;
    }
    // Strip comments (block, then line) so a colour named in a comment is not flagged.
    line = line.replace(/\/\*.*?\*\//g, "");
    if (line.includes("/*")) {
      line = line.slice(0, line.indexOf("/*"));
      inBlockComment = true;
    }
    if (!css || !/url\(/.test(line)) line = line.replace(/(^|[^:"'`])\/\/.*$/, "$1");
    if (/^\s*\*/.test(raw) && !css) return;
    // A token definition: `--name: value;` (may continue over several lines).
    if (inTokenValue) {
      if (line.includes(";")) inTokenValue = false;
      return;
    }
    if (/^\s*--[\w-]+\s*:/.test(line)) {
      if (!line.includes(";")) inTokenValue = true;
      return;
    }
    if (!line.trim()) return;
    if (raw.includes("token-ok") || before.includes("token-ok")) return;
    for (const [rule, message, re, severity, only] of RULES) {
      if (rule === "icon" && css) continue;
      if (only === "css" && !css) continue;
      if (only === "ts" && css) continue;
      if (re.test(line)) {
        // Motion and spacing in files a later phase rewrites are warnings, not failures.
        const sev = isMotionRule(rule) && MOTION_LATER.some((r) => r.test(rel)) ? "warn" : severity;
        hits.push({ rel, line: i + 1, rule, message, severity: sev, text: raw.trim().slice(0, 110) });
      }
    }
  });
}

const errors = hits.filter((h) => h.severity === "error");
const warns = hits.filter((h) => h.severity === "warn");
const summary = process.argv.includes("--summary");

function group(list, key) {
  const m = new Map();
  for (const h of list) m.set(h[key], (m.get(h[key]) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

if (summary) {
  console.log("errors by rule:", group(errors, "rule").map(([k, n]) => `${k} ${n}`).join(" · "));
  console.log("errors by file:");
  for (const [f, n] of group(errors, "rel")) console.log(`  ${String(n).padStart(4)}  ${f}`);
  console.log("warnings by rule:", group(warns, "rule").map(([k, n]) => `${k} ${n}`).join(" · "));
} else {
  for (const h of errors) console.error(`${h.rel}:${h.line}  [${h.rule}] ${h.message}\n    ${h.text}`);
  if (warns.length) {
    console.log(`\n${warns.length} warning(s): ${group(warns, "rule").map(([k, n]) => `${k} ${n}`).join(" · ")} (run with --summary for files)`);
  }
}

if (errors.length) {
  console.error(
    `\nToken check failed: ${errors.length} raw value(s) in components. Use a design token ` +
      "(docs/design.md §2/§5, docs/rules.md rule 22) — never a raw colour, radius, shadow, global z-index or text size."
  );
  process.exit(1);
}
console.log("Token check passed: no raw colours, radii, shadows, z-index layers or text sizes in components.");
