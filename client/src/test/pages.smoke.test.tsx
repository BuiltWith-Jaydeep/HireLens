// Smoke test: every app page renders its success state for its own role on
// the seed data, without crashing. Catches runtime errors in screens that the
// focused tests don't open.

import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { renderApp } from "./render";
import type { Role } from "../types";

import CandidateDashboard from "../pages/candidate/CandidateDashboard";
import MyApplications from "../pages/candidate/MyApplications";
import CandidateProfile from "../pages/candidate/CandidateProfile";
import PublicJobList from "../pages/public/PublicJobList";
import JobDetail from "../pages/public/JobDetail";
import RecruiterDashboard from "../pages/recruiter/RecruiterDashboard";
import ManageJobs from "../pages/recruiter/ManageJobs";
import RecruiterAnalytics from "../pages/recruiter/RecruiterAnalytics";
import AdminDashboard from "../pages/admin/AdminDashboard";
import AdminJobs from "../pages/admin/AdminJobs";
import UserManagement from "../pages/admin/UserManagement";
import OrgAnalytics from "../pages/admin/OrgAnalytics";
import NotificationsPage from "../pages/shared/NotificationsPage";

const cases: [string, Role | null, string, string, () => ReactElement, RegExp][] = [
  ["candidate dashboard", "candidate", "/app", "/app", () => <CandidateDashboard />, /Welcome back, Priya/],
  ["my applications", "candidate", "/app/applications", "/app/applications", () => <MyApplications />, /Senior React Engineer/],
  ["profile & resume", "candidate", "/app/profile", "/app/profile", () => <CandidateProfile />, /AI resume score/],
  ["job board", null, "/jobs", "/jobs", () => <PublicJobList />, /QA Engineer/],
  ["job detail", "candidate", "/jobs/job-5", "/jobs/:id", () => <JobDetail />, /QA Engineer/],
  ["recruiter dashboard", "recruiter", "/recruiter", "/recruiter", () => <RecruiterDashboard />, /Frontend Intern/],
  ["manage jobs", "recruiter", "/recruiter/jobs", "/recruiter/jobs", () => <ManageJobs />, /Capacity reached/],
  ["recruiter analytics", "recruiter", "/recruiter/analytics", "/recruiter/analytics", () => <RecruiterAnalytics />, /One job's pipeline/],
  ["admin dashboard", "admin", "/admin", "/admin", () => <AdminDashboard />, /Needs your attention/],
  ["admin jobs", "admin", "/admin/jobs", "/admin/jobs", () => <AdminJobs />, /Backend Engineer/],
  ["user management", "admin", "/admin/users", "/admin/users", () => <UserManagement />, /Farhan Ali/],
  ["org analytics", "admin", "/admin/analytics", "/admin/analytics", () => <OrgAnalytics />, /Recruiter breakdown/],
  ["admin notifications", "admin", "/admin/notifications", "/admin/notifications", () => <NotificationsPage />, /asked to close/],
  ["recruiter notifications", "recruiter", "/recruiter/notifications", "/recruiter/notifications", () => <NotificationsPage />, /Required hiring capacity reached/],
];

describe("every page renders for its role", () => {
  it.each(cases)("%s", async (_name, role, route, path, ui, expected) => {
    renderApp(ui(), { as: role, route, path });
    expect((await screen.findAllByText(expected)).length).toBeGreaterThan(0);
  });
});
