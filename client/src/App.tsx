import { Routes, Route } from "react-router-dom";
import LandingPage from "./pages/LandingPage";
import LoginForm from "./features/auth/LoginForm";
import RoleSelector from "./features/auth/RoleSelector";
import CandidateSignupForm from "./features/auth/CandidateSignupForm";
import RecruiterSignupForm from "./features/auth/RecruiterSignupForm";
import CompanySignupForm from "./features/auth/CompanySignupForm";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import AccountPage from "./pages/shared/AccountPage";
import SuperLookups from "./pages/super/SuperLookups";
import SuperSettings from "./pages/super/SuperSettings";
import VerifyEmailPage from "./pages/VerifyEmailPage";
import SetupAccountPage from "./pages/SetupAccountPage";
import TermsPage from "./pages/legal/TermsPage";
import PrivacyPage from "./pages/legal/PrivacyPage";
import NotFoundPage from "./pages/NotFoundPage";
import EmailViewPage from "./pages/public/EmailViewPage";

// --- HireLens app (frontend phase) -----------------------------------------
// Everything below the existing landing/auth routes. The app pages live behind
// role layouts and use the glass design system scoped to `.hl-app`.
import { QueryProvider } from "./app/QueryProvider";
import { Toaster } from "./components/ui";
import { RoleRoute } from "./routes/RoleRoute";
import { PublicAppLayout } from "./layouts/PublicAppLayout";
import { MarketingLayout } from "./layouts/MarketingLayout";
import AboutPage from "./pages/public/AboutPage";
import ContactPage from "./pages/public/ContactPage";
import HelpPage from "./pages/public/HelpPage";
import {
  AdminLayout,
  CandidateLayout,
  RecruiterLayout,
  SuperAdminLayout,
} from "./layouts/RoleLayouts";
import DashboardRouter from "./pages/DashboardRouter";

// Public job board
import PublicJobList from "./pages/public/PublicJobList";
import JobDetail from "./pages/public/JobDetail";

// Candidate
import CandidateDashboard from "./pages/candidate/CandidateDashboard";
import MyApplications from "./pages/candidate/MyApplications";
import ApplicationDetail from "./pages/candidate/ApplicationDetail";
import CandidateProfile from "./pages/candidate/CandidateProfile";

// Recruiter
import RecruiterDashboard from "./pages/recruiter/RecruiterDashboard";
import ManageJobs from "./pages/recruiter/ManageJobs";
import JobForm from "./pages/recruiter/JobForm";
import KanbanBoard from "./pages/recruiter/KanbanBoard";
import RecruiterAnalytics from "./pages/recruiter/RecruiterAnalytics";

// Admin
import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminJobs from "./pages/admin/AdminJobs";
import AdminJobDetail from "./pages/admin/AdminJobDetail";
import Recruiters from "./pages/admin/Recruiters";
import RecruiterDetail from "./pages/admin/RecruiterDetail";
import UserManagement from "./pages/admin/UserManagement";
import OrgAnalytics from "./pages/admin/OrgAnalytics";
import CompanyProfile from "./pages/admin/CompanyProfile";

// Super-admin (HireLens platform)
import SuperDashboard from "./pages/super/SuperDashboard";
import SuperRequests from "./pages/super/SuperRequests";
import SuperCompanies from "./pages/super/SuperCompanies";
import SuperAiUsage from "./pages/super/SuperAiUsage";
import SuperEmail from "./pages/super/SuperEmail";
import SuperHealth from "./pages/super/SuperHealth";
import SuperIndustries from "./pages/super/SuperIndustries";
import SuperTemplates from "./pages/super/SuperTemplates";

// Shared
import NotificationsPage from "./pages/shared/NotificationsPage";
import FindCandidates from "./pages/shared/FindCandidates";
import AuditLogPage from "./pages/shared/AuditLogPage";

