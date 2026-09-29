// Route guards.
//
// IMPORTANT (rules.md Part A): frontend role-gating is UX ONLY. It stops a
// candidate from stumbling into a recruiter screen; it is NOT security. Real
// RBAC is enforced by backend middleware later — anyone can call the API
// directly with Postman.

import { useEffect } from "react";
import type { ReactNode } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { getAccountStatus } from "../lib/api";
import { HOME_FOR_ROLE, useSessionStore } from "../stores/sessionStore";
import type { Role } from "../types";

/**
 * Ends a session whose account is gone or disabled. The mock data resets on
 * reload but the session survives it, so a candidate who signed up before a
 * reload would otherwise browse as a user that no longer exists.
 */
function useSessionCheck(userId: string | undefined) {
  const signOut = useSessionStore((s) => s.signOut);
  const navigate = useNavigate();
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getAccountStatus(userId).then((status) => {
      if (cancelled || status === "active" || status === "invited") return;
      signOut();
      navigate("/login", {
        replace: true,
        state: {
          notice:
            status === "missing"
              ? "You've been signed out: the demo data was reset when the page reloaded, so this account no longer exists. Sign up again or use a demo login."
              : "You've been signed out because this account was disabled. Contact your HireLens admin.",
        },
      });
    });
    return () => {
      cancelled = true;
    };
  }, [userId, signOut, navigate]);
}

interface RoleRouteProps {
  role: Role;
  children: ReactNode;
}

export function RoleRoute({ role, children }: RoleRouteProps) {
  const user = useSessionStore((s) => s.user);
  const location = useLocation();
  useSessionCheck(user?.id);

  // Not signed in → send to login, remembering where they were headed so the
  // login can return them here (pages-and-dataflow.md §3).
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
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
  const location = useLocation();

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <>{children}</>;
}
