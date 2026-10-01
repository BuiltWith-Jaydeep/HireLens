// Route guards.
//
// IMPORTANT (rules.md Part A): frontend role-gating is UX ONLY. It stops a
// candidate from stumbling into a recruiter screen; it is NOT security. Real
// RBAC is enforced by backend middleware later — anyone can call the API
// directly with Postman.

import { useEffect } from "react";
import type { ReactNode } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { getAccountStatus, type AccountStatus } from "../lib/api";
import { HOME_FOR_ROLE, useSessionStore } from "../stores/sessionStore";
import type { Role } from "@shared/types";

/** Why a session was ended, in plain words (backend: the same reasons come
 *  back as a 401 from requireAuth). */
const SIGNED_OUT_NOTICE: Record<Exclude<AccountStatus, "active">, string> = {
  missing:
    "You've been signed out: the demo data was reset when the page reloaded, so this account no longer exists. Sign up again or use a demo login.",
  deleted: "You've been signed out because this account was deleted.",
  disabled: "You've been signed out because this account was disabled. Contact your company's HireLens admin.",
  invited: "You've been signed out because your password was reset. Log in with the new temporary password from your company's admin.",
  pending: "You've been signed out: this account is waiting for approval.",
  rejected: "You've been signed out: this account's request was not approved.",
  "company-disabled": "You've been signed out because your company's HireLens account was disabled. Your company's admin can contact HireLens support.",
};

/**
 * Ends a session whose account is gone, disabled, reset or no longer approved,
 * or whose company was disabled. The mock data resets on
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
      if (cancelled || status === "active") return;
      signOut();
      navigate("/login", {
        replace: true,
        state: { notice: SIGNED_OUT_NOTICE[status] },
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
