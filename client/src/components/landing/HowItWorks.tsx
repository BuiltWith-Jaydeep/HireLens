import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useInView, useScroll, useTransform } from "framer-motion";

interface Step {
  title: string;
  before: string;
  now: string;
  screen: ReactNode;
}

/* Small coded copies of the real screens (the app's light glass look). CSS only;
   their motion runs while the step is on screen. */

function PostJobScreen() {
  return (
    <>
      <p className="lp-ui-label">New job</p>
      <div className="lp-ui-field"><span>Title</span><b>Frontend Intern</b></div>
      <div className="lp-ui-field"><span>Vacancies</span><b>2</b></div>
      <div className="lp-ui-field">
        <span>Stages</span>
        <span className="lp-ui-chips"><i>Applied</i><i>Screening</i><i>Interview</i><i>Offer</i></span>
      </div>
      <div className="lp-ui-row lp-ui-row--end">
        <span className="lp-ui-pill lp-ui-pill--ok lp-ui-pop">Published</span>
        <span className="lp-ui-button">Publish job</span>
      </div>
    </>
  );
}

function BoardScreen() {
  return (
    <div className="lp-ui-board">
      <div><p className="lp-ui-label">Applied</p><span className="lp-ui-card">Riya S.</span><span className="lp-ui-card lp-ui-card--move">Arjun M.</span></div>
      <div><p className="lp-ui-label">Interview</p><span className="lp-ui-card">Meera K.</span><span className="lp-ui-slot" /></div>
      <div><p className="lp-ui-label">Offer</p><span className="lp-ui-card">Dev P.</span></div>
    </div>
  );
}

function ScoreScreen() {
  return (
    <>
      <div className="lp-ui-row">
        <b>Meera K.</b>
        <span className="lp-ui-pill lp-ui-pill--ai">AI match 82</span>
      </div>
      <p className="lp-ui-label">Your scorecard</p>
      <div className="lp-ui-meter"><span className="lp-ui-fill" style={{ width: "80%" }} /></div>
      <div className="lp-ui-row"><span>8 / 10</span><span>Private to recruiters</span></div>
      <p className="lp-ui-note">Strong portfolio. Ask about testing in the interview.</p>
    </>
  );
}

function ResumeScreen() {
  return (
    <>
      <p className="lp-ui-label">Application</p>
      <div className="lp-ui-file">
        <span className="lp-ui-doc">PDF</span>
        <span><b>arjun-mehta-resume.pdf</b><small>1.2 MB, 2 pages</small></span>
        <span className="lp-ui-button">Open</span>
      </div>
      <p className="lp-ui-note">"I built the booking flow for a clinic app and would love to do the same here."</p>
      <p className="lp-ui-hint">PDF, up to 5 MB</p>
    </>
  );
}

function CapacityScreen() {
  return (
    <>
      <div className="lp-ui-job">
        <div className="lp-ui-row"><b>QA Engineer</b><span className="lp-ui-pill lp-ui-pill--warn">Capacity reached</span></div>
        <div className="lp-ui-meter"><span className="lp-ui-fill lp-ui-fill--warn" style={{ width: "100%" }} /></div>
        <small>3 of 3 vacancies</small>
      </div>
      <div className="lp-ui-job">
        <div className="lp-ui-row"><b>Senior React Engineer</b><span className="lp-ui-pill lp-ui-pill--ok">1 to go</span></div>
        <div className="lp-ui-meter"><span className="lp-ui-fill" style={{ width: "80%" }} /></div>
        <small>4 of 5 vacancies</small>
      </div>
    </>
  );
}

function CloseScreen() {
  return (
    <ol className="lp-ui-steps">
      <li><b>Recruiter requests the close</b><small>The job stays open until it is approved.</small></li>
      <li><b>Company admin finalises it</b><small>Chooses who is kept if there are more hires than vacancies.</small></li>
      <li><b>Everyone still waiting is told</b><small>With a reason, as a notification.</small></li>
    </ol>
  );
}

const STEPS: Step[] = [
  {
    title: "Post the job",
    before: "A new tab in the sheet and a message asking the team to look at it.",
    now: "One form: the title, the vacancies and the stages this job needs. Publish it and it is on the job board.",
    screen: <PostJobScreen />,
  },
  {
    title: "Move candidates",
    before: "Retyping a status cell and hoping everyone has the latest copy.",
    now: "Drag a card from Applied to Interview. The board updates for the team and the candidate gets a notification.",
    screen: <BoardScreen />,
  },
  {
    title: "Score them",
    before: "Interview feedback scattered through chat messages.",
    now: "An AI match score to sort by, and your own private scorecard and notes on the card. The score informs you; it never moves or rejects anyone, and candidates never see it.",
    screen: <ScoreScreen />,
  },
  {
    title: "Read the resume",
    before: "Searching three inboxes for the right attachment.",
    now: "Candidates upload their PDF once. It opens from their card, next to their cover note.",
    screen: <ResumeScreen />,
  },
  {
    title: "Watch capacity",
    before: "Counting rows to work out whether the role is filled.",
    now: "Every job shows how many vacancies are filled, and tells you once when it reaches capacity.",
    screen: <CapacityScreen />,
  },
  {
    title: "Close the job",
    before: "Someone deletes the tab. The applicants never hear back.",
    now: "A job never closes by itself. The recruiter asks, the company's admin finalises, and every applicant still waiting is told.",
    screen: <CloseScreen />,
  },
];

function TimelineStep({ step }: { step: Step }) {
  const ref = useRef<HTMLDivElement>(null);
  const live = useInView(ref, { margin: "-20% 0px -20% 0px" });
  return (
    <div className="lp-tl-step">
      <div className="lp-tl-sticky">
        <span className="lp-tl-dot" aria-hidden />
        <h3 className="lp-tl-title">{step.title}</h3>
      </div>
      <div className="lp-tl-body">
        <p className="lp-tl-before"><span>Before</span>{step.before}</p>
        <p className="lp-tl-now">{step.now}</p>
        <div ref={ref} className="lp-ui" data-live={live}>
          {step.screen}
        </div>
      </div>
    </div>
  );
}

/** "The old way → with HireLens": sticky step titles and a beam that follows the scroll. */
export default function HowItWorks() {
  const listRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { scrollYProgress } = useScroll({ target: listRef, offset: ["start 30%", "end 60%"] });
  const beam = useTransform(scrollYProgress, [0, 1], [0, height]);
  const beamOpacity = useTransform(scrollYProgress, [0, 0.05], [0, 1]);

  return (
    <section id="how-it-works" className="lp-section lp-tl">
      <header className="lp-head">
        <h2 className="lp-h2">From the spreadsheet to one pipeline.</h2>
        <p className="lp-lead">Six moments in a hire, the way they go today and the way they go in HireLens.</p>
      </header>
      <div ref={listRef} className="lp-tl-list">
        {STEPS.map((step) => (
          <TimelineStep key={step.title} step={step} />
        ))}
        <div className="lp-tl-rail" style={{ height }} aria-hidden>
          <motion.div className="lp-tl-beam" style={{ height: beam, opacity: beamOpacity }} />
        </div>
      </div>
    </section>
  );
}
