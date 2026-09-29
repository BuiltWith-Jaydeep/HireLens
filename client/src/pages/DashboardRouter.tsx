// /dashboard — the post-login landing route.
//
// Signed in → that role's home. Not signed in → the login page. (There is
// deliberately no role picker: a user's role comes from their account, never
// from a choice on screen — prd.md §3.)

import { Navigate } from "react-router-dom";
import { HOME_FOR_ROLE, useSessionStore } from "../stores/sessionStore";

export default function DashboardRouter() {
  const user = useSessionStore((s) => s.user);
  return <Navigate to={user ? HOME_FOR_ROLE[user.role] : "/login"} replace />;
}
