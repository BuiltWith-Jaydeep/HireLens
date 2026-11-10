// The 404 page (UI polish Phase 8): light glass like the app, the way back in plain
// sight at once, and a small "pull back and let go" game around it (features/notfound).
// The game is play only: it never covers or delays the two real links, and it is not
// drawn under reduced motion or on a narrow screen.

import { lazy, Suspense, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { usePageMeta } from "../hooks/usePageMeta";
import { HOME_FOR_ROLE, useSessionStore } from "../stores/sessionStore";
import { ArrowRightIcon, BriefcaseIcon } from "../components/ui/icons";
import "./NotFoundPage.css";

const LensGame = lazy(() => import("../features/notfound/LensGame"));

export default function NotFoundPage() {
  usePageMeta("Page not found");
  const { pathname } = useLocation();
  const user = useSessionStore((s) => s.user);
  const [started, setStarted] = useState(false);

  // The address only, never the query: it can hold a link token.
  const address = pathname.length > 80 ? `${pathname.slice(0, 77)}...` : pathname;

  return (
    <main className={`hl-app nf-page ${user ? `role-${user.role}` : ""}`} data-started={started}>
      <header className="nf-header">
        <Link to="/" className="hl-press nf-brand">
          <span className="nf-mark" aria-hidden>
            H
          </span>
          <span className="nf-brand-name">HireLens</span>
        </Link>
      </header>

      <section className="nf-center hl-stagger">
        <p className="nf-badge">
          Error 404
        </p>
        <p className="nf-digits" aria-hidden>
          404
        </p>
        <h1 className="nf-title">
          Page not found
        </h1>
        <p className="nf-line">
          The page at <code className="nf-path">{address}</code> doesn't exist or has moved.
        </p>
        <div className="nf-actions">
          <Link to={user ? HOME_FOR_ROLE[user.role] : "/"} className="hl-press nf-btn nf-btn-primary">
            {user ? "Go to your dashboard" : "Go home"}
            <ArrowRightIcon size={16} />
          </Link>
          <Link to="/jobs" className="hl-press nf-btn glass">
            <BriefcaseIcon size={16} />
            Browse jobs
          </Link>
        </div>
      </section>

      <Suspense fallback={null}>
        <LensGame onStartedChange={setStarted} />
      </Suspense>
    </main>
  );
}
