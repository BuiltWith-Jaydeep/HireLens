import { GITHUB_URL, INSTAGRAM_URL, LANDING_SECTIONS, scrollToTop } from "./navigation";
import { SectionLink, SiteLink } from "./SiteLink";
import { GitHubIcon, InstagramIcon } from "./SiteNav";
import VectorWordmark from "./VectorWordmark";
import "./site.css";

const COLUMNS = [
  {
    title: "Explore",
    links: [
      { to: "/jobs", label: "Job board" },
      { to: "/stories", label: "User stories" },
      { to: "/about", label: "About" },
      { to: "/help", label: "Help" },
      { to: "/contact", label: "Contact" },
    ],
  },
  {
    title: "Your account",
    links: [
      { to: "/login", label: "Sign in" },
      { to: "/signup/candidate", label: "Join as a candidate" },
      { to: "/signup/recruiter", label: "Join as a recruiter" },
      { to: "/signup/company", label: "Register a company" },
    ],
  },
  {
    title: "Legal",
    links: [
      { to: "/terms", label: "Terms of use" },
      { to: "/privacy", label: "Privacy policy" },
    ],
  },
];

/** Shared footer for every public page. Every link opens a page that exists. */
export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-top">
        <div className="site-footer-brand">
          <SiteLink to="/" className="site-footer-logo" aria-label="HireLens home">
            <img src="/photoes/brand/owl.webp" alt="" width={63} height={22} loading="lazy" />
            <img src="/photoes/brand/wordmark.webp" alt="HireLens" width={160} height={22} loading="lazy" />
          </SiteLink>
          <p>One hiring pipeline for the candidate, the recruiter and the company, in place of the spreadsheet.</p>
          <div className="site-footer-social">
            <a href={INSTAGRAM_URL} target="_blank" rel="noreferrer">
              <InstagramIcon />
              Instagram
            </a>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer">
              <GitHubIcon />
              GitHub
            </a>
          </div>
        </div>

        <nav className="site-footer-cols" aria-label="Footer">
          <div>
            <p className="site-footer-title">Landing page</p>
            <ul>
              {LANDING_SECTIONS.map((s) => (
                <li key={s.id}>
                  <SectionLink section={s.id} className="site-footer-link">
                    {s.label}
                  </SectionLink>
                </li>
              ))}
            </ul>
          </div>
          {COLUMNS.map((col) => (
            <div key={col.title}>
              <p className="site-footer-title">{col.title}</p>
              <ul>
                {col.links.map((l) => (
                  <li key={l.to}>
                    <SiteLink to={l.to} className="site-footer-link">
                      {l.label}
                    </SiteLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      <div className="site-footer-base">
        <span>© {new Date().getFullYear()} HireLens</span>
        <button type="button" className="site-footer-link" onClick={scrollToTop}>
          Back to top
        </button>
      </div>

      <VectorWordmark />
    </footer>
  );
}
