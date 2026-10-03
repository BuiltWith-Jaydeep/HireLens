// "Does this text read like a resume?" — rules only, no AI (phases.md B6).
//
// A doubt is a WARNING, never a refusal (owner decision 2026-10-03): the
// candidate may upload anyway and the file carries a badge. From B13 Gemini
// gives the final answer and a non-resume is thrown away.
//
// A resume has (1) a way to reach one person and (2) the usual sections. Other
// documents give themselves away with their own vocabulary.
import type { ResumeWarning } from "@shared/validation/upload.js";

const SECTIONS: Record<string, RegExp> = {
  experience: /\b(work experience|professional experience|experience|employment history|work history|internships?)\b/i,
  education: /\b(education|academic background|qualifications?|b\.?tech|b\.?sc|b\.?com|bca|mca|mba|bachelor|master|university|college)\b/i,
  skills: /\b(skills|competencies|technologies|tech stack|expertise)\b/i,
  projects: /\bprojects?\b/i,
  summary: /\b(summary|objective|profile|about me)\b/i,
  extras: /\b(certifications?|achievements|languages|references|publications|curriculum vitae|resume)\b/i,
};
const CORE = ["experience", "education", "skills"];

/** Vocabulary of documents that are not resumes. */
const OTHER_DOCUMENTS = [
  /\b(tax invoice|invoice no|gstin|grand total)\b/i,
  /\b(statement of account|opening balance|closing balance|ifsc)\b/i,
  /\b(certificate of (completion|participation)|this is to certify)\b/i,
  /\b(we are hiring|how to apply|what we offer|about the role)\b/i,
  /\b(offer of employment|pleased to offer|date of joining)\b/i,
  /\b(dear (hiring manager|sir|madam)|yours (sincerely|faithfully))\b/i,
  /\b(abstract|result sheet|maximum marks)\b/i,
];

/** Fewer characters than this can't be a resume. */
export const MIN_RESUME_CHARS = 80;
/** Under this, the page has no real text layer (a scan, or blank). */
export const MIN_TEXT_CHARS = 20;

export interface ResumeSignals {
  chars: number;
  emails: number;
  phone: boolean;
  sections: string[];
  /** Share of letters that are A–Z: low = mostly another script. */
  latin: number;
}

export function resumeSignals(text: string): ResumeSignals & { otherDocument: number; repetitive: boolean } {
  const t = text.replace(/\s+/g, " ").trim();
  const words = t.toLowerCase().match(/[\p{L}\p{N}+#.@-]+/gu) ?? [];
  const emails = new Set((t.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) ?? []).map((e) => e.toLowerCase()));
  const letters = t.match(/\p{L}/gu) ?? [];
  return {
    chars: t.length,
    emails: emails.size,
    phone: /(\+?\d[\d\s-]{8,13}\d)/.test(t),
    sections: Object.entries(SECTIONS).filter(([, re]) => re.test(t)).map(([name]) => name),
    latin: letters.length ? letters.filter((c) => /[A-Za-z]/.test(c)).length / letters.length : 1,
    otherDocument: OTHER_DOCUMENTS.filter((re) => re.test(t)).length,
    repetitive: words.length > 40 && new Set(words).size / words.length < 0.15,
  };
}

/** The doubt about this text, or null when it reads like one person's resume. */
export function resumeWarningFor(text: string): ResumeWarning | null {
  const s = resumeSignals(text);
  const core = s.sections.filter((name) => CORE.includes(name)).length;
  // A resume lists its owner's address, sometimes a referee's — not three people's.
  if (s.emails > 2 && core >= 2 && s.otherDocument === 0) return "several-people";

  // Mostly another script (Hindi, Gujarati…): the English heading words can't
  // be expected — contact details and enough text are (owner decision).
  const foreign = s.latin < 0.5;
  const doubtful =
    s.chars < MIN_RESUME_CHARS ||
    (s.emails === 0 && !s.phone) ||
    s.emails > 2 ||
    (!foreign && core < 2 && s.sections.length < 3) ||
    (s.otherDocument >= 1 && (core < 3 || !s.phone)) ||
    s.otherDocument >= 2 ||
    s.repetitive;
  return doubtful ? "not-resume" : null;
}
