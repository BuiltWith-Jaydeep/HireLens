// The tab title, and for the eight public pages also the meta description and
// the canonical link (phases.md B19 — what search engines and link previews read).
// index.html carries the homepage's values as the default; a page that passes
// no description gets that default back, and no canonical link.

import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import publicPages from "@shared/publicPages.json";

// The title and description of the eight public pages live in shared/publicPages.json,
// the same list the build reads to write each page's link preview (UI polish Phase 10).
type PublicPage = { path: string; title: string; description: string };
const PAGES: readonly PublicPage[] = publicPages.pages;

function pageFor(path: string): PublicPage {
  const page = PAGES.find((p) => p.path === path);
  if (!page) throw new Error(`No entry for ${path} in shared/publicPages.json`);
  return page;
}

export const DEFAULT_DESCRIPTION = pageFor("/").description;

function meta(name: string): HTMLMetaElement {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!tag) {
    tag = document.createElement("meta");
    tag.name = name;
    document.head.appendChild(tag);
  }
  return tag;
}

/** `description` given = a public page: it is described and gets a canonical link (not `/`: see writePreviewPages.mjs). */
export function usePageMeta(title: string, description?: string) {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = title;
    meta("description").content = description ?? DEFAULT_DESCRIPTION;
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (description) {
      if (!canonical) {
        canonical = document.createElement("link");
        canonical.rel = "canonical";
        document.head.appendChild(canonical);
      }
      canonical.href = `${window.location.origin}${pathname === "/" ? "/" : pathname.replace(/\/+$/, "")}`;
    } else {
      canonical?.remove();
    }
  }, [title, description, pathname]);
}

/** A public page: its title and description come from shared/publicPages.json by path. */
export function usePublicPageMeta(path: string) {
  const { title, description } = pageFor(path);
  usePageMeta(title, description);
}
