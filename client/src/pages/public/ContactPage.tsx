// /contact — the two real ways to reach the team (🌐 public). No form: nothing here
// pretends to send a message.

import { GITHUB_URL, INSTAGRAM_URL } from "../../components/site/navigation";
import { SiteLink } from "../../components/site/SiteLink";
import { GitHubIcon, InstagramIcon } from "../../components/site/SiteNav";

import { usePageMeta } from "../../hooks/usePageMeta";
export default function ContactPage() {
  usePageMeta("Contact — HireLens", "How to reach the HireLens team for help with an account, a company signup or feedback about the platform.");

  return (
    <>
      <h1 className="mk-title">Talk to us.</h1>
      <p className="mk-intro">
        Questions, feedback or something broken: message us on Instagram, or open an issue on GitHub if it is about the
        product itself.
      </p>

      <div className="mk-grid">
        <a className="mk-contact" href={INSTAGRAM_URL} target="_blank" rel="noreferrer">
          <InstagramIcon />
          <span>
            <b>Instagram</b>
            <span>@hire_lens_40, the quickest way to reach us</span>
          </span>
        </a>
        <a className="mk-contact" href={`${GITHUB_URL}/issues`} target="_blank" rel="noreferrer">
          <GitHubIcon />
          <span>
            <b>GitHub</b>
            <span>Report a bug or read the code</span>
          </span>
        </a>
      </div>

      <section className="mk-rule">
        <h2>Looking for an answer first?</h2>
        <div className="mk-actions">
          <SiteLink to="/help" className="lp-btn">
            Read the help page
          </SiteLink>
          <SiteLink to="/jobs" className="lp-btn">
            Browse jobs
          </SiteLink>
        </div>
      </section>
    </>
  );
}
