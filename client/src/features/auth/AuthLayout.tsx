import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AuthThemeContext } from "./authTheme";
import { NightGlass } from "../../components/night/NightGlass";
import { NightPage, type NightRole } from "../../components/night/NightPage";

import { usePageMeta } from "../../hooks/usePageMeta";
interface AuthLayoutProps {
  title: string;
  description: string;
  children: ReactNode;
  brandText?: string;
  documentTitle?: string;
  /** Wraps the brand logo (the login page puts its hidden gate here). */
  logoGate?: (logo: ReactNode) => ReactNode;
  /** Sets the accent and the sky tint (default: the brand). */
  role?: NightRole;
}

export default function AuthLayout({ title, description, children, brandText, documentTitle, logoGate, role }: AuthLayoutProps) {
  const [logoError, setLogoError] = useState(false);

  // Force document theme class to dark for static global theme consistency
  useEffect(() => {
    document.documentElement.classList.add("dark");
    document.documentElement.classList.remove("light");
  }, []);

  usePageMeta(documentTitle ?? "HireLens");

  const staticThemeContextValue = {
    theme: "dark" as const,
    toggleTheme: () => {},
  };

  return (
    <AuthThemeContext.Provider value={staticThemeContextValue}>
      <NightPage role={role}>
        <div className="flex min-h-screen items-center justify-center px-4 py-16 sm:px-6">
          <NightGlass className="hl-enter relative z-10 w-full max-w-[460px] overflow-hidden transition-all duration-500">
            {/* Form Header */}
            <div className="px-8 pt-10 pb-6 text-center border-b border-white/5">
              <div className="flex flex-col items-center gap-4 text-center">
                {(logoGate ?? ((logo: ReactNode) => logo))(
                  <Link to="/" className="inline-flex items-center gap-2.5 transition hover:opacity-80">
                    <img
                      src="/photoes/logo.webp"
                      width={1200}
                      height={310}
                      alt="HireLens"
                      className="h-10 w-auto object-contain animate-float-logo"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                        setLogoError(true);
                      }}
                    />
                    {logoError && (
                      <span className="text-sm font-bold tracking-[0.25em] text-white">
                        {brandText || "HIRELENS"}
                      </span>
                    )}
                  </Link>
                )}
                <div className="space-y-1 mt-1">
                  <h1 className="text-2xl font-black tracking-tight text-white">{title}</h1>
                  <p className="text-xs max-w-xs mx-auto leading-relaxed text-neutral-400">{description}</p>
                </div>
              </div>
            </div>

            {/* Form Children Container */}
            <div className="px-8 py-8">{children}</div>
          </NightGlass>
        </div>
      </NightPage>
    </AuthThemeContext.Provider>
  );
}
