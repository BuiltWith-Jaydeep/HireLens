// Public layout for the job board (/jobs, /jobs/:id) and the legal pages.
//
// These pages are reachable logged-out, so they get a simple glass navbar
// rather than the role sidebar. When a candidate IS signed in, the navbar
// swaps its CTAs for a link back into their dashboard, so the pages are
// reusable inside the candidate experience (pages-and-dataflow.md §2).

import { Suspense } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { HOME_FOR_ROLE, useSessionStore } from "../stores/sessionStore";
import { NotificationBell } from "../components/shared/NotificationBell";
import { Avatar, ErrorBoundary, SkeletonGrid } from "../components/ui";
import SiteNav from "../components/site/SiteNav";
import SiteFooter from "../components/site/SiteFooter";
import { cn } from "../lib/utils";

const TAGS: Record<string, string> = { "/terms": "Terms of use", "/privacy": "Privacy policy" };

export function PublicAppLayout() {
  const { pathname } = useLocation();
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();

  const account = user && (
    <div className="hl-app site-nav-account">
      <NotificationBell />
      <button
        type="button"
        onClick={() => navigate(HOME_FOR_ROLE[user.role])}
        className="flex items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-white/60"
      >
        <Avatar name={user.name} size="sm" />
        <span className="hidden text-sm font-medium text-[var(--ink)] sm:block">
          My dashboard
        </span>
      </button>
    </div>
  );

  return (
    <>
      <SiteNav tag={TAGS[pathname] ?? "Job board"} account={account || undefined} />
      <div className={cn("hl-app site-app-page", user && `role-${user.role}`)}>
        <main className="hl-rise mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <ErrorBoundary area="this page" resetKey={pathname}>
            <Suspense
              fallback={
                <div role="status" aria-label="Loading">
                  <SkeletonGrid />
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <SiteFooter />
    </>
  );
}
