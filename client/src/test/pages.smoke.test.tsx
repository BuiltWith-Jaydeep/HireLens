// Smoke test: every app page renders its success state for its own role on
// the seed data, without crashing. Catches runtime errors in screens that the
// focused tests don't open.

import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { renderApp } from "./render";
import type { User } from "@shared/types";
import type { DemoRole } from "./fixtures";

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
import AuditLogPage from "../pages/shared/AuditLogPage";
import Recruiters from "../pages/admin/Recruiters";
import CompanyProfile from "../pages/admin/CompanyProfile";
import SuperDashboard from "../pages/super/SuperDashboard";
import SuperRequests from "../pages/super/SuperRequests";
import SuperCompanies from "../pages/super/SuperCompanies";
import SuperIndustries from "../pages/super/SuperIndustries";
import SuperTemplates from "../pages/super/SuperTemplates";
import SuperEmail from "../pages/super/SuperEmail";
import SuperHealth from "../pages/super/SuperHealth";
import TermsPage from "../pages/legal/TermsPage";
import PrivacyPage from "../pages/legal/PrivacyPage";
import VerifyEmailPage from "../pages/VerifyEmailPage";
import CompanySignupForm from "../features/auth/CompanySignupForm";
import RecruiterSignupForm from "../features/auth/RecruiterSignupForm";
import RoleSelector from "../features/auth/RoleSelector";

/** The seeded HireLens super-admin (reached in the app only via the hidden gate). */
const SUPER: User = {
  id: "u-super-1",
  name: "Rhea Menon",
  email: "rhea@hirelens.app",
  role: "superadmin",
  status: "active",
  companyId: null,
  createdAt: "2025-09-30T00:00:00.000Z",
};

const cases: [string, DemoRole | User | null, string, string, () => ReactElement, RegExp][] = [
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
  // Multi-company additions.
  ["admin access requests", "admin", "/admin/recruiters?tab=requests", "/admin/recruiters", () => <Recruiters />, /Nikhil Rao/],
  ["company profile", "admin", "/admin/company", "/admin/company", () => <CompanyProfile />, /Verified details/],
  ["admin audit log", "admin", "/admin/audit", "/admin/audit", () => <AuditLogPage />, /Created the recruiter account Rajesh Nair/],
  ["super overview", SUPER, "/super", "/super", () => <SuperDashboard />, /Active companies/],
  ["super requests", SUPER, "/super/requests", "/super/requests", () => <SuperRequests />, /GreenLeaf Organics/],
  ["super companies", SUPER, "/super/companies", "/super/companies", () => <SuperCompanies />, /Threadline Apparel/],
  ["super industries", SUPER, "/super/industries", "/super/industries", () => <SuperIndustries />, /Retail & Fashion/],
  ["super templates", SUPER, "/super/templates", "/super/templates", () => <SuperTemplates />, /Walk-in \/ Store staff/],
  ["super email usage", SUPER, "/super/email", "/super/email", () => <SuperEmail />, /The accounts take turns/],
  ["super health check", SUPER, "/super/health", "/super/health", () => <SuperHealth />, /No check has run yet/],
  ["super audit log", SUPER, "/super/audit", "/super/audit", () => <AuditLogPage />, /Approved the company Brew & Bloom Cafe/],
  ["terms", null, "/terms", "/terms", () => <TermsPage />, /Governing law and contact/],
  ["privacy", null, "/privacy", "/privacy", () => <PrivacyPage />, /Digital Personal Data Protection Act/],
  ["role selector", null, "/signup", "/signup", () => <RoleSelector />, /I run a company/],
  ["company signup", null, "/signup/company", "/signup/company", () => <CompanySignupForm />, /Step 1: You/],
  ["recruiter signup", null, "/signup/recruiter", "/signup/recruiter", () => <RecruiterSignupForm />, /Step 1: Recruiter Credentials/],
  ["verify email", null, "/verify-email", "/verify-email", () => <VerifyEmailPage />, /Check your email/],
];

describe("every page renders for its role", () => {
  it.each(cases)("%s", async (_name, role, route, path, ui, expected) => {
    renderApp(ui(), { as: role, route, path });
    expect((await screen.findAllByText(expected)).length).toBeGreaterThan(0);
  });
});
