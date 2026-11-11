// /privacy — Privacy Policy (🌐 public). Written for India's Digital Personal
// Data Protection Act, 2023 (DPDP). The contact address comes from config
// (VITE_SUPPORT_EMAIL). Keep the "where data is stored" section in step with
// docs/architecture.md §1 whenever a service changes.

import { Link } from "react-router-dom";
import { LegalDocument, type LegalSection } from "../../features/legal/LegalDocument";
import { supportEmail } from "../../lib/config";

import { usePageMeta } from "../../hooks/usePageMeta";
export const PRIVACY_UPDATED = "11 November 2026";

export default function PrivacyPage() {
  usePageMeta("Privacy Policy — HireLens", "How HireLens handles your data: what is stored, who can see it, and how resumes are scored with AI.");
  const email = supportEmail();

  const sections: LegalSection[] = [
    {
      id: "who",
      title: "Who is responsible",
      body: (
        <p>
          HireLens runs the platform and decides how account and platform data is handled. Each company on HireLens decides
          what it does with the applications it receives — for those decisions the company is responsible, and HireLens
          processes the data on its behalf.
        </p>
      ),
    },
    {
      id: "collect",
      title: "What we collect",
      body: (
        <>
          <p>
            <strong>Everyone:</strong> name, email, mobile number, password (stored only as a one-way hash), and a record of
            when you verified your email.
          </p>
          <p>
            <strong>Candidates:</strong> location, skills, job title, links you add (LinkedIn, portfolio), your resume and its
            AI score, and your applications with their history.
          </p>
          <p>
            <strong>Company admins and recruiters:</strong> designation, LinkedIn link, and the company details you enter
            (name, website, industry, size, city, logo, description).
          </p>
          <p>
            <strong>Messages you send us:</strong> if you use the contact form, your name, email, topic and message. We use
            them only to reply to you.
          </p>
          <p>
            <strong>Records we keep for safety:</strong> an audit log of important actions (who approved whom, account changes)
            and the emails the platform sent. The audit log never contains resumes, scores or recruiter notes.
          </p>
        </>
      ),
    },
    {
      id: "why",
      title: "Why we use it",
      body: (
        <ul>
          <li>To create and secure your account, including one-time email codes.</li>
          <li>To check that people who register a company, or join one, are who they say they are.</li>
          <li>To run hiring: show jobs, deliver applications to the right company, move them through its stages, and notify you.</li>
          <li>
            To score resumes with AI — the score only informs a person and never decides anything. For your own
            resume score, the full text of your resume (which includes your contact details) is sent to the AI provider;
            the same reading also picks out your job title and skills, which are offered to you on your profile and added
            only if you choose. For the match with a job you apply to, your name, email addresses, phone numbers and
            links are taken out of the text and of your cover note before they are sent. This can't be done for a scanned
            resume: a scan is sent as the file itself.
          </li>
          <li>
            To search by meaning — so a recruiter of a company you applied to can find your application by what your
            resume says, and so we can suggest open roles to you. For this, the text of your resume and the text of each
            job are sent once to Google Gemini, which answers a list of numbers that we store. A search someone types is
            sent the same way. The text read from your resume is also kept, so that a recruiter can find a word that is in
            it; it is deleted when the resume is. Suggested roles never show a score.
          </li>
          <li>
            To import exam results — a recruiter of a company you applied to may upload the result sheet of an exam you
            took there. A scanned sheet is read by Google Gemini (your name, email and marks as written on it). The
            uploaded file is deleted when the job closes; you are never shown another candidate's result.
          </li>
          <li>To prevent fraud and misuse, and to meet legal duties.</li>
        </ul>
      ),
    },
    {
      id: "consent",
      title: "Your consent",
      body: (
        <p>
          We process your data with your consent, which you give when you sign up and agree to this policy, and for the
          legitimate uses the DPDP Act allows (such as security and legal compliance). You can withdraw consent by closing your
          account; that stops future processing but doesn't undo what was lawfully done before.
        </p>
      ),
    },
    {
      id: "sharing",
      title: "Who sees your data",
      body: (
        <ul>
          <li>
            <strong>A company sees only its own applicants.</strong> When you apply, that company's recruiter and admin see your
            application. No other company does.
          </li>
          <li>Candidates never see recruiter notes, scores or AI match scores about them.</li>
          <li>HireLens platform administrators manage companies but do not browse companies' candidates or boards.</li>
          <li>Service providers that host and run HireLens (below) process data only on our instructions.</li>
          <li>We don't sell personal data.</li>
        </ul>
      ),
    },
    {
      id: "where",
      title: "Where data is stored",
      body: (
        <p>
          HireLens runs on Vercel (application, Singapore region), Neon (database, Singapore), Backblaze B2 (files such as
          resumes, EU Central), and Google Gemini with Groq as a backup (AI resume scoring; they may use what they receive to
          improve their services). Emails are sent through Gmail. Messages from the contact form are copied to a private Google
          Sheet that only the HireLens team can open. Some of these are outside
          India; we use them only for the purposes above.
        </p>
      ),
    },
    {
      id: "visits",
      title: "Visit statistics",
      body: (
        <p>
          We count visits and measure how fast pages load with Vercel Web Analytics and Speed Insights. They use no cookies and
          don't identify you; we remove query strings and link tokens from the page address before it is counted. We use the
          numbers only to keep HireLens working well.
        </p>
      ),
    },
    {
      id: "retention",
      title: "How long we keep it",
      body: (
        <ul>
          <li>A signup whose email is never verified is removed after 24 hours.</li>
          <li>A request that nobody reviews expires after 5 days.</li>
          <li>Applications stay as long as the account exists, so candidates and companies keep the same history.</li>
          <li>When you close your account we delete or anonymise your data, except what the law requires us to keep.</li>
        </ul>
      ),
    },
    {
      id: "rights",
      title: "Your rights",
      body: (
        <ul>
          <li>Ask what personal data we hold about you and how it's used.</li>
          <li>Correct or update it (most of it you can edit yourself in your profile).</li>
          <li>Ask us to erase it.</li>
          <li>Nominate someone to exercise these rights if you can't.</li>
          <li>Raise a grievance with us, and then with the Data Protection Board of India if you're not satisfied.</li>
        </ul>
      ),
    },
    {
      id: "security",
      title: "How we protect it",
      body: (
        <p>
          Passwords are hashed, sessions use secure cookies, files are stored privately and shared only through short-lived
          links, every request is checked against your role and company, and important actions are written to an audit log.
        </p>
      ),
    },
    {
      id: "children",
      title: "Children",
      body: <p>HireLens is for people aged 18 and over. We don't knowingly collect data from children.</p>,
    },
    {
      id: "contact",
      title: "Contact and grievances",
      body: (
        <p>
          For privacy questions, requests or complaints, write to{" "}
          <a href={`mailto:${email}`} className="font-medium text-[var(--role)]">
            {email}
          </a>
          . We aim to reply within 7 days. See also our{" "}
          <Link to="/terms" className="font-medium text-[var(--role)]">
            Terms of Use
          </Link>
          .
        </p>
      ),
    },
  ];

  return (
    <LegalDocument
      title="Privacy Policy"
      updated={PRIVACY_UPDATED}
      intro={
        <p>
          This policy explains what personal data HireLens collects, why, who can see it and the rights you have under
          India's Digital Personal Data Protection Act, 2023.
        </p>
      }
      sections={sections}
    />
  );
}
