// Runs inside `bun run build`, after Vite (UI polish Phase 10).
//
// Link previews (WhatsApp, Slack, LinkedIn, X) read the HTML the server sends and run
// no JavaScript, so a single-page app shows the same card for every address. This writes
// one copy of dist/index.html per public page with that page's own title, description,
// og:* / twitter:* tags and canonical link, from shared/publicPages.json (the same list
// the pages' tab titles come from). `/` is the rewritten dist/index.html itself; the
// others are dist/<name>.html, and scripts/vercel-build.mjs routes each exact path to its
// file before the single-page fallback.
//
// It fails the build if a tag it must replace is missing, or if sitemap.xml / robots.txt
// name a different address or page list than the one list.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Where each public path is written, relative to dist/. */
export const fileFor = (path) => (path === "/" ? "index.html" : `${path.slice(1)}.html`);

const esc = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Replace the content of one tag; throw when the template doesn't have it (never silently skip). */
function setTag(html, pattern, replacement, label) {
  if (!pattern.test(html)) throw new Error(`index.html has no ${label} to replace`);
  return html.replace(pattern, () => replacement);
}

/** The template with one page's own tags. Pure: nothing is read or written here. */
export function renderPage(template, origin, page) {
  const url = `${origin}${page.path}`;
  const title = esc(page.title);
  const description = esc(page.description);
  let html = template;
  html = setTag(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`, "<title>");
  html = setTag(html, /<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${description}" />`, "meta description");
  html = setTag(html, /<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${title}" />`, "og:title");
  html = setTag(html, /<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${description}" />`, "og:description");
  html = setTag(html, /<meta property="og:url" content="[^"]*"\s*\/?>/, `<meta property="og:url" content="${esc(url)}" />`, "og:url");
  html = setTag(html, /<meta name="twitter:title" content="[^"]*"\s*\/?>/, `<meta name="twitter:title" content="${title}" />`, "twitter:title");
  html = setTag(html, /<meta name="twitter:description" content="[^"]*"\s*\/?>/, `<meta name="twitter:description" content="${description}" />`, "twitter:description");
  // The canonical link: the app adds the same one in the browser (hooks/usePageMeta.ts).
  html = html.replace(/[ \t]*<link rel="canonical"[^>]*>\r?\n?/g, "");
  // `/` is dist/index.html, which also answers every other address that has no file of its own
  // (a job page, /login, the app), so it must NOT name itself canonical; the app adds it for `/` in the browser.
  if (page.path !== "/") html = setTag(html, /[ \t]*<\/head>/, `    <link rel="canonical" href="${esc(url)}" />\n  </head>`, "</head>");
  return html;
}

/** The live origin is written once in index.html (og:url); read it from there. */
export function originOf(template) {
  const match = template.match(/<meta property="og:url" content="([^"]+)"/);
  if (!match) throw new Error("index.html has no og:url to read the live address from");
  return new URL(match[1]).origin;
}

function main() {
  const dist = fileURLToPath(new URL("../dist", import.meta.url));
  const listFile = fileURLToPath(new URL("../../shared/publicPages.json", import.meta.url));
  const { pages } = JSON.parse(readFileSync(listFile, "utf8"));
  const template = readFileSync(join(dist, "index.html"), "utf8");
  const origin = originOf(template);
  const problems = [];

  for (const page of pages) {
    const html = renderPage(template, origin, page);
    writeFileSync(join(dist, fileFor(page.path)), html);
    for (const needle of [`<title>${esc(page.title)}</title>`, `property="og:url" content="${origin}${page.path}"`, ...(page.path === "/" ? [] : [`rel="canonical" href="${origin}${page.path}"`]), `property="og:image" content="${origin}/og-image.png"`]) {
      if (!html.includes(needle)) problems.push(`  ${fileFor(page.path)} is missing ${needle}`);
    }
  }

  // sitemap.xml and robots.txt must say the same address and list the same pages.
  const sitemap = readFileSync(join(dist, "sitemap.xml"), "utf8");
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
  const expected = pages.map((p) => `${origin}${p.path}`).sort();
  if (JSON.stringify(listed) !== JSON.stringify(expected)) {
    problems.push(`  sitemap.xml lists\n    ${listed.join("\n    ")}\n  but shared/publicPages.json says\n    ${expected.join("\n    ")}`);
  }
  const robots = readFileSync(join(dist, "robots.txt"), "utf8");
  if (!robots.includes(`Sitemap: ${origin}/sitemap.xml`)) problems.push(`  robots.txt does not point at ${origin}/sitemap.xml`);

  if (problems.length) {
    console.error(`\nPreview pages failed:\n${problems.join("\n")}\n`);
    process.exit(1);
  }
  console.log(`Preview pages written: ${pages.map((p) => fileFor(p.path)).join(", ")} (${origin}).`);
}

// Run only when started directly (`node scripts/writePreviewPages.mjs`), not when a test imports the helpers.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
