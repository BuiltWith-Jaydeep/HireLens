// The tab title, and for the eight public pages also the meta description and
// the canonical link (phases.md B19 — what search engines and link previews read).
// index.html carries the homepage's values as the default; a page that passes
// no description gets that default back, and no canonical link.

import { useEffect } from "react";
import { useLocation } from "react-router-dom";

export const DEFAULT_DESCRIPTION =
  "HireLens is a hiring platform for companies of any field: per-job pipelines, a Kanban board, AI resume scoring and exam imports.";

function meta(name: string): HTMLMetaElement {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!tag) {
    tag = document.createElement("meta");
    tag.name = name;
    document.head.appendChild(tag);
  }
  return tag;
}

/** `description` given = a public page: it is described and gets a canonical link. */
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
