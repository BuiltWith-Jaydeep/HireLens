import type { ReactNode } from "react";
import { ArrowRightIcon } from "../ui/icons";
import { SiteLink } from "../site/SiteLink";

interface Door {
  to: string;
  role: "candidate" | "recruiter" | "admin";
  who: string;
  what: string;
  steps: string[];
  action: string;
  screen: ReactNode;
}

/* Small coded copies of the real screens, in the app's light glass look (same classes as How it works). */
const DOORS: Door[] = [
  {
    to: "/signup/candidate",
    role: "candidate",
    who: "I'm looking for a job",
    what: "Browse open roles, apply with your resume and follow every stage of your application.",
    steps: ["Fill in your details", "Confirm your email with a 6-digit code", "Browse jobs and apply"],
    action: "Join as a candidate",
    screen: (
      <>
        <div className="lp-ui-row">
          <b>Frontend Intern</b>
          <span className="lp-ui-pill lp-ui-pill--ok">Open</span>
        </div>
        <div className="lp-ui-row lp-ui-row--end">
          <span className="lp-ui-button">Apply</span>
        </div>
      </>
    ),
  },
  {
    to: "/signup/recruiter",
    role: "recruiter",
    who: "I recruit for a company",
    what: "Join your company's team, post its jobs and run each one on its own board.",
    steps: ["Name your company", "Confirm your email with a 6-digit code", "Your company's admin approves you"],
    action: "Join as a recruiter",
    screen: (
      <div className="lp-ui-board">
        <div><p className="lp-ui-label">Applied</p><span className="lp-ui-card">Riya S.</span></div>
        <div><p className="lp-ui-label">Interview</p><span className="lp-ui-card">Meera K.</span></div>
        <div><p className="lp-ui-label">Offer</p><span className="lp-ui-slot" /></div>
      </div>
    ),
  },
  {
    to: "/signup/company",
    role: "admin",
    who: "I run the company",
    what: "Register your company, approve your recruiters and finalise every close.",
    steps: ["Register your company", "Confirm your email with a 6-digit code", "HireLens reviews it before it goes live"],
    action: "Register your company",
    screen: (
      <>
        <div className="lp-ui-row">
          <span><b>Dev P.</b> wants to join</span>
          <span className="lp-ui-pill lp-ui-pill--warn">Waiting</span>
        </div>
        <div className="lp-ui-row lp-ui-row--end">
          <span className="lp-ui-button">Approve</span>
        </div>
      </>
    ),
  },
];

/** Three doors, one per signup page, so a visitor picks their side in one click. */
export default function RoleDoors() {
  return (
    <section id="pick-your-side" className="lp-section lp-doors">
      <header className="lp-head">
        <h2 className="lp-h2">Pick your side of the hire.</h2>
        <p className="lp-lead">Your role comes from the door you sign up through, so start with the right one.</p>
      </header>
      <div className="lp-doors-row">
        {DOORS.map((door) => (
          <SiteLink key={door.to} to={door.to} className="lp-door" data-role={door.role}>
            <span className="lp-door-screen lp-ui" aria-hidden>
              {door.screen}
            </span>
            <span className="lp-door-who">{door.who}</span>
            <span className="lp-door-what">{door.what}</span>
            <span className="lp-door-next">What happens next</span>
            <ol className="lp-door-steps">
              {door.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <span className="lp-door-action">
              {door.action}
              <ArrowRightIcon size={20} aria-hidden />
            </span>
          </SiteLink>
        ))}
      </div>
    </section>
  );
}
