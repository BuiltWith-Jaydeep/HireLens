// Route guards.
//
// IMPORTANT (rules.md Part A): frontend role-gating is UX ONLY. It stops a
// candidate from stumbling into a recruiter screen; it is NOT security. Real
// RBAC is enforced by backend middleware later — anyone can call the API
// directly with Postman.

import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { HOME_FOR_ROLE, useSessionStore } from "../stores/sessionStore";
import type { Role } from "../types";

interface RoleRouteProps {
  role: Role;
  children: ReactNode;
}

export function RoleRoute({ role, children }: RoleRouteProps) {
  const user = useSessionStore((s) => s.user);
  const location = useLocation();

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
