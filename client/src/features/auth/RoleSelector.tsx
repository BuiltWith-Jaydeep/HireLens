import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { usePageMeta } from "../../hooks/usePageMeta";
export default function RoleSelector() {
  const navigate = useNavigate();
  const [logoError, setLogoError] = useState(false);

  usePageMeta("Role Selection – HireLens");

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-[#060b24] via-[#09143c] to-[#040817] flex flex-col items-center justify-between py-12 px-4 sm:px-6 md:px-8 selection:bg-blue-500/30 selection:text-blue-200 relative overflow-hidden font-sans">
      {/* Decorative subtle background glows for modern enterprise SaaS feel */}
      <div className="absolute top-1/4 left-1/4 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-blue-600/10 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 translate-x-1/2 translate-y-1/2 w-[35rem] h-[35rem] rounded-full bg-indigo-900/10 blur-[150px] pointer-events-none" />

      {/* Top Center Company Logo */}
      <div className="flex flex-col items-center justify-center pt-4 pb-8 z-10">
        <Link to="/" className="flex items-center gap-3 transition hover:opacity-90">
          <img 
            src="/photoes/logo.webp" 
            width={1200}
            height={310}
            alt="HireLens Logo" 
            className="h-10 w-auto object-contain" 
            onError={(e) => {
              e.currentTarget.style.display = "none";
              setLogoError(true);
            }}
          />
          {logoError && (
            <span className="text-base font-black tracking-[0.25em] text-white">
              HIRELENS
            </span>
          )}
        </Link>
      </div>

      {/* Centered side-by-side glassmorphic cards */}
      <div className="flex-grow flex items-center justify-center w-full max-w-6xl z-10 my-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8 w-full">
          
          {/* Left Card: Candidate */}
          <div className="rounded-[32px] border border-white/10 bg-slate-950/80 backdrop-blur-[24px] p-8 sm:p-10 flex flex-col justify-between items-center text-center shadow-[0_25px_60px_rgba(0,0,0,0.45)] transition-all duration-300 hover:border-blue-500/30 hover:shadow-[0_25px_60px_rgba(37,99,235,0.08)] hover:scale-[1.01] min-h-[460px]">
            <div className="flex flex-col items-center w-full">
              {/* Solid gray minimalist icon: user profile with a magnifying glass */}
              <div className="mb-8 flex items-center justify-center w-20 h-20 rounded-full bg-white/5 border border-white/10 shadow-inner">
                <svg className="w-10 h-10 text-slate-400" viewBox="0 0 64 64" fill="currentColor">
                  {/* User profile silhouette */}
                  <circle cx="28" cy="22" r="9" />
                  <path d="M28 35c-8.3 0-15 6.7-15 15h30c0-8.3-6.7-15-15-15z" />
                  {/* Magnifying glass overlay */}
                  <circle cx="45" cy="45" r="6" fill="none" stroke="#94a3b8" strokeWidth="3" />
                  <rect x="49" y="49" width="3" height="8" transform="rotate(-45 50.5 53)" fill="#94a3b8" rx="1" />
                </svg>
              </div>

              {/* Heading Text */}
              <h2 className="text-2xl font-bold tracking-tight text-white mb-4">
                I am looking for a job
              </h2>

              {/* Description Text */}
              <p className="text-sm text-slate-300/90 leading-relaxed max-w-[280px]">
                Create your professional HireLens profile, showcase your skills, upload resumes, and track interviews.
              </p>
            </div>

            {/* Bottom Button */}
            <button
              onClick={() => navigate("/signup/candidate")}
              className="w-full mt-8 rounded-2xl bg-[#f97362] hover:bg-[#f8604c] active:bg-[#e2543f] text-white py-4 px-6 text-xs font-bold uppercase tracking-widest transition-all duration-300 shadow-[0_4px_18px_rgba(249,115,98,0.3)] hover:shadow-[0_6px_25px_rgba(249,115,98,0.55)] active:scale-[0.98] cursor-pointer"
            >
              CANDIDATE SIGNUP
            </button>
          </div>

          {/* Right Card: Recruiter */}
          <div className="rounded-[32px] border border-white/10 bg-slate-950/80 backdrop-blur-[24px] p-8 sm:p-10 flex flex-col justify-between items-center text-center shadow-[0_25px_60px_rgba(0,0,0,0.45)] transition-all duration-300 hover:border-blue-500/30 hover:shadow-[0_25px_60px_rgba(37,99,235,0.08)] hover:scale-[1.01] min-h-[460px]">
            <div className="flex flex-col items-center w-full">
              {/* Solid gray minimalist icon: team/group with a gear */}
              <div className="mb-8 flex items-center justify-center w-20 h-20 rounded-full bg-white/5 border border-white/10 shadow-inner">
                <svg className="w-10 h-10 text-slate-400" viewBox="0 0 64 64" fill="currentColor">
                  {/* Left User silhouette */}
                  <circle cx="21" cy="24" r="7" />
                  <path d="M21 34c-5 0-9 4-9 9h18c0-5-4-9-9-9z" />
                  {/* Right User silhouette */}
                  <circle cx="43" cy="24" r="7" />
                  <path d="M43 34c-5 0-9 4-9 9h18c0-5-4-9-9-9z" />
                  {/* Gear component in bottom-center */}
                  <circle cx="32" cy="43" r="4" fill="none" stroke="#94a3b8" strokeWidth="2.5" />
                  <path d="M32 36v2M32 48v2M25 43h2M37 43h2" stroke="#94a3b8" strokeWidth="2.5" strokeLinecap="round" />
                </svg>
              </div>

              {/* Heading Text */}
              <h2 className="text-2xl font-bold tracking-tight text-white mb-4">
                I recruit for a company
              </h2>

              {/* Description Text */}
              <p className="text-sm text-slate-300/90 leading-relaxed max-w-[280px]">
                Join your company's hiring team on HireLens. Your company's admin approves your request, then you post jobs and run the pipeline.
              </p>
            </div>

            {/* Bottom Button */}
            <button
              onClick={() => navigate("/signup/recruiter")}
              className="w-full mt-8 rounded-2xl bg-[#8b5cf6] hover:bg-[#7c4deb] active:bg-[#6d3fd6] text-white py-4 px-6 text-xs font-bold uppercase tracking-widest transition-all duration-300 shadow-[0_4px_18px_rgba(139,92,246,0.3)] hover:shadow-[0_6px_25px_rgba(139,92,246,0.55)] active:scale-[0.98] cursor-pointer"
            >
              RECRUITER SIGNUP
            </button>
          </div>

          {/* Third Card: Company admin (CEO / owner) */}
          <div className="rounded-[32px] border border-white/10 bg-slate-950/80 backdrop-blur-[24px] p-8 sm:p-10 flex flex-col justify-between items-center text-center shadow-[0_25px_60px_rgba(0,0,0,0.45)] transition-all duration-300 hover:border-blue-500/30 hover:shadow-[0_25px_60px_rgba(37,99,235,0.08)] hover:scale-[1.01] min-h-[460px]">
            <div className="flex flex-col items-center w-full">
              {/* Solid gray minimalist icon: a building with a star */}
              <div className="mb-8 flex items-center justify-center w-20 h-20 rounded-full bg-white/5 border border-white/10 shadow-inner">
                <svg className="w-10 h-10 text-slate-400" viewBox="0 0 64 64" fill="currentColor">
                  <rect x="14" y="20" width="24" height="32" rx="2" />
                  <rect x="38" y="30" width="12" height="22" rx="2" opacity="0.7" />
                  <g fill="#0b1329">
                    <rect x="19" y="26" width="5" height="5" rx="1" />
                    <rect x="28" y="26" width="5" height="5" rx="1" />
                    <rect x="19" y="35" width="5" height="5" rx="1" />
                    <rect x="28" y="35" width="5" height="5" rx="1" />
                    <rect x="23" y="44" width="6" height="8" rx="1" />
                  </g>
                  <path d="M44 10l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z" fill="#94a3b8" />
                </svg>
              </div>

              <h2 className="text-2xl font-bold tracking-tight text-white mb-4">
                I run a company
              </h2>

              <p className="text-sm text-slate-300/90 leading-relaxed max-w-[280px]">
                CEO, owner or founder? Register your company — any field of work — and become its admin. HireLens reviews it, then you bring in your recruiters.
              </p>
            </div>

            <button
              onClick={() => navigate("/signup/company")}
              className="w-full mt-8 rounded-2xl bg-[#2da8b8] hover:bg-[#2796a4] active:bg-[#228491] text-white py-4 px-6 text-xs font-bold uppercase tracking-widest transition-all duration-300 shadow-[0_4px_18px_rgba(45,168,184,0.3)] hover:shadow-[0_6px_25px_rgba(45,168,184,0.55)] active:scale-[0.98] cursor-pointer"
            >
              COMPANY SIGNUP
            </button>
          </div>

        </div>
      </div>

      {/* Bottom Log In navigation */}
      <div className="pt-4 pb-2 text-center z-10">
        <p className="text-sm text-white/90 font-medium tracking-wide">
          Already have an account?{" "}
          <Link 
            to="/login" 
            className="font-bold text-white hover:underline hover:text-blue-200 transition-colors"
          >
            Log In
          </Link>
        </p>
      </div>
    </div>
  );
}
