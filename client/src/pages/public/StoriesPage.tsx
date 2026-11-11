// /stories — one hire, told through the people in it (public). A timeline from "a company is
// reviewed" to "the job closes", with the real product screens, then a wall of example stories.
// The examples are invented, and every one says so (rule in docs/ui-polish-plan.md section 3).

import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useMotionValueEvent, useScroll } from "framer-motion";
import { SiteLink } from "../../components/site/SiteLink";
import { usePageMeta } from "../../hooks/usePageMeta";
import "./stories.css";

type Role = "super" | "admin" | "recruiter" | "candidate";

const ROLE_LABEL: Record<Role, string> = {
  super: "Super-admin",
  admin: "Company admin",
  recruiter: "Recruiter",
  candidate: "Candidate",
};

interface Step {
  role: Role;
  title: string;
  text: string;
  shot?: { src: string; alt: string };
  screen?: ReactNode;
}

const STEPS: Step[] = [
  {
    role: "super",
    title: "A new company gets checked first.",
    text: "When a company signs up, the super-admin looks at its details before it goes live. They can't open any company's candidates.",
    screen: (
      <>
        <p className="lp-ui-label">New company</p>
        <div className="lp-ui-field"><span>Name</span><b>Loomcraft Textiles</b></div>
        <div className="lp-ui-row lp-ui-row--end">
          <span className="lp-ui-pill lp-ui-pill--warn">Waiting for review</span>
          <span className="lp-ui-button">Approve</span>
        </div>
      </>
    ),
  },
  {
    role: "admin",
    title: "The admin lets the team in.",
    text: "Recruiters ask to join a company. Its admin says yes or no to each one, and can pass a leaver's jobs to someone else.",
    shot: { src: "team", alt: "The company's recruiter list" },
  },
  {
    role: "recruiter",
    title: "A job goes up.",
    text: "The recruiter writes it, says how many people they need and picks the stages it will go through. Publish, and it shows on the job board.",
    screen: (
      <>
        <p className="lp-ui-label">New job</p>
        <div className="lp-ui-field"><span>Title</span><b>Frontend Intern</b></div>
        <div className="lp-ui-field">
          <span>Stages</span>
          <span className="lp-ui-chips"><i>Applied</i><i>Screening</i><i>Interview</i><i>Offer</i></span>
        </div>
        <div className="lp-ui-row lp-ui-row--end"><span className="lp-ui-button">Publish job</span></div>
      </>
    ),
  },
  {
    role: "candidate",
    title: "A candidate applies.",
    text: "Anyone can browse the board. Applying takes a PDF resume and a short note, and there's no email needed to check it got there.",
    shot: { src: "job-board", alt: "The public job board" },
  },
  {
    role: "candidate",
    title: "Then they can see where they are.",
    text: "The job's real stages are on the candidate's page, along with the one they're in. A notification comes when it changes.",
    shot: { src: "candidate", alt: "The candidate dashboard" },
  },
  {
    role: "recruiter",
    title: "The recruiter works the board.",
    text: "Every job has its own board. Drag people between stages, sort by match score, leave private notes on the card. The score only helps with sorting. It never moves or rejects anyone.",
    shot: { src: "recruiter", alt: "The recruiter dashboard" },
  },
  {
    role: "admin",
    title: "The job closes when the admin says.",
    text: "The recruiter asks to close it and the admin finalises it. The admin can also see every pipeline in the company in one place.",
    shot: { src: "analytics", alt: "Company analytics" },
  },
];

interface Example {
  name: string;
  role: Role;
  text: string;
}

// Invented. Written from what the product really does; no names of real people or companies,
// no ratings, no numbers.
const EXAMPLES: Example[] = [
  { name: "Nisha", role: "candidate", text: "Last time I applied somewhere I heard nothing for three weeks. Here I opened the page and it said Screening. That was all I needed." },
  { name: "Kabir", role: "candidate", text: "I got another offer halfway through, so I withdrew from this one. One click, and the recruiter was told. Beats writing that awkward mail." },
  { name: "Anaya", role: "recruiter", text: "I had three roles in one sheet and kept scrolling past the wrong rows. Now every job has its own board and I just open the one I need." },
  { name: "Rohan", role: "recruiter", text: "I sort by the match score to pick who to read first, and that's all I use it for. It doesn't move anyone on its own. I'm glad about that." },
  { name: "Isha", role: "admin", text: "Two recruiters wanted to join, and I approved both from one list. Closing a job still waits for me, so nothing disappears without me knowing." },
  { name: "Veer", role: "admin", text: "A candidate asked why her status had changed. I opened the audit log, found who moved it and when. Took about a minute." },
  { name: "Mira", role: "super", text: "Every new company comes to me first. I check the website and the details before I let it in. I can't open their candidates, only the company side." },
  { name: "Tanvi", role: "super", text: "A company changed its name last week and it had to come to me first. Same with the industry list. It's dull work, which is the point." },
];

export default function StoriesPage() {
  usePageMeta(
    "User stories — HireLens",
    "Follow one hire from a company's review to the day the job closes, and see what the candidate, recruiter, company admin and super-admin each get to do."
  );

  const listRef = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: listRef, offset: ["start 0.6", "end 0.6"] });
  const apply = (v: number) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    listRef.current?.style.setProperty("--st", v.toFixed(3));
  };
  useLayoutEffect(() => apply(scrollYProgress.get()));
  useMotionValueEvent(scrollYProgress, "change", apply);

  return (
    <>
      <h1 className="mk-title">One hire, told by the people in it.</h1>
      <p className="mk-intro">
        Follow a single hire from the day a company is reviewed to the day its job closes, and see what each person
        involved gets to do on the way.
      </p>

      <ol ref={listRef} className="st-line" aria-label="One hire, step by step">
        <span className="st-rail" aria-hidden>
          <i className="st-beam" />
        </span>
        {STEPS.map((step, i) => (
          <li key={step.title} className="st-step" data-role={step.role} style={{ "--i": i } as CSSProperties}>
            <span className="st-dot" aria-hidden />
            <div className="st-card">
              <p className="st-role">{ROLE_LABEL[step.role]}</p>
              <h2 className="st-title">{step.title}</h2>
              <p className="st-text">{step.text}</p>
              {step.shot ? (
                <img
                  className="st-shot"
                  src={`/photoes/stories/${step.shot.src}.webp`}
                  alt={step.shot.alt}
                  width={900}
                  height={440}
                  loading="lazy"
                />
              ) : (
                <div className="st-shot lp-ui" aria-hidden>
                  {step.screen}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>

      <section className="mk-rule st-examples" aria-labelledby="st-examples-title">
        <h2 id="st-examples-title">Example stories</h2>
        <p className="mk-intro st-note">
          Illustrative. These are examples written from how HireLens works, not quotes from real customers.
        </p>
        <div className="st-wall">
          {EXAMPLES.map((ex) => (
            <figure key={ex.name} className="st-quote" data-role={ex.role}>
              <span className="st-tag">Example story</span>
              <blockquote>{ex.text}</blockquote>
              <figcaption>
                <b>{ex.name}</b>
                <span>{ROLE_LABEL[ex.role]}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="mk-rule">
        <h2>Your side of the hire is one signup away.</h2>
        <div className="mk-actions">
          <SiteLink to="/signup" className="lp-btn lp-btn--go">
            Get started
          </SiteLink>
          <SiteLink to="/jobs" className="lp-btn">
            Browse jobs
          </SiteLink>
        </div>
      </section>
    </>
  );
}
