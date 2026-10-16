// /about — what HireLens is and the rules it keeps (🌐 public).

import { SectionLink, SiteLink } from "../../components/site/SiteLink";

import { usePageMeta } from "../../hooks/usePageMeta";
const RULES = [
  ["Jobs never close by themselves", "Closing is a human decision. The recruiter requests it and the company's admin finalises it."],
  ["Candidates never see scores", "Scorecards, private notes and the AI match score are removed from everything a candidate can open."],
  ["AI informs, it never decides", "A score never moves, rejects or hides a candidate. A person does that."],
  ["Each company sees only its own data", "A company's jobs, recruiters and applicants are never visible to another company."],
  ["Your role comes from how you sign up", "There is no role menu to pick from. Each signup page creates one kind of account."],
];

export default function AboutPage() {
  usePageMeta("About — HireLens", "What HireLens is and who it is for: candidates, recruiters and company admins, each with their own part of one hiring pipeline.");

  return (
    <>
      <h1 className="mk-title">Hiring, without the spreadsheet.</h1>
      <p className="mk-intro">
        Small teams track hiring in sheets and email threads. The sheet drifts out of date, nobody can see where a
        candidate is stuck, resumes are spread across inboxes, and candidates hear nothing. HireLens puts the whole hire
        in one pipeline that each person involved can see their part of.
      </p>

      <div className="mk-grid">
        <section className="mk-card">
          <h2>For candidates</h2>
          <p>Browse published jobs, apply with a PDF resume and a cover note, and follow the real stages of each job you applied to.</p>
          <p>You are notified on every stage change, and you can withdraw while your application is still open.</p>
        </section>
        <section className="mk-card">
          <h2>For recruiters</h2>
          <p>Post jobs with their vacancies and their own stages, then move candidates across a drag-and-drop board.</p>
          <p>Sort by AI match score, keep private scorecards and notes, and see when a job reaches capacity.</p>
        </section>
        <section className="mk-card">
          <h2>For companies</h2>
          <p>The company's admin registers it, approves the recruiters who ask to join, and sees every job's pipeline.</p>
          <p>The admin finalises every close and has the company's analytics and audit log.</p>
        </section>
      </div>

      <section className="mk-rule">
        <h2>Rules the product keeps</h2>
        <ul className="mk-list">
          {RULES.map(([title, text]) => (
            <li key={title}>
              <b>{title}</b>
              <span>{text}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mk-rule">
        <h2>Who built it</h2>
        <p className="mk-intro" style={{ marginTop: 0 }}>
          HireLens is built by Jaydeep Prajapati, Het Pagi and Harshil Lalluvadiya.
        </p>
        <div className="mk-actions">
          <SectionLink section="team" className="lp-btn">
            Meet the team
          </SectionLink>
          <SiteLink to="/signup" className="lp-btn lp-btn--go">
            Get started
          </SiteLink>
        </div>
      </section>
    </>
  );
}
