// The one build Vercel runs (root vercel.json → buildCommand), phases.md B19 step 4.
// It writes Vercel's Build Output API folder, `.vercel/output`, by hand:
//
//   static/                 the client (client/dist) + the email pictures under /email
//   functions/api.func/     the whole Express API bundled into one file + sharp beside it
//   config.json             routes (safe headers → files → each public page's preview file → /api → the SPA), the daily cron
//
// Plain Node (no dependencies) so it also runs on a laptop: `node scripts/vercel-build.mjs`
// after the three `bun install`s. Bun must be on the PATH (Vercel's build image has it).

import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { fileFor } from "../client/scripts/writePreviewPages.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, ".vercel", "output");
const fn = join(out, "functions", "api.func");
const run = (cmd, cwd = root, env = {}) => execSync(cmd, { cwd, stdio: "inherit", env: { ...process.env, ...env } });
const step = (text) => console.log(`\n▶ ${text}`);

// The Express app answers within the function's own limit; the sweep's budget is 240 s.
const MAX_DURATION_S = 300;
// Vercel Cron on Hobby fires once a day, somewhere inside the hour: 20:00 UTC = 01:30 India.
const SWEEP_SCHEDULE = "0 20 * * *";

// Backblaze B2: uploads go there straight from the browser (presigned PUT), and
// every stored file is a redirect to it. Its exact host comes from the build's
// own S3_ENDPOINT; the wildcard covers a bucket-style host.
const storageHost = (() => {
  try {
    return new URL(process.env.S3_ENDPOINT ?? "").origin;
  } catch {
    return "";
  }
})();
const STORAGE = [storageHost, "https://*.backblazeb2.com"].filter(Boolean).join(" ");

// Sentry: the browser posts error reports to the host named in its DSN.
const SENTRY = (() => {
  try {
    return new URL(process.env.VITE_SENTRY_DSN ?? "").origin;
  } catch {
    return "";
  }
})();

// The strict policy (B18 "security-checklist #89", B19 step 8). REPORT-ONLY first:
// the browser logs what it would block and blocks nothing, so the Preview can be
// checked page by page; switch the header name to enforce it once it is quiet.
//   scripts  the app's own files + the Turnstile robot check
//   styles   own files, Google Fonts, and inline style attributes (React's style={})
//   images   own, data:/blob: (the photo preview), stored files on B2
//   connect  the API (same origin), B2 for uploads, Sentry for error reports
//   frames   only the Turnstile widget
const STRICT_CSP = [
  "default-src 'self'",
  "script-src 'self' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  `img-src 'self' data: blob: ${STORAGE}`,
  `connect-src 'self' ${STORAGE} ${SENTRY}`.trim(),
  "frame-src https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// Each public page has its own copy of index.html with its own link-preview tags
// (client/scripts/writePreviewPages.mjs, run by the client build). Link-preview bots
// run no JavaScript, so the exact path must answer with that file. `/` is index.html itself.
const PREVIEW_ROUTES = JSON.parse(readFileSync(join(root, "shared", "publicPages.json"), "utf8")).pages
  .filter((page) => page.path !== "/")
  .map((page) => ({ src: `^${page.path}/?$`, dest: `/${fileFor(page.path)}` }));

// The same safe headers the frozen site had in client/vercel.json (B18), on every
// answer — "frame-ancestors 'none'" stays ENFORCED while the rest is report-only.
const SAFE_HEADERS = {
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "frame-ancestors 'none'",
  "Content-Security-Policy-Report-Only": STRICT_CSP,
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
};

step("Client: typecheck, build, bundle check");
// Sentry tags each browser report with it ("production" / "preview"); a laptop build says "local".
run("bun run build", join(root, "client"), { VITE_APP_ENV: process.env.VERCEL_ENV ?? "local" });

step("Static files");
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "static"), { recursive: true });
cpSync(join(root, "client", "dist"), join(out, "static"), { recursive: true });
// EMAIL_ASSETS_URL = <live origin>/email — the pictures every email shows (B15).
cpSync(join(root, "server", "src", "lib", "email", "heroes"), join(out, "static", "email"), { recursive: true });

step("API: one bundle for Node");
mkdirSync(fn, { recursive: true });
run(`bun build api/index.ts --target=node --format=esm --external sharp --outfile "${join(fn, "index.mjs")}"`, join(root, "server"));
// Fallback when EMAIL_ASSETS_URL is unset: the pictures travel inside the email,
// read next to the bundle (src/lib/email.ts reads ./email/heroes/ from import.meta.url).
cpSync(join(root, "server", "src", "lib", "email", "heroes"), join(fn, "email", "heroes"), { recursive: true });

// sharp is native: it can't be bundled, so it and its small dependencies are
// copied as installed (the build machine is the same Linux as the function).
const modules = join(root, "server", "node_modules");
const img = join(modules, "@img");
const native = [
  "sharp",
  "detect-libc",
  "semver",
  ...(existsSync(img) ? readdirSync(img).map((name) => `@img/${name}`) : []),
];
for (const name of native) {
  cpSync(join(modules, name), join(fn, "node_modules", name), { recursive: true, dereference: true });
}

writeFileSync(
  join(fn, ".vc-config.json"),
  JSON.stringify(
    {
      runtime: "nodejs22.x",
      handler: "index.mjs",
      launcherType: "Nodejs",
      // Express reads the raw request itself; Vercel's helpers would parse the body first.
      shouldAddHelpers: false,
      maxDuration: MAX_DURATION_S,
      regions: ["sin1"],
    },
    null,
    2
  )
);

step("Routes and cron");
writeFileSync(
  join(out, "config.json"),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: "/(.*)", headers: SAFE_HEADERS, continue: true },
        // Vite names every built file by its content: safe to keep for a year.
        { src: "/assets/(.*)", headers: { "Cache-Control": "public, max-age=31536000, immutable" }, continue: true },
        { handle: "filesystem" },
        // The public pages: their own link-preview file, ahead of the single-page fallback.
        ...PREVIEW_ROUTES,
        // The function sees the original path (/api/...), which is what Express routes on.
        { src: "/api(?:/.*)?", dest: "/api" },
        // A missing built file is a 404, not the app (a stale page then reloads itself).
        { src: "/assets/.*", status: 404 },
        // Everything else is a page of the single-page app.
        { src: "/.*", dest: "/index.html" },
      ],
      crons: [{ path: "/api/internal/sweep", schedule: SWEEP_SCHEDULE }],
    },
    null,
    2
  )
);

step("Check: sharp loads from inside the function");
run(`node -e "import('sharp').then(s => console.log('sharp', s.default.versions.sharp))"`, fn);

console.log("\n✔ .vercel/output is ready");
