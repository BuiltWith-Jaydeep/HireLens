import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeftIcon } from "../../components/ui/icons";
import { AuthThemeContext } from "./authTheme";
import { NightGlass } from "../../components/night/NightGlass";
import { NightPage, type NightRole } from "../../components/night/NightPage";

import { usePageMeta } from "../../hooks/usePageMeta";
interface AuthLayoutProps {
  title: string;
  description: ReactNode;
  children: ReactNode;
  brandText?: string;
  documentTitle?: string;
  /** Wraps the brand logo (the login page puts its hidden gate here). */
  logoGate?: (logo: ReactNode) => ReactNode;
  /** Sets the accent and the sky tint (default: the brand). */
  role?: NightRole;
  /** Top-right of the page: "New to HireLens? Create an account". */
  topAside?: ReactNode;
  /** Under the card's content, after a rule. */
  footer?: ReactNode;
  wide?: boolean;
  /** An icon badge above the title (a halo), and a small caps line above the title. */
  halo?: ReactNode;
  eyebrow?: string;
}

export default function AuthLayout({ title, description, children, brandText, documentTitle, logoGate, role, topAside, footer, wide, halo, eyebrow }: AuthLayoutProps) {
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
        <div className="hl-frame">
          <header className="hl-topbar">
            <Link to="/" className="hl-btn hl-btn--quiet">
              <ArrowLeftIcon size={20} aria-hidden />
              <span>HireLens home</span>
            </Link>
            {topAside ? <span className="hl-topbar-aside">{topAside}</span> : <span />}
          </header>

          <main className="hl-center">
            <NightGlass className={`hl-card hl-enter${wide ? " hl-card--wide" : ""}`} aria-labelledby="hl-title">
              <div className="hl-card-head">
                {(logoGate ?? ((logo: ReactNode) => logo))(
                  <Link to="/" className="hl-brand" aria-label="HireLens home">
                    <img
                      src="/photoes/logo.webp"
                      width={1200}
                      height={310}
                      alt="HireLens"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                        setLogoError(true);
                      }}
                    />
                    {logoError && <span className="hl-eyebrow">{brandText || "HIRELENS"}</span>}
                  </Link>
                )}
                {halo}
                {eyebrow ? <p className="hl-eyebrow">{eyebrow}</p> : null}
                <h1 className="hl-title" id="hl-title">
                  {title}
                </h1>
                <p className="hl-lede">{description}</p>
              </div>
              {children}
              {footer ? <div className="hl-foot">{footer}</div> : null}
            </NightGlass>
          </main>
        </div>
      </NightPage>
    </AuthThemeContext.Provider>
  );
}
