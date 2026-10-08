// Navigation definition per role — one source of truth for the desktop
// sidebar, the tablet rail and the mobile drawer/bottom bar.

import type { ReactNode } from "react";
import type { Role } from "@shared/types";
import {
  ActivityIcon,
  AuditIcon,
  BellIcon,
  BriefcaseIcon,
  BuildingIcon,
  ChartIcon,
  DashboardIcon,
  FileTextIcon,
  ClockIcon,
  InboxIcon,
  ListChecksIcon,
  LockIcon,
  MailIcon,
  SearchIcon,
  SparklesIcon,
  TagIcon,
  TemplateIcon,
  UserIcon,
  UsersIcon,
} from "../ui/icons";

export interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  /** Exact match only — for index routes like /app. */
  end?: boolean;
  /** Shows the unread notification badge. */
  badge?: "notifications";
  /** Hidden from the compact mobile bottom bar (still in the drawer). */
  secondary?: boolean;
}

const size = 18;

export const NAV: Record<Role, NavItem[]> = {
  candidate: [
    { to: "/app", label: "Dashboard", icon: <DashboardIcon size={size} />, end: true },
    { to: "/jobs", label: "Browse jobs", icon: <BriefcaseIcon size={size} /> },
    { to: "/app/applications", label: "My applications", icon: <FileTextIcon size={size} /> },
    { to: "/app/notifications", label: "Notifications", icon: <BellIcon size={size} />, badge: "notifications" },
    { to: "/app/profile", label: "Profile & resume", icon: <UserIcon size={size} />, secondary: true },
    { to: "/app/account", label: "Account & password", icon: <LockIcon size={size} />, secondary: true },
  ],
  recruiter: [
    { to: "/recruiter", label: "Dashboard", icon: <DashboardIcon size={size} />, end: true },
    { to: "/recruiter/jobs", label: "Manage jobs", icon: <BriefcaseIcon size={size} /> },
    // secondary: the phone's bottom bar keeps its four tabs; it is in the drawer and in Ctrl+K.
    { to: "/recruiter/candidates", label: "Find candidates", icon: <SearchIcon size={size} />, secondary: true },
    { to: "/recruiter/analytics", label: "Analytics", icon: <ChartIcon size={size} /> },
    { to: "/recruiter/notifications", label: "Notifications", icon: <BellIcon size={size} />, badge: "notifications" },
    { to: "/recruiter/account", label: "Account & password", icon: <LockIcon size={size} />, secondary: true },
  ],
  admin: [
    { to: "/admin", label: "Dashboard", icon: <DashboardIcon size={size} />, end: true },
    { to: "/admin/jobs", label: "Jobs", icon: <BriefcaseIcon size={size} /> },
    { to: "/admin/candidates", label: "Find candidates", icon: <SearchIcon size={size} />, secondary: true },
    { to: "/admin/recruiters", label: "Recruiters", icon: <UserIcon size={size} /> },
    { to: "/admin/users", label: "User management", icon: <UsersIcon size={size} /> },
    { to: "/admin/analytics", label: "Company analytics", icon: <ChartIcon size={size} />, secondary: true },
    { to: "/admin/company", label: "Company profile", icon: <BuildingIcon size={size} />, secondary: true },
    { to: "/admin/audit", label: "Audit log", icon: <AuditIcon size={size} />, secondary: true },
    { to: "/admin/notifications", label: "Notifications", icon: <BellIcon size={size} />, badge: "notifications", secondary: true },
    { to: "/admin/account", label: "Account & password", icon: <LockIcon size={size} />, secondary: true },
  ],
  superadmin: [
    { to: "/super", label: "Overview", icon: <DashboardIcon size={size} />, end: true },
    { to: "/super/requests", label: "Requests", icon: <InboxIcon size={size} /> },
    { to: "/super/companies", label: "Companies", icon: <BuildingIcon size={size} /> },
    { to: "/super/notifications", label: "Notifications", icon: <BellIcon size={size} />, badge: "notifications" },
    { to: "/super/industries", label: "Industries", icon: <TagIcon size={size} />, secondary: true },
    { to: "/super/templates", label: "Pipeline templates", icon: <TemplateIcon size={size} />, secondary: true },
    { to: "/super/lookups", label: "Matching lists", icon: <ListChecksIcon size={size} />, secondary: true },
    { to: "/super/settings", label: "Timers", icon: <ClockIcon size={size} />, secondary: true },
    { to: "/super/ai", label: "AI usage", icon: <SparklesIcon size={size} />, secondary: true },
    { to: "/super/email", label: "Email usage", icon: <MailIcon size={size} />, secondary: true },
    { to: "/super/health", label: "Health check", icon: <ActivityIcon size={size} />, secondary: true },
    { to: "/super/audit", label: "Audit log", icon: <AuditIcon size={size} />, secondary: true },
  ],
};

export const ROLE_TAGLINE: Record<Role, string> = {
  candidate: "Track your applications",
  recruiter: "Run your hiring pipeline",
  admin: "Your company's hiring",
  superadmin: "HireLens platform",
};
