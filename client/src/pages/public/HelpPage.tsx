// /help — plain answers about how HireLens works (🌐 public).

import { SiteLink } from "../../components/site/SiteLink";

import { usePageMeta } from "../../hooks/usePageMeta";
const GROUPS: Array<{ title: string; items: Array<[string, string]> }> = [
  {
    title: "Getting an account",
    items: [
      [
        "Which signup page do I use?",
        "There are three: candidate, recruiter and company. Your role comes from the page you sign up on, and there is no menu to change it later, so pick the one that matches what you do.",
      ],
      [
        "Why do I have to confirm my email?",
        "Every account confirms its email address with a 6-digit code before it can sign in. One email address can hold only one HireLens account.",
      ],
      [
        "I am a recruiter. Why can't I sign in yet?",
        "Recruiters join an existing company. Your signup is matched to your company, and that company's admin approves you. If your company is not on HireLens yet, its owner registers it first.",
      ],
      [
        "How does a company get on HireLens?",
        "The company's owner registers it on the company signup page. HireLens reviews each new company before it goes live.",
      ],
    ],
  },
  {
    title: "Applying to a job",
    items: [
      [
        "What do I need to apply?",
        "A candidate account, your resume as a PDF of up to 5 MB, and a cover note.",
      ],
      [
        "How do I know where my application is?",
        "Your application shows the real stages of that job and the one you are in. You get a notification every time you move.",
      ],
      [
        "Can I see my score?",
        "No. Recruiter scorecards, private notes and the AI match score are never shown to candidates. Your profile does show a general AI score for your resume, with tips to improve it.",
      ],
      [
        "Can I take my application back?",
        "Yes. You can withdraw while your application is in an open stage.",
      ],
    ],
  },
  {
    title: "Running a job",
    items: [
      [
        "Who can post a job?",
        "Recruiters of an approved company. Each job has its number of vacancies and its own pipeline of stages.",
      ],
      [
        "What does the AI score do?",
        "It gives each application a match score you can filter and sort by. It informs you; it never moves, rejects or hides a candidate. A person makes every decision.",
      ],
      [
        "Who closes a job?",
        "A job never closes by itself. The recruiter requests the close and the company's admin finalises it. Applicants still in an open stage are then told, with a reason.",
      ],
      [
        "What happens when a job is full?",
        "The job shows that capacity is reached and you are told once. It stays open until a person closes it.",
      ],
    ],
  },
];

export default function HelpPage() {
  usePageMeta("Help — HireLens", "Answers for candidates, recruiters and company admins on HireLens: signing up, applying, pipelines, exams, AI scores and accounts.");

  return (
    <>
      <h1 className="mk-title">Help.</h1>
      <p className="mk-intro">Short answers about accounts, applying and running a job.</p>

      <div className="mk-faq">
        {GROUPS.map((group) => (
          <section key={group.title}>
            <h2 className="mk-faq-group">{group.title}</h2>
            {group.items.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </section>
        ))}
      </div>

      <section className="mk-rule">
        <h2>Still stuck?</h2>
        <div className="mk-actions">
          <SiteLink to="/contact" className="lp-btn lp-btn--go">
            Contact us
          </SiteLink>
        </div>
      </section>
    </>
  );
}
