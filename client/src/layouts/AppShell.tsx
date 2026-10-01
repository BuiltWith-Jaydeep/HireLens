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

import { useEffect } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { DEMO_ROLES, HOME_FOR_ROLE, useSessionStore, type DemoRole } from "../stores/sessionStore";
import { useUiStore } from "../stores/uiStore";
import { useNotifications } from "../hooks/useNotifications";
import { NAV, ROLE_TAGLINE, type NavItem } from "../components/shared/navConfig";
import { NotificationBell } from "../components/shared/NotificationBell";
import { Avatar, Button, ErrorBoundary } from "../components/ui";
import { LogOutIcon, MenuIcon, XIcon } from "../components/ui/icons";
import { ROLE_LABEL, type Role } from "@shared/types";
import { cn } from "../lib/utils";

interface AppShellProps {
  role: Role;
}

export function AppShell({ role }: AppShellProps) {
  const user = useSessionStore((s) => s.user);
  const signOut = useSessionStore((s) => s.signOut);
  const switchRole = useSessionStore((s) => s.switchRole);
  const navigate = useNavigate();
  const location = useLocation();
  const drawerOpen = useUiStore((s) => s.mobileNavOpen);
  const setDrawerOpen = useUiStore((s) => s.setMobileNavOpen);

  const items = NAV[role];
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

  const handleSignOut = () => {
    signOut();
    navigate("/");
  };

  const handleRoleChange = (newRole: DemoRole) => {
    if (newRole === role) return;
    switchRole(newRole);
    navigate(HOME_FOR_ROLE[newRole]);
  };

  const primary = items.filter((i) => !i.secondary).slice(0, 4);

  return (
    <div className={cn("hl-app min-h-screen", `role-${role}`)}>
      {/* ---------------------------------------------- desktop / tablet nav */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-[var(--glass-border-soft)] md:flex",
          "bg-white/45 backdrop-blur-[16px]",
          "md:w-[72px] lg:w-[260px]"
        )}
      >
        <div className="flex h-16 items-center gap-2.5 px-4 lg:px-5">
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
          <div className="flex items-center gap-2.5 rounded-xl p-2">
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
              aria-label="Sign out"
              title="Sign out"
              className="hidden h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-white/70 hover:text-[var(--danger)] lg:grid"
            >
              <LogOutIcon size={16} />
            </button>
          </div>
        </div>
      </aside>

      {/* ------------------------------------------------------ mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-black/25 backdrop-blur-sm"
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
              <div className="flex items-center gap-2.5">
                <BrandMark />
                <span className="text-sm font-bold text-[var(--ink)]">
                  HireLens
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="grid h-9 w-9 place-items-center rounded-lg text-[var(--ink-2)] hover:bg-white/60"
              >
                <XIcon size={18} />
              </button>
            </div>

            {/* Mobile Drawer Role Switcher (demo only; never for the super-admin) */}
            {role !== "superadmin" && (
            <div className="px-3 py-2 border-b border-[var(--glass-border-soft)]">
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">Switch Role</p>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/5 p-1">
                {DEMO_ROLES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      handleRoleChange(r);
                      setDrawerOpen(false);
                    }}
                    className={cn(
                      "rounded-lg py-1 text-[11px] font-semibold transition-all capitalize",
                      r === role
                        ? "bg-[var(--role)] text-white shadow-sm"
                        : "text-[var(--ink-2)] hover:bg-white/60 hover:text-[var(--ink)]"
                    )}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
            )}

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
              <div className="mb-2 flex items-center gap-2.5 px-1">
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
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-[var(--glass-border-soft)] bg-white/55 px-4 backdrop-blur-[16px] sm:px-6">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[var(--ink-2)] transition-colors hover:bg-white/60 md:hidden"
          >
            <MenuIcon size={20} />
          </button>

          <div className="flex items-center gap-2 md:hidden">
            <BrandMark />
            <span className="text-sm font-bold text-[var(--ink)]">HireLens</span>
          </div>

          <div className="flex-1" />

          {/* Quick Role Switcher in Top Navigation Bar (demo only; hidden for the
              super-admin, who can't be reached from here either) */}
          {role !== "superadmin" && (
          <div className="flex items-center gap-1 rounded-xl border border-[var(--glass-border-soft)] bg-white/50 p-1 backdrop-blur-md">
            {DEMO_ROLES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => handleRoleChange(r)}
                className={cn(
                  "rounded-lg px-2 sm:px-2.5 py-1 text-[11px] font-semibold transition-all capitalize cursor-pointer",
                  r === role
                    ? "bg-[var(--role)] text-white shadow-sm"
                    : "text-[var(--ink-2)] hover:bg-white/60 hover:text-[var(--ink)]"
                )}
                title={`Switch session to ${ROLE_LABEL[r]}`}
              >
                {r}
              </button>
            ))}
          </div>
          )}

          <NotificationBell />

          <button
            type="button"
            onClick={() => navigate(HOME_FOR_ROLE[role])}
            className="hidden items-center gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-white/60 md:flex"
            aria-label="Your account"
          >
            <Avatar name={user?.name ?? "User"} size="sm" />
            <span className="hidden text-sm font-medium text-[var(--ink)] lg:block">
              {user?.name}
            </span>
          </button>
        </header>

        {/* pb-24 on mobile clears the fixed bottom tab bar. */}
        <main className="hl-rise mx-auto w-full max-w-[1400px] flex-1 px-4 pb-24 pt-6 sm:px-6 md:pb-10 lg:px-8">
          <ErrorBoundary area="this page">
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>

      {/* ---------------------------------------------------- mobile tab bar */}
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--glass-border-soft)] bg-white/80 backdrop-blur-[16px] md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <ul className="grid grid-cols-4">
          {primary.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    "relative flex min-h-[3.5rem] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-medium transition-colors",
                    isActive ? "text-[var(--role)]" : "text-[var(--ink-muted)]"
                  )
                }
              >
                <span className="relative">
                  {item.icon}
                  {item.badge === "notifications" && unread > 0 && (
                    <span
                      className="absolute -right-1.5 -top-1 grid h-3.5 min-w-3.5 place-items-center rounded-full px-0.5 text-[9px] font-bold text-white"
                      style={{ background: "var(--danger)" }}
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
  return (
    <NavLink
      to={item.to}
      end={item.end}
      title={item.label}
      className={({ isActive }) =>
        cn(
          "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
          "md:justify-center lg:justify-start",
          forceLabel && "justify-start",
          isActive
            ? "text-[var(--role)]"
            : "text-[var(--ink-2)] hover:bg-white/55 hover:text-[var(--ink)]"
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
            className="absolute -right-1.5 -top-1 grid h-3.5 min-w-3.5 place-items-center rounded-full px-0.5 text-[9px] font-bold text-white lg:hidden"
            style={{ background: "var(--danger)" }}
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
            "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums",
            forceLabel ? "block" : "hidden lg:block"
          )}
          style={{ background: "var(--danger)" }}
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
      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm font-black text-white"
      style={{ background: "var(--role)" }}
      aria-hidden
    >
      H
    </span>
  );
}
