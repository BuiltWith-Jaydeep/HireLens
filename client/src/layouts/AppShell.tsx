// The role-app shell: sidebar + topbar + content area.
//
// RESPONSIVE STRATEGY (designed per breakpoint, not scaled down):
//   • Desktop  (lg+)      full 260px sidebar with labels, sticky topbar.
//   • Tablet   (md–lg)    icon-only 72px rail — keeps navigation one tap away
//                         without stealing content width.
//   • Mobile   (<md)      no sidebar; a slide-in drawer from the hamburger plus
//                         a fixed bottom tab bar for the primary destinations.
//
// The shell also owns the role accent class, which re-points --role for every
// descendant (design.md §2).

import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { signOutSession } from "../lib/api";
import { ApiError } from "../lib/api/client";
import { HOME_FOR_ROLE, useSessionStore } from "../stores/sessionStore";
import { toast, useUiStore } from "../stores/uiStore";
import { useNotifications } from "../hooks/useNotifications";
import { NAV, ROLE_TAGLINE, type NavItem } from "../components/shared/navConfig";
import { AccountMenu } from "../components/shared/AccountMenu";
import { NotificationBell } from "../components/shared/NotificationBell";
import { CommandPalette, PaletteButton } from "../components/shared/CommandPalette";
import { Shortcuts } from "../components/shared/Shortcuts";
import { goHint } from "../lib/shortcuts";
import { usePrefetcher } from "../lib/prefetch";
import { Avatar, Button, ErrorBoundary, SkeletonRows, SkeletonTiles } from "../components/ui";
import { LogOutIcon, MenuIcon, XIcon } from "../components/ui/icons";
import { ROLE_LABEL, type Role } from "@shared/types";
import { cn } from "../lib/utils";
import { ArrivalBloom } from "../components/ui/ArrivalBloom";
import { usePageMeta } from "../hooks/usePageMeta";

interface AppShellProps {
  role: Role;
}

