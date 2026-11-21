import { lazy, Suspense } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import LandingPage from "./pages/LandingPage";
const LoginForm = lazy(() => import("./features/auth/LoginForm"));
const RoleSelector = lazy(() => import("./features/auth/RoleSelector"));
const CandidateSignupForm = lazy(() => import("./features/auth/CandidateSignupForm"));
const RecruiterSignupForm = lazy(() => import("./features/auth/RecruiterSignupForm"));
const CompanySignupForm = lazy(() => import("./features/auth/CompanySignupForm"));
const ForgotPasswordPage = lazy(() => import("./pages/ForgotPasswordPage"));
const AccountPage = lazy(() => import("./pages/shared/AccountPage"));
const SuperLookups = lazy(() => import("./pages/super/SuperLookups"));
const SuperSettings = lazy(() => import("./pages/super/SuperSettings"));
const VerifyEmailPage = lazy(() => import("./pages/VerifyEmailPage"));
const SetupAccountPage = lazy(() => import("./pages/SetupAccountPage"));
const TermsPage = lazy(() => import("./pages/legal/TermsPage"));
const PrivacyPage = lazy(() => import("./pages/legal/PrivacyPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));
const EmailViewPage = lazy(() => import("./pages/public/EmailViewPage"));

// Pages on demand (phases.md B18): only the landing page is part of the first
// file a visitor downloads. Every other page, and each layout, is fetched when
// its route is opened — so the landing page ships no Kanban, chart or
// super-admin code. While a page's code is on its way the layout shows its
// skeleton (the <Suspense> around each layout's <Outlet />); a layout that is
// itself still loading shows the quiet full-page fallback below.
import { QueryProvider } from "./app/QueryProvider";
import { ErrorBoundary, OfflineBanner, Toaster } from "./components/ui";
import { TitleTooltips } from "./components/ui/TitleTooltips";
import { SoundNotice } from "./components/shared/SoundNotice";
import { RoleRoute } from "./routes/RoleRoute";
const PublicAppLayout = lazy(() => import("./layouts/PublicAppLayout").then((m) => ({ default: m.PublicAppLayout })));
const MarketingLayout = lazy(() => import("./layouts/MarketingLayout").then((m) => ({ default: m.MarketingLayout })));
const AboutPage = lazy(() => import("./pages/public/AboutPage"));
const ContactPage = lazy(() => import("./pages/public/ContactPage"));
const HelpPage = lazy(() => import("./pages/public/HelpPage"));
const StoriesPage = lazy(() => import("./pages/public/StoriesPage"));
// One chunk for the signed-in shell (side menu, bell, Ctrl+K); each role's pages come on demand.
const roleLayouts = () => import("./layouts/RoleLayouts");
const AdminLayout = lazy(() => roleLayouts().then((m) => ({ default: m.AdminLayout })));
const CandidateLayout = lazy(() => roleLayouts().then((m) => ({ default: m.CandidateLayout })));
const RecruiterLayout = lazy(() => roleLayouts().then((m) => ({ default: m.RecruiterLayout })));
const SuperAdminLayout = lazy(() => roleLayouts().then((m) => ({ default: m.SuperAdminLayout })));
import DashboardRouter from "./pages/DashboardRouter";

// Public job board
const PublicJobList = lazy(() => import("./pages/public/PublicJobList"));
const JobDetail = lazy(() => import("./pages/public/JobDetail"));

// Candidate
const CandidateDashboard = lazy(() => import("./pages/candidate/CandidateDashboard"));
const MyApplications = lazy(() => import("./pages/candidate/MyApplications"));
const ApplicationDetail = lazy(() => import("./pages/candidate/ApplicationDetail"));
const CandidateProfile = lazy(() => import("./pages/candidate/CandidateProfile"));

// Recruiter
const RecruiterDashboard = lazy(() => import("./pages/recruiter/RecruiterDashboard"));
const ManageJobs = lazy(() => import("./pages/recruiter/ManageJobs"));
const JobForm = lazy(() => import("./pages/recruiter/JobForm"));
const KanbanBoard = lazy(() => import("./pages/recruiter/KanbanBoard"));
const RecruiterAnalytics = lazy(() => import("./pages/recruiter/RecruiterAnalytics"));

// Admin
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminJobs = lazy(() => import("./pages/admin/AdminJobs"));
const AdminJobDetail = lazy(() => import("./pages/admin/AdminJobDetail"));
const Recruiters = lazy(() => import("./pages/admin/Recruiters"));
const RecruiterDetail = lazy(() => import("./pages/admin/RecruiterDetail"));
const UserManagement = lazy(() => import("./pages/admin/UserManagement"));
const OrgAnalytics = lazy(() => import("./pages/admin/OrgAnalytics"));
const CompanyProfile = lazy(() => import("./pages/admin/CompanyProfile"));

// Super-admin (HireLens platform)
const SuperDashboard = lazy(() => import("./pages/super/SuperDashboard"));
const SuperProfile = lazy(() => import("./pages/super/SuperProfile"));
const SuperRequests = lazy(() => import("./pages/super/SuperRequests"));
const SuperCompanies = lazy(() => import("./pages/super/SuperCompanies"));
const SuperAiUsage = lazy(() => import("./pages/super/SuperAiUsage"));
const SuperEmail = lazy(() => import("./pages/super/SuperEmail"));
const SuperHealth = lazy(() => import("./pages/super/SuperHealth"));
const SuperIndustries = lazy(() => import("./pages/super/SuperIndustries"));
const SuperTemplates = lazy(() => import("./pages/super/SuperTemplates"));

// Shared
const NotificationsPage = lazy(() => import("./pages/shared/NotificationsPage"));
const FindCandidates = lazy(() => import("./pages/shared/FindCandidates"));
const AuditLogPage = lazy(() => import("./pages/shared/AuditLogPage"));

/** The screens that open on the dark night look; every other page opens on the light app gradient. */
const NIGHT_PATHS = /^\/(login|signup|verify-email|setup-account|forgot-password)(\/|$)/;

/** Shown while a layout's or a full-page route's code is fetched: the page's own
 *  background and nothing else (dark for the night screens, the light gradient
 *  elsewhere, so there is no flash of the wrong colour) — no spinner for a wait
 *  that is usually shorter than a second (rules.md Rule 10). */
function RouteLoading() {
  const { pathname } = useLocation();
  const night = pathname === "/" || NIGHT_PATHS.test(pathname);
  return (
    <div
      role="status"
      aria-label="Loading"
      className={night ? "min-h-screen bg-dark-void" : "hl-app min-h-screen"}
    />
  );
}

export default function App() {
  const { pathname } = useLocation();
  return (
    <QueryProvider>
      {/* Above the top-level Suspense: a page or layout whose code can't be
          fetched (a deploy replaced the files) shows a message and a reload,
          never a blank screen; moving to another route tries again (CL-003). */}
      <ErrorBoundary fullPage area="this page" resetKey={pathname}>
      <Suspense fallback={<RouteLoading />}>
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
          <Route path="/stories" element={<StoriesPage />} />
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
          <Route path="/super/profile" element={<SuperProfile />} />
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
      </Suspense>
      </ErrorBoundary>

      {/* Global toast host (rules.md Rule 6). */}
      <Toaster />
      <OfflineBanner />
      <TitleTooltips />
      {/* Sound is on by default: the first visit is told so, once (docs/ui-sound-proposal.md). */}
      <SoundNotice />
    </QueryProvider>
  );
}
