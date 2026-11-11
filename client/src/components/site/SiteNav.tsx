import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { GITHUB_URL, INSTAGRAM_URL, LANDING_SECTIONS } from "./navigation";
import { SectionLink, SiteLink } from "./SiteLink";
import "./site.css";

interface SiteNavProps {
  /** Small tag under the pill: the page name, or the current landing section. */
  tag?: string;
  /** Landing only: replays the intro from the menu. */
  onReplayIntro?: () => void;
  /** Replaces "Sign in / Get started" (the job board passes the signed-in cluster). */
  account?: ReactNode;
}

const EXPLORE = [
  { to: "/jobs", label: "Job board" },
  { to: "/stories", label: "User stories" },
  { to: "/about", label: "About" },
  { to: "/help", label: "Help" },
  { to: "/contact", label: "Contact" },
];

export default function SiteNav({ tag, onReplayIntro, account }: SiteNavProps) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const wrapRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);

  // Scroll progress drives a CSS variable, so scrolling never re-renders React.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      wrap.style.setProperty("--site-progress", max > 0 ? String(Math.min(1, window.scrollY / max)) : "0");
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div ref={wrapRef} className="site-nav-wrap hero-rise-nav" data-open={open}>
      <div className="site-nav-dim" onClick={close} aria-hidden />
      <nav className="site-nav" aria-label="Main">
        <div className="site-nav-bar">
          <button
            type="button"
            className="site-nav-menu"
            aria-expanded={open}
            aria-controls="site-nav-panel"
            onClick={() => setOpen((o) => !o)}
          >
            <span className="site-nav-burger" aria-hidden>
              <i />
              <i />
            </span>
            {open ? "Close" : "Menu"}
          </button>

          <SiteLink to="/" className="site-nav-logo" onNavigate={close} aria-label="HireLens home">
            <img src="/photoes/brand/owl.webp" alt="" width={40} height={14} className="site-nav-owl" />
            <img src="/photoes/brand/wordmark.webp" alt="HireLens" width={109} height={15} />
          </SiteLink>

          <div className="site-nav-actions">
            {account ?? (
              <>
                <SiteLink to="/login" className="site-chip" onNavigate={close}>
                  Sign in
                </SiteLink>
                <SiteLink to="/signup" className="site-chip site-chip--go" onNavigate={close}>
                  Get started
                </SiteLink>
              </>
            )}
          </div>
          <span className="site-nav-progress" aria-hidden />
        </div>

        <div id="site-nav-panel" className="site-nav-panel">
          <div className="site-nav-panel-inner" inert={!open}>
            <div className="site-nav-card">
              <p className="site-nav-heading">The landing page</p>
              <ul>
                {LANDING_SECTIONS.map((s) => (
                  <li key={s.id}>
                    <SectionLink section={s.id} className="site-nav-link" onNavigate={close}>
                      {s.label}
                    </SectionLink>
                  </li>
                ))}
                {onReplayIntro && (
                  <li>
                    <button
                      type="button"
                      className="site-nav-link"
                      onClick={() => {
                        close();
                        onReplayIntro();
                      }}
                    >
                      Watch the intro
                    </button>
                  </li>
                )}
              </ul>
            </div>

            <div className="site-nav-card site-nav-card--plain">
              <p className="site-nav-heading">Explore</p>
              <ul>
                {EXPLORE.map((l) => (
                  <li key={l.to}>
                    <SiteLink to={l.to} className="site-nav-link" onNavigate={close}>
                      {l.label}
                    </SiteLink>
                  </li>
                ))}
              </ul>
              <div className="site-nav-social">
                <a href={INSTAGRAM_URL} target="_blank" rel="noreferrer" aria-label="HireLens on Instagram">
                  <InstagramIcon />
                </a>
                <a href={GITHUB_URL} target="_blank" rel="noreferrer" aria-label="HireLens on GitHub">
                  <GitHubIcon />
                </a>
              </div>
            </div>

            <div className="site-nav-card site-nav-card--feature">
              <span className="site-nav-lens" aria-hidden />
              <p className="site-nav-feature-title">Hiring for your team?</p>
              <p className="site-nav-feature-text">
                Register your company, invite your recruiters and run every job on its own board.
              </p>
              <SiteLink to="/signup/company" className="site-chip site-chip--light" onNavigate={close}>
                Register your company
              </SiteLink>
            </div>
          </div>
        </div>
      </nav>
      {tag && (
        <p className="site-nav-tag" aria-hidden>
          {tag}
        </p>
      )}
    </div>
  );
}

export function InstagramIcon() {
  return (
    // token-ok: brand glyph, Lucide has no brand marks
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.4" cy="6.6" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function GitHubIcon() {
  return (
    // token-ok: brand glyph, Lucide has no brand marks
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden>
      <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.56 9.56 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
    </svg>
  );
}
