// One layout shell per role (architecture.md §4). Each is the AppShell with
// its role accent; the sidebar contents come from navConfig.

import { AppShell } from "./AppShell";

export function CandidateLayout() {
  return <AppShell role="candidate" />;
}

export function RecruiterLayout() {
  return <AppShell role="recruiter" />;
}

export function AdminLayout() {
  return <AppShell role="admin" />;
}

export function SuperAdminLayout() {
  return <AppShell role="superadmin" />;
}
