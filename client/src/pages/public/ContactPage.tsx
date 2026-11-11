// /contact — talk to the team (public). Three columns on a wide screen, after the
// Realevate reference: a slow vertical word on the left, "Talk to us" and the other ways
// to reach us in the middle, the form on the right. One column on a phone.
// The form stores each message and copies it to the team's sheet (server/src/routes/contact.ts).

import { useState } from "react";
import { GITHUB_URL, INSTAGRAM_URL } from "../../components/site/navigation";
import { SiteLink } from "../../components/site/SiteLink";
import { GitHubIcon, InstagramIcon } from "../../components/site/SiteNav";
import { ArrowRightIcon, CheckIcon, CopyIcon, HelpIcon } from "../../components/ui/icons";
import { usePageMeta } from "../../hooks/usePageMeta";
import ContactForm from "./ContactForm";
import "./contact.css";

const HANDLE = "@hire_lens_40";

function CopyHandle() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(HANDLE);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // No clipboard permission: the handle is still written on the page.
    }
  };
  return (
    <button type="button" className="ct-copy" onClick={copy} aria-label={copied ? "Handle copied" : "Copy the Instagram handle"}>
      {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
      <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

export default function ContactPage() {
  usePageMeta(
    "Contact — HireLens",
    "Send the HireLens team a message about an account, a company signup, feedback or a bug."
  );

  return (
    <div className="ct">
      <div className="ct-marquee" aria-hidden>
        <div className="ct-marquee-track">
          {[0, 1, 2].map((i) => (
            <span key={i} className="ct-marquee-word" />
          ))}
        </div>
      </div>

      <section className="ct-mid" aria-labelledby="ct-title">
        <h1 id="ct-title" className="ct-title">
          Talk to us.
        </h1>
        <p className="ct-lead">Questions, feedback or something broken? Send a message, or reach us where you like.</p>

        <ul className="ct-ways">
          <li className="ct-way">
            <span className="ct-way-icon">
              <InstagramIcon />
            </span>
            <a className="ct-way-main" href={INSTAGRAM_URL} target="_blank" rel="noreferrer">
              <b>Instagram</b>
              <span>{HANDLE}, the quickest reply</span>
            </a>
            <CopyHandle />
          </li>
          <li className="ct-way">
            <span className="ct-way-icon">
              <GitHubIcon />
            </span>
            <a className="ct-way-main" href={`${GITHUB_URL}/issues`} target="_blank" rel="noreferrer">
              <b>GitHub</b>
              <span>Report a bug or read the code</span>
            </a>
            <ArrowRightIcon size={16} aria-hidden />
          </li>
          <li className="ct-way">
            <span className="ct-way-icon">
              <HelpIcon size={24} />
            </span>
            <SiteLink to="/help" className="ct-way-main">
              <b>Help</b>
              <span>Answers to the common questions</span>
            </SiteLink>
            <ArrowRightIcon size={16} aria-hidden />
          </li>
        </ul>
      </section>

      <section className="ct-side" aria-label="Send a message">
        <ContactForm />
      </section>
    </div>
  );
}