export function AppShell({ role }: AppShellProps) {
  const user = useSessionStore((s) => s.user);
  const signOut = useSessionStore((s) => s.signOut);
  const navigate = useNavigate();
  const location = useLocation();
  // The tab says "HireLens" inside the app; without this it kept the last public page's title (e.g. "Log in").
  usePageMeta("HireLens");
  const drawerOpen = useUiStore((s) => s.mobileNavOpen);
  const setDrawerOpen = useUiStore((s) => s.setMobileNavOpen);

  const items = NAV[role];
  const warm = usePrefetcher();
  const { data: notifications } = useNotifications(user?.id);
  const unread = notifications?.filter((n) => !n.read).length ?? 0;

  // Close the mobile drawer whenever the route changes.
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, setDrawerOpen]);

  // Lock body scroll while the drawer is open.
  useEffect(() => {
    if (!drawerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [drawerOpen]);

  // The server clears the cookie, so the UI waits for it: signing out here
  // while the cookie stays valid would let a reload sign the next person on a
  // shared PC straight back in (audit CL-008). On a failure the user stays
  // signed in and can try again.
  const [signingOut, setSigningOut] = useState(false);
  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOutSession();
    } catch (err) {
      // A 401 means the cookie is already gone — that is a finished sign-out.
      if (!(err instanceof ApiError && err.status === 401)) {
        setSigningOut(false);
        toast.error(
          "Couldn't sign you out",
          "The server didn't confirm it, so you're still signed in. Check your connection and try again."
        );
        return;
      }
    }
    signOut();
    navigate("/");
  };

  const primary = items.filter((i) => !i.secondary).slice(0, 4);

  return (
    <div className={cn("hl-app min-h-screen", `role-${role}`)}>
      <ArrivalBloom />
      {/* ---------------------------------------------- desktop / tablet nav */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-sidebar hidden flex-col border-r border-[var(--glass-border-soft)] md:flex",
          "bg-wash-1 backdrop-blur-[16px]",
          "md:w-[72px] lg:w-[260px]"
        )}
      >
        <div className="flex h-16 items-center gap-3 px-4 lg:px-5">
          <BrandMark />
          <span className="hidden min-w-0 lg:block">
            <span className="block truncate text-sm font-bold text-[var(--ink)]">
              HireLens
            </span>
            <span className="block truncate text-xs text-[var(--ink-muted)]">
              {ROLE_TAGLINE[role]}
            </span>
          </span>
        </div>

        <nav className="hl-scroll flex-1 overflow-y-auto p-2 lg:p-3">
          <ul className="flex flex-col gap-1">
            {items.map((item) => (
              <li key={item.to}>
                <SidebarLink item={item} unread={unread} />
              </li>
            ))}
          </ul>
        </nav>

        <div className="border-t border-[var(--glass-border-soft)] p-2 lg:p-3">
          <div className="flex items-center gap-3 r-md p-2">
            <Avatar name={user?.name ?? "User"} size="sm" />
            <div className="hidden min-w-0 flex-1 lg:block">
              <p className="truncate text-sm font-medium text-[var(--ink)]">
                {user?.name}
              </p>
              <p className="truncate text-xs text-[var(--ink-muted)]">
                {ROLE_LABEL[role]}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              aria-busy={signingOut}
              aria-label="Sign out"
              title="Sign out"
              className="hidden h-8 w-8 shrink-0 place-items-center r-sm text-[var(--ink-muted)] transition-colors hover:bg-wash-4 hover:text-[var(--danger)] disabled:opacity-55 lg:grid"
            >
              <LogOutIcon size={16} />
            </button>
          </div>
        </div>
      </aside>

      {/* ------------------------------------------------------ mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-menu md:hidden">
          <div
            className="absolute inset-0 bg-scrim backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
            aria-hidden
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="glass-strong absolute inset-y-0 left-0 flex w-[min(17rem,82vw)] flex-col rounded-l-none"
          >
            <div className="flex h-16 items-center justify-between gap-2 px-4">
              <div className="flex items-center gap-3">
                <BrandMark />
                <span className="text-sm font-bold text-[var(--ink)]">
                  HireLens
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="grid h-9 w-9 place-items-center r-sm text-[var(--ink-2)] hover:bg-wash-3"
              >
                <XIcon size={20} />
              </button>
            </div>

            <nav className="hl-scroll flex-1 overflow-y-auto p-3">
              <ul className="flex flex-col gap-1">
                {items.map((item) => (
                  <li key={item.to}>
                    <SidebarLink item={item} unread={unread} forceLabel />
                  </li>
                ))}
              </ul>
            </nav>

            <div className="border-t border-[var(--glass-border-soft)] p-3">
              <div className="mb-2 flex items-center gap-3 px-1">
                <Avatar name={user?.name ?? "User"} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--ink)]">
                    {user?.name}
                  </p>
                  <p className="truncate text-xs text-[var(--ink-muted)]">
                    {user?.email}
                  </p>
                </div>
              </div>
              <Button
                variant="secondary"
                fullWidth
                onClick={handleSignOut}
                loading={signingOut}
                leftIcon={<LogOutIcon size={16} />}
              >
                Sign out
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* -------------------------------------------------------- main column */}
      <div className="flex min-h-screen flex-col md:pl-[72px] lg:pl-[260px]">
        <header className="sticky top-0 z-sticky flex h-16 items-center gap-2 border-b border-[var(--glass-border-soft)] bg-wash-3 px-4 backdrop-blur-[16px] sm:px-6">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
            className="grid h-10 w-10 shrink-0 place-items-center r-md text-[var(--ink-2)] transition-colors hover:bg-wash-3 md:hidden"
          >
            <MenuIcon size={20} />
          </button>

          <div className="flex items-center gap-2 md:hidden">
            <BrandMark />
            <span className="text-sm font-bold text-[var(--ink)]">HireLens</span>
          </div>

          <div className="flex-1" />

          <PaletteButton />
          <NotificationBell />

          <AccountMenu
            user={user}
            role={role}
            // The account page of this role; the super-admin's is a read-only profile.
            accountPath={items.find((i) => i.to.endsWith("/account"))?.to ?? (role === "superadmin" ? "/super/profile" : HOME_FOR_ROLE[role])}
            onSignOut={handleSignOut}
            signingOut={signingOut}
          />
        </header>

        {/* pb-24 on mobile clears the fixed bottom tab bar. */}
        <main className="hl-rise mx-auto w-full max-w-[1400px] flex-1 px-4 pb-24 pt-6 sm:px-6 md:pb-10 lg:px-8">
          <ErrorBoundary area="this page" resetKey={location.pathname}>
            {/* The page's code is fetched on demand (B18): its skeleton meanwhile. */}
            <Suspense
              fallback={
                <div role="status" aria-label="Loading" className="space-y-6">
                  <SkeletonTiles />
                  <SkeletonRows />
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      {/* Ctrl+K / the top bar's search button (phases.md B13a). */}
      <CommandPalette role={role} onSignOut={handleSignOut} />
      {/* G + letter, ?, /, Ctrl+Enter (Phase 6). */}
      <Shortcuts role={role} />

      {/* ---------------------------------------------------- mobile tab bar */}
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-sticky border-t border-[var(--glass-border-soft)] bg-surface-solid/80 backdrop-blur-[16px] md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <ul className="grid grid-cols-4">
          {primary.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                {...warm(item.to)}
                className={({ isActive }) =>
                  cn(
                    "relative flex min-h-[3.5rem] flex-col items-center justify-center gap-1 px-1 py-2 text-micro font-medium transition-colors",
                    isActive ? "text-[var(--role)]" : "text-[var(--ink-muted)]"
                  )
                }
              >
                <span className="relative">
                  {item.icon}
                  {item.badge === "notifications" && unread > 0 && (
                    <span
                      className="absolute -right-1.5 -top-1 grid h-3.5 min-w-3.5 place-items-center rounded-full px-1 text-micro font-bold text-ink-invert"
                      style={{ background: "var(--danger-fill)" }}
                    >
                      {unread > 9 ? "9+" : unread}
                    </span>
                  )}
                </span>
                <span className="max-w-full truncate">
                  {item.label.split(" ")[0]}
                </span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

/** One sidebar/drawer link. Label hides on the tablet rail unless forced. */
function SidebarLink({
  item,
  unread,
  forceLabel,
}: {
  item: NavItem;
  unread: number;
  forceLabel?: boolean;
}) {
  const role = useSessionStore((s) => s.user?.role);
  const hint = role ? goHint(role, item.to) : undefined;
  const warm = usePrefetcher();
  return (
    <NavLink
      to={item.to}
      {...warm(item.to)}
      end={item.end}
      title={hint ? `${item.label} · ${hint}` : item.label}
      className={({ isActive }) =>
        cn(
          "flex min-h-11 items-center gap-3 r-md px-3 py-3 text-sm font-medium transition-colors",
          "md:justify-center lg:justify-start",
          forceLabel && "justify-start",
          isActive
            ? "text-[var(--role)]"
            : "text-[var(--ink-2)] hover:bg-wash-3 hover:text-[var(--ink)]"
        )
      }
      style={({ isActive }) =>
        isActive ? { background: "var(--role-soft)" } : undefined
      }
    >
      <span className="relative shrink-0">
        {item.icon}
        {item.badge === "notifications" && unread > 0 && (
          <span
            className="absolute -right-1.5 -top-1 grid h-3.5 min-w-3.5 place-items-center rounded-full px-1 text-micro font-bold text-ink-invert lg:hidden"
            style={{ background: "var(--danger-fill)" }}
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </span>

      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          forceLabel ? "block" : "hidden lg:block"
        )}
      >
        {item.label}
      </span>

      {item.badge === "notifications" && unread > 0 && (
        <span
          className={cn(
            "shrink-0 rounded-full px-1 py-1 text-micro font-bold text-ink-invert tabular-nums",
            forceLabel ? "block" : "hidden lg:block"
          )}
          style={{ background: "var(--danger-fill)" }}
        >
          {unread}
        </span>
      )}
    </NavLink>
  );
}

function BrandMark() {
  return (
    <span
      className="grid h-8 w-8 shrink-0 place-items-center r-sm text-sm font-black text-ink-invert"
      style={{ background: "var(--role)" }}
      aria-hidden
    >
      H
    </span>
  );
}
