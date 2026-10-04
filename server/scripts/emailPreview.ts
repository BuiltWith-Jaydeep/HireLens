// `bun run email:preview` — writes every sample email as a page into
// server/email-preview/ (git-ignored) with an index to click through, and
// prints each email's HTML size (Gmail cuts an email off above about 102 KB).
import { cp, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { escapeHtml, heroFileOf, renderEmailHtml, renderEmailText } from "../src/lib/email/layout.js";
import { SAMPLES } from "./emailSamples.js";

const root = path.join(import.meta.dir, "..");
const out = path.join(root, "email-preview");
await mkdir(out, { recursive: true });
await cp(path.join(root, "src", "lib", "email", "heroes"), path.join(out, "img"), { recursive: true });

const pages: string[] = [];
for (const [i, { title, mail }] of SAMPLES.entries()) {
  const html = renderEmailHtml(mail, (name) => (name === "hero" ? `img/${heroFileOf(mail)}` : `img/${name}.png`));
  const file = `${String(i + 1).padStart(2, "0")}-${mail.kind}-${mail.audience}`;
  await writeFile(path.join(out, `${file}.html`), html);
  await writeFile(path.join(out, `${file}.txt`), renderEmailText(mail));
  const kb = Buffer.byteLength(html) / 1024;
  console.log(`${file.padEnd(44)} ${kb.toFixed(1)} KB`);
  pages.push(
    `<section><h2>${i + 1}. ${escapeHtml(title)}</h2><p><b>Subject:</b> ${escapeHtml(mail.subject)} &middot; ${kb.toFixed(1)} KB &middot; <a href="${file}.html" target="_blank">open alone</a> &middot; <a href="${file}.txt" target="_blank">plain text</a></p><div class="row"><iframe src="${file}.html" class="wide"></iframe><iframe src="${file}.html" class="phone"></iframe></div></section>`
  );
}

await writeFile(
  path.join(out, "index.html"),
  `<!doctype html><meta charset="utf-8"><title>HireLens emails</title>
<style>body{font:15px/1.5 system-ui;margin:0;padding:24px;background:#dfe6ee;color:#0f172a}h1{margin:0 0 4px}section{margin:28px 0 48px}
.row{display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap}iframe{border:1px solid #c5d0dd;border-radius:14px;background:#fff;height:980px}
.wide{width:680px}.phone{width:380px}a{color:#0f766e}</style>
<h1>HireLens emails — ${SAMPLES.length} samples</h1><p>Left: desktop width. Right: phone width. Made-up data.</p>${pages.join("")}`
);
console.log(`\nOpen ${path.join(out, "index.html")}`);
