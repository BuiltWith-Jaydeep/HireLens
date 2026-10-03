// Navigation for the public site (landing, About, Contact, Help, job board).
//
// The app uses HashRouter, so a plain <a href="#team"> would be read as the route
// "/team". Sections are therefore reached by scrolling, never by a hash link, and
// page changes go through the browser's View Transitions API where it exists.

import { useCallback } from "react";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router-dom";
import type Lenis from "lenis";

export const INSTAGRAM_URL = "https://www.instagram.com/hire_lens_40";
export const GITHUB_URL = "https://github.com/BuiltWith-Jaydeep/HireLens";

/** Landing page sections, in page order. Ids match the section elements. */
export const LANDING_SECTIONS = [
  { id: "how-it-works", label: "How it works" },
  { id: "stories", label: "Stories" },
  { id: "pick-your-side", label: "Pick your side" },
  { id: "team", label: "Team" },
] as const;

let activeLenis: Lenis | null = null;
/** Set by useSmoothScroll so section jumps use the same scroller. */
export function setActiveLenis(lenis: Lenis | null) {
  activeLenis = lenis;
}

export function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function scrollToSection(id: string, instant = false) {
  const el = document.getElementById(id);
  if (!el) return;
  if (activeLenis) activeLenis.scrollTo(el, { immediate: instant, offset: -40 });
  else el.scrollIntoView({ behavior: instant || prefersReducedMotion() ? "auto" : "smooth" });
}

export function scrollToTop() {
  if (activeLenis) activeLenis.scrollTo(0);
  else window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

/** Route change with a cross-fade; falls back to a plain navigate. */
export function useSiteNavigate() {
  const navigate = useNavigate();
  return useCallback(
    (to: string, state?: unknown) => {
      const go = () => {
        flushSync(() => navigate(to, { state }));
        window.scrollTo(0, 0);
      };
      if (!document.startViewTransition || prefersReducedMotion()) go();
      else document.startViewTransition(go);
    },
    [navigate]
  );
}
