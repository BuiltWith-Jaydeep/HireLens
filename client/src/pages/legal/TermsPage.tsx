// /terms — Terms of Use (🌐 public). Plain language; governed by Indian law.
// The contact address comes from config (VITE_SUPPORT_EMAIL).

import { Link } from "react-router-dom";
import { LegalDocument, type LegalSection } from "../../features/legal/LegalDocument";
import { supportEmail } from "../../lib/config";

import { usePageMeta } from "../../hooks/usePageMeta";
export const TERMS_UPDATED = "8 October 2026";

export default function TermsPage() {
  usePageMeta("Terms of Use — HireLens", "The terms of use for HireLens: accounts, the responsibilities of companies and recruiters, and acceptable use of the platform.");
  const email = supportEmail();

  const sections: LegalSection[] = [
    {
      id: "about",
      title: "About HireLens",
      body: (
        <p>
          HireLens is an online hiring platform. Companies of any kind — a clothing startup, a cafe, a clinic, an IT firm —
          post jobs and run their hiring pipeline on it, and job seekers ("candidates") apply to those jobs. HireLens provides
          the software; each company makes its own hiring decisions.
        </p>
      ),
    },
    {
      id: "accounts",
      title: "Who can use HireLens, and your account",
      body: (
        <>
          <ul>
            <li>You must be at least 18 years old.</li>
            <li>One email address can hold only one HireLens account, whatever its role.</li>
            <li>Every account must confirm its email address with a one-time code before it can be used.</li>
            <li>Keep your password private. You are responsible for what happens under your account; tell us at once if you think someone else is using it.</li>
            <li>Give true, current information and keep it up to date.</li>
          </ul>
        </>
      ),
    },
    {
      id: "roles",
      title: "Candidates, recruiters and company admins",
      body: (
        <>
          <p>
            <strong>Candidates</strong> sign up themselves and can browse and apply to jobs.
          </p>
          <p>
            <strong>Company admins</strong> are the CEO, owner or founder of a company. A company is registered by its admin
            and goes live only after HireLens reviews it. Each company has exactly one admin, who manages the company's
            profile and its recruiters.
          </p>
          <p>
            <strong>Recruiters</strong> hire for one company. They either ask to join a company that is already on HireLens —
            and the company's admin approves or rejects the request — or are added directly by that admin.
          </p>
          <p>
            By registering a company or asking to join one, you confirm that you are genuinely authorised to act for that
            company. <strong>Pretending to be another person or company is prohibited</strong>; HireLens may refuse, disable or
            remove any such account and keep a record of what happened.
          </p>
        </>
      ),
    },
    {
      id: "jobs",
      title: "Job postings",
      body: (
        <ul>
          <li>Post only real, currently open jobs for your own company.</li>
          <li>Never ask a candidate for money — no registration, training, "security deposit" or interview fees.</li>
          <li>Do not post content that is false, misleading, unlawful, or discriminates on grounds such as religion, caste, sex, disability or place of birth.</li>
          <li>Use the details candidates share only to consider them for the job they applied to.</li>
        </ul>
      ),
    },
    {
      id: "candidates",
      title: "Applying to jobs",
      body: (
        <ul>
          <li>Your application — your profile, resume and cover note — is shared with the company you apply to.</li>
          <li>You can withdraw an application, or decline an offer, from your dashboard. The record stays so everyone has the same history.</li>
          <li>Hiring decisions belong to the company. HireLens doesn't guarantee an interview or a job.</li>
        </ul>
      ),
    },
    {
      id: "ai",
      title: "AI scores and exam results",
      body: (
        <p>
          HireLens can score a resume with AI and import exam results. These only <strong>inform</strong> people: an AI score
          or an imported result never moves, rejects or hides a candidate by itself. Scores can be wrong — recruiters are
          expected to use their own judgement. To produce a score, the contents of a resume (and, when you apply, the job's
          text and your cover note) are sent to an AI provider — Google Gemini, or Groq when Gemini is unavailable. For the
          match with a job, your name, email addresses, phone numbers and links are taken out first; a scanned resume
          can't be cleaned this way and is sent as the file. The AI also reads the job title and skills from your resume
          and offers them on your profile. A resume that contains text addressed to an AI is marked for the recruiter. The
          same text is also sent to Google Gemini once so that recruiters can search applications by meaning and so that
          open roles can be suggested to you; a suggestion never carries a score. An exam result sheet a recruiter
          imports as a scanned PDF is read by Google Gemini too (names, emails and marks as written on it). By
          uploading a resume you agree to this. These providers may keep and use what they receive to improve their
          services, as their own terms allow.
        </p>
      ),
    },
    {
      id: "content",
      title: "Your content",
      body: (
        <p>
          You keep ownership of what you upload (resumes, logos, job descriptions). You allow HireLens to store, process and
          show it as needed to run the service — for example, showing your job on the job board or your resume to the company
          you applied to. Don't upload anything you don't have the right to share.
        </p>
      ),
    },
    {
      id: "conduct",
      title: "What you must not do",
      body: (
        <ul>
          <li>Break the law, or help anyone else do so.</li>
          <li>Try to reach data or pages your role isn't allowed to see, or get around security checks.</li>
          <li>Scrape, copy or resell data from HireLens, or send spam through it.</li>
          <li>Upload malware or anything meant to harm the service or its users.</li>
        </ul>
      ),
    },
    {
      id: "suspension",
      title: "Suspension and closing accounts",
      body: (
        <p>
          HireLens may suspend or disable an account or a whole company that breaks these terms, puts others at risk, or is
          under investigation for impersonation or fraud. A company's admin can disable its own recruiters. You can ask us to
          close your account at any time by writing to {email}.
        </p>
      ),
    },
    {
      id: "liability",
      title: "Disclaimers and liability",
      body: (
        <p>
          HireLens is provided "as is". We work to keep it available and correct but can't promise it will always be
          uninterrupted or error-free. To the extent the law allows, HireLens is not liable for hiring decisions made by
          companies, for the content users post, or for indirect losses arising from use of the service.
        </p>
      ),
    },
    {
      id: "changes",
      title: "Changes to these terms",
      body: <p>We may update these terms. The date at the top shows the latest version; important changes will be announced in the app.</p>,
    },
    {
      id: "law",
      title: "Governing law and contact",
      body: (
        <p>
          These terms are governed by the laws of India, and the courts of India have jurisdiction. Questions? Write to{" "}
          <a href={`mailto:${email}`} className="font-medium text-[var(--role)]">
            {email}
          </a>
          . How we handle personal data is explained in our{" "}
          <Link to="/privacy" className="font-medium text-[var(--role)]">
            Privacy Policy
          </Link>
          .
        </p>
      ),
    },
  ];

  return (
    <LegalDocument
      title="Terms of Use"
      updated={TERMS_UPDATED}
      intro={<p>These terms apply to everyone who uses HireLens. By creating an account you agree to them.</p>}
      sections={sections}
    />
  );
}
