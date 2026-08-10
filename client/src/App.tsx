import { Routes, Route } from "react-router-dom";
import LandingPage from "./pages/LandingPage";
import LoginForm from "./features/auth/LoginForm";
import RoleSelector from "./features/auth/RoleSelector";
import CandidateSignupForm from "./features/auth/CandidateSignupForm";
import RecruiterSignupForm from "./features/auth/RecruiterSignupForm";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import DashboardPage from "./pages/DashboardPage";
import NotFoundPage from "./pages/NotFoundPage";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginForm />} />
      <Route path="/signup" element={<RoleSelector />} />
      <Route path="/signup/candidate" element={<CandidateSignupForm />} />
      <Route path="/signup/recruiter" element={<RecruiterSignupForm />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

