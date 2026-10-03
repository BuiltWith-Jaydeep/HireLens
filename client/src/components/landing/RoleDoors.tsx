import { SiteLink } from "../site/SiteLink";

const DOORS = [
  {
    to: "/signup/candidate",
    who: "I'm looking for a job",
    what: "Browse open roles, apply with your resume and follow every stage of your application.",
    note: "You confirm your email with a 6-digit code.",
    action: "Join as a candidate",
  },
  {
    to: "/signup/recruiter",
    who: "I recruit for a company",
    what: "Join your company's team, post its jobs and run each one on its own board.",
    note: "Your company's admin approves your account.",
    action: "Join as a recruiter",
  },
  {
    to: "/signup/company",
    who: "I run the company",
    what: "Register your company, approve your recruiters and finalise every close.",
    note: "HireLens reviews each new company before it goes live.",
    action: "Register your company",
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
          <SiteLink key={door.to} to={door.to} className="lp-door">
            <span className="lp-door-who">{door.who}</span>
            <span className="lp-door-what">{door.what}</span>
            <span className="lp-door-note">{door.note}</span>
            <span className="lp-door-action">{door.action}</span>
          </SiteLink>
        ))}
      </div>
    </section>
  );
}
