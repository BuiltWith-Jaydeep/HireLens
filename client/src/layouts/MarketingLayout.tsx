// Dark layout for the public information pages (/about, /contact, /help):
// the shared navbar and footer around a page.

import { Suspense, useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import SiteNav from "../components/site/SiteNav";
import SiteFooter from "../components/site/SiteFooter";
import { useSmoothScroll } from "../components/site/useSmoothScroll";
import "../components/landing/landing.css";
import "./marketing.css";

const TAGS: Record<string, string> = { "/about": "About", "/contact": "Contact", "/help": "Help", "/stories": "Stories" };
/** Pages that use the full width instead of the reading column. */
const WIDE = new Set(["/contact"]);

export function MarketingLayout() {
  const { pathname } = useLocation();
  useSmoothScroll();
  // a typed URL or the back button skips the animated link, so reset the scroll here
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className="lp mk">
      <SiteNav tag={TAGS[pathname]} />
      <main className={WIDE.has(pathname) ? "mk-main mk-main--wide" : "mk-main"}>
        <Suspense fallback={<div role="status" aria-label="Loading" className="min-h-[60vh]" />}>
          <Outlet />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