export default function App() {
  return (
    <QueryProvider>
      <Routes>
        {/* ---------- Existing landing + auth (unchanged) ---------- */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginForm />} />
        <Route path="/signup" element={<RoleSelector />} />
        <Route path="/signup/candidate" element={<CandidateSignupForm />} />
        <Route path="/signup/recruiter" element={<RecruiterSignupForm />} />
        <Route path="/signup/company" element={<CompanySignupForm />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/setup-account" element={<SetupAccountPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />

        {/* Post-login entry point used by the existing auth forms. */}
        <Route path="/dashboard" element={<DashboardRouter />} />

        {/* ---------- Public information pages ---------- */}
        <Route element={<MarketingLayout />}>
          <Route path="/about" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/help" element={<HelpPage />} />
        </Route>

        {/* ---------- Public job board ---------- */}
        <Route element={<PublicAppLayout />}>
          <Route path="/jobs" element={<PublicJobList />} />
          <Route path="/jobs/:id" element={<JobDetail />} />
          <Route path="/email/:token" element={<EmailViewPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
        </Route>

        {/* ---------- Candidate ---------- */}
        <Route
          element={
            <RoleRoute role="candidate">
              <CandidateLayout />
            </RoleRoute>
          }
        >
          <Route path="/app" element={<CandidateDashboard />} />
          <Route path="/app/applications" element={<MyApplications />} />
          <Route
            path="/app/applications/:id"
            element={<ApplicationDetail />}
          />
          <Route path="/app/profile" element={<CandidateProfile />} />
          <Route path="/app/notifications" element={<NotificationsPage />} />
          <Route path="/app/account" element={<AccountPage />} />
        </Route>

        {/* ---------- Recruiter ---------- */}
        <Route
          element={
            <RoleRoute role="recruiter">
              <RecruiterLayout />
            </RoleRoute>
          }
        >
          <Route path="/recruiter" element={<RecruiterDashboard />} />
          <Route path="/recruiter/jobs" element={<ManageJobs />} />
          <Route path="/recruiter/jobs/new" element={<JobForm />} />
          <Route path="/recruiter/jobs/:id/edit" element={<JobForm />} />
          <Route path="/recruiter/jobs/:id/board" element={<KanbanBoard />} />
          <Route path="/recruiter/candidates" element={<FindCandidates />} />
          <Route
            path="/recruiter/analytics"
            element={<RecruiterAnalytics />}
          />
          <Route
            path="/recruiter/notifications"
            element={<NotificationsPage />}
          />
          <Route path="/recruiter/account" element={<AccountPage />} />
        </Route>

        {/* ---------- Admin ---------- */}
        <Route
          element={
            <RoleRoute role="admin">
              <AdminLayout />
            </RoleRoute>
          }
        >
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/jobs" element={<AdminJobs />} />
          <Route path="/admin/jobs/:id" element={<AdminJobDetail />} />
          <Route path="/admin/candidates" element={<FindCandidates />} />
          <Route path="/admin/recruiters" element={<Recruiters />} />
          <Route path="/admin/recruiters/:id" element={<RecruiterDetail />} />
          <Route path="/admin/users" element={<UserManagement />} />
          <Route path="/admin/analytics" element={<OrgAnalytics />} />
          <Route path="/admin/company" element={<CompanyProfile />} />
          <Route path="/admin/audit" element={<AuditLogPage />} />
          <Route path="/admin/notifications" element={<NotificationsPage />} />
          <Route path="/admin/account" element={<AccountPage />} />
        </Route>

        {/* ---------- Super-admin (reached only through the hidden gate) ---------- */}
        <Route
          element={
            <RoleRoute role="superadmin">
              <SuperAdminLayout />
            </RoleRoute>
          }
        >
          <Route path="/super" element={<SuperDashboard />} />
          <Route path="/super/requests" element={<SuperRequests />} />
          <Route path="/super/companies" element={<SuperCompanies />} />
          <Route path="/super/industries" element={<SuperIndustries />} />
          <Route path="/super/lookups" element={<SuperLookups />} />
          <Route path="/super/settings" element={<SuperSettings />} />
          <Route path="/super/ai" element={<SuperAiUsage />} />
          <Route path="/super/email" element={<SuperEmail />} />
          <Route path="/super/health" element={<SuperHealth />} />
          <Route path="/super/templates" element={<SuperTemplates />} />
          <Route path="/super/audit" element={<AuditLogPage />} />
          <Route path="/super/notifications" element={<NotificationsPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>

      {/* Global toast host (rules.md Rule 6). */}
      <Toaster />
    </QueryProvider>
  );
}
