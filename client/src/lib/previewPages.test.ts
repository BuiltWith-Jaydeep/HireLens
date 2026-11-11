// UI polish Phase 10: every public page has its own link-preview tags, from one list.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain Node build script, no type declarations
import { fileFor, originOf, renderPage } from "../../scripts/writePreviewPages.mjs";
import publicPages from "@shared/publicPages.json";

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), "utf8");
const template = read("../../index.html");
const origin: string = originOf(template);
const { pages } = publicPages;

describe("public page list (shared/publicPages.json)", () => {
  it("has the eight public pages, each once, each with a title and a description", () => {
    expect(pages.map((p) => p.path).sort()).toEqual(
      ["/", "/about", "/contact", "/help", "/jobs", "/privacy", "/stories", "/terms"].sort()
    );
    for (const page of pages) {
      expect(page.title.length).toBeGreaterThan(5);
      // Preview cards cut long descriptions; keep them readable.
      expect(page.description.length).toBeLessThanOrEqual(200);
    }
    expect(new Set(pages.map((p) => p.title)).size).toBe(pages.length);
    expect(new Set(pages.map((p) => p.description)).size).toBe(pages.length);
  });

  it("names only routes that exist in App.tsx", () => {
    const app = read("../App.tsx");
    for (const page of pages) expect(app).toContain(`path="${page.path}"`);
  });

  it("agrees with index.html (the home page), sitemap.xml and robots.txt", () => {
    const home = pages.find((p) => p.path === "/")!;
    expect(template).toContain(`<title>${home.title}</title>`);
    expect(template).toContain(`<meta name="description" content="${home.description}" />`);
    const sitemap = [...read("../../public/sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
    expect(sitemap).toEqual(pages.map((p) => `${origin}${p.path}`).sort());
    expect(read("../../public/robots.txt")).toContain(`Sitemap: ${origin}/sitemap.xml`);
  });
});

describe("renderPage", () => {
  it("gives each page its own title, description, address and canonical link", () => {
    for (const page of pages) {
      const html: string = renderPage(template, origin, page);
      const url = `${origin}${page.path}`;
      expect(html).toContain(`<title>${page.title}</title>`);
      expect(html).toContain(`<meta name="description" content="${page.description}" />`);
      expect(html).toContain(`<meta property="og:title" content="${page.title}" />`);
      expect(html).toContain(`<meta property="og:description" content="${page.description}" />`);
      expect(html).toContain(`<meta property="og:url" content="${url}" />`);
      expect(html).toContain(`<meta name="twitter:title" content="${page.title}" />`);
      expect(html).toContain(`<meta name="twitter:description" content="${page.description}" />`);
      // `/` is also the fallback file for job pages, /login and the app: it names no canonical itself.
      if (page.path === "/") expect(html).not.toContain('rel="canonical"');
      else expect(html).toContain(`<link rel="canonical" href="${url}" />`);
      // The shared picture and the app itself stay as they were.
      expect(html).toContain(`<meta property="og:image" content="${origin}/og-image.png" />`);
      expect(html).toContain('<div id="root"></div>');
      expect(html.match(/<link rel="canonical"/g)?.length ?? 0).toBe(page.path === "/" ? 0 : 1);
    }
  });

  it("renders the same page twice to the same result", () => {
    const page = pages[2];
    const once: string = renderPage(template, origin, page);
    expect(renderPage(once, origin, page)).toBe(once);
  });

  it("escapes quotes and angle brackets, so a title can never break out of its tag", () => {
    const html: string = renderPage(template, origin, { path: "/x", title: 'A "quoted" <b>title</b> & more', description: 'Say "hi" <now>' });
    expect(html).toContain("<title>A &quot;quoted&quot; &lt;b&gt;title&lt;/b&gt; &amp; more</title>");
    expect(html).toContain('<meta name="description" content="Say &quot;hi&quot; &lt;now&gt;" />');
    expect(html).not.toContain("<b>title</b>");
  });

  it("refuses a template that lacks a tag, instead of silently skipping it", () => {
    expect(() => renderPage(template.replace(/<meta property="og:title"[^>]*>/, ""), origin, pages[0])).toThrow(/og:title/);
  });
});

describe("fileFor", () => {
  it("writes / as index.html and every other page as <name>.html", () => {
    expect(fileFor("/")).toBe("index.html");
    expect(fileFor("/stories")).toBe("stories.html");
  });
});
