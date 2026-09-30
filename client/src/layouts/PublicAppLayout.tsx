// Public layout for the job board (/jobs, /jobs/:id).
//
// These pages are reachable logged-out, so they get a simple glass navbar
// rather than the role sidebar. When a candidate IS signed in, the navbar
// swaps its CTAs for a link back into their dashboard, so the pages are
// reusable inside the candidate experience (pages-and-dataflow.md §2).

import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { HOME_FOR_ROLE, useSessionStore } from "../stores/sessionStore";
import { NotificationBell } from "../components/shared/NotificationBell";
import { Avatar, Button, ErrorBoundary } from "../components/ui";
import { cn } from "../lib/utils";

export function PublicAppLayout() {
  const user = useSessionStore((s) => s.user);
  const navigate = useNavigate();

  return (
    <div
      className={cn("hl-app min-h-screen", user && `role-${user.role}`)}
    >
      <header className="sticky top-0 z-30 border-b border-[var(--glass-border-soft)] bg-white/55 backdrop-blur-[16px]">
        <div className="mx-auto flex h-16 w-full max-w-[1400px] items-center gap-3 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
            <span
              className="grid h-8 w-8 place-items-center rounded-lg text-sm font-black text-white"
              style={{ background: "var(--role)" }}
              aria-hidden
            >
              H
            </span>
            <span className="text-base font-bold text-[var(--ink)]">
              HireLens
            </span>
          </Link>

          <nav className="ml-2 hidden sm:block">
            <NavLink
              to="/jobs"
              className={({ isActive }) =>
                cn(
                  "rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "text-[var(--role)]"
                    : "text-[var(--ink-2)] hover:bg-white/55 hover:text-[var(--ink)]"
                )
              }
            >
              Browse jobs
            </NavLink>
          </nav>

          <div className="flex-1" />

          {user ? (
            <div className="flex items-center gap-1.5">
              <NotificationBell />
              <button
                type="button"
                onClick={() => navigate(HOME_FOR_ROLE[user.role])}
                className="flex items-center gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-white/60"
              >
                <Avatar name={user.name} size="sm" />
                <span className="hidden text-sm font-medium text-[var(--ink)] sm:block">
                  My dashboard
                </span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate("/login")}
              >
                Log in
              </Button>
              <Button size="sm" onClick={() => navigate("/signup")}>
                Sign up
              </Button>
            </div>
          )}
        </div>
      </header>

      <main className="hl-rise mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <ErrorBoundary area="this page">
          <Outlet />
        </ErrorBoundary>
      </main>

      <footer className="mt-8 border-t border-[var(--glass-border-soft)] py-6">
        <div className="mx-auto flex w-full max-w-[1400px] flex-col items-center justify-between gap-2 px-4 text-sm text-[var(--ink-muted)] sm:flex-row sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} HireLens</p>
          <nav className="flex items-center gap-4" aria-label="Footer">
            <Link to="/terms" className="hover:text-[var(--ink)]">
              Terms
            </Link>
            <Link to="/privacy" className="hover:text-[var(--ink)]">
              Privacy
            </Link>
            <Link to="/" className="hover:text-[var(--ink)]">
              Back to home
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
