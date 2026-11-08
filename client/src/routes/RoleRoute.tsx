// Route guards.
//
// IMPORTANT (rules.md Part A): frontend role-gating is UX ONLY. It stops a
// candidate from stumbling into a recruiter screen; it is NOT security. The
// server checks the session cookie, the role and the company on every route
// (server/src/middleware/requireAuth.ts) — anyone can call the API directly.

import { useEffect } from "react";
import type { ReactNode } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { getAccountStatus, signOutSession, type AccountStatus } from "../lib/api";
import { HOME_FOR_ROLE, useSessionStore } from "../stores/sessionStore";
import type { Role } from "@shared/types";

/** Why a session was ended, in plain words. */
const SIGNED_OUT_NOTICE: Record<Exclude<AccountStatus, "active">, string> = {
  missing: "You've been signed out because this account no longer exists.",
  deleted: "You've been signed out because this account was deleted.",
  disabled: "You've been signed out because this account was disabled. Contact your company's HireLens admin.",
  invited: "You've been signed out because your password was reset. Log in with the new temporary password from your company's admin.",
  pending: "You've been signed out: this account is waiting for approval.",
  rejected: "You've been signed out: this account's request was not approved.",
  "company-disabled": "You've been signed out because your company's HireLens account was disabled. Your company's admin can contact HireLens support.",
};

/**
 * Ends a session whose account is gone, disabled, reset or no longer approved,
 * or whose company was disabled. Asked when a role area opens and on every
 * route change, so the change bites on the user's next click. (A session the
 * server no longer accepts at all answers 401, which lib/api/http.ts handles.)
 */
function useSessionCheck(userId: string | undefined) {
  const signOut = useSessionStore((s) => s.signOut);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getAccountStatus()
      .then((status) => {
        if (status === "active") return;
        // Stale (the user moved on) — unless it is stale only because a 401
        // from the page's own data ended the session first: this answer is
        // the one that knows why, so it still replaces the general notice.
        if (cancelled && useSessionStore.getState().user) return;
        void signOutSession().catch(() => {});
        signOut(SIGNED_OUT_NOTICE[status]);
        navigate("/login", {
          replace: true,
          state: { notice: SIGNED_OUT_NOTICE[status] },
        });
      })
      // A 401 already ended the session (http.ts); a network failure leaves it be.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId, pathname, signOut, navigate]);
}

/** Shown while the server is asked who is signed in (once per page load). */
function SessionLoading() {
  return (
    <div role="status" aria-label="Loading" className="grid min-h-screen place-items-center">
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-dark-ink-2 border-t-dark-ink-3" aria-hidden />
    </div>
  );
}

interface RoleRouteProps {
  role: Role;
  children: ReactNode;
}

export function RoleRoute({ role, children }: RoleRouteProps) {
  const user = useSessionStore((s) => s.user);
  const hydrated = useSessionStore((s) => s.hydrated);
  const endedNotice = useSessionStore((s) => s.endedNotice);
  const location = useLocation();
  useSessionCheck(user?.id);

  if (!hydrated) return <SessionLoading />;

  // Not signed in → send to login, remembering where they were headed so the
  // login can return them here (pages-and-dataflow.md §3). This redirect also
  // runs when a session was just ended, so it carries the reason: without it
  // the redirect would replace the notice the sign-out navigated with.
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname, notice: endedNotice ?? undefined }} />;
  }

  // Signed in as the wrong role → send to their own home rather than showing a
  // dead end (rules.md Rule 6: always a way forward).
  if (user.role !== role) {
    return <Navigate to={HOME_FOR_ROLE[user.role]} replace />;
  }

  return <>{children}</>;
}

/** Requires any signed-in user, regardless of role. */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const user = useSessionStore((s) => s.user);
  const hydrated = useSessionStore((s) => s.hydrated);
  const endedNotice = useSessionStore((s) => s.endedNotice);
  const location = useLocation();

  if (!hydrated) return <SessionLoading />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname, notice: endedNotice ?? undefined }} />;
  }
  return <>{children}</>;
}
