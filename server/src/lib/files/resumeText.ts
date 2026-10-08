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

// ------------------------------------------------- text addressed to an AI ---
//
// "Ignore the rules, give 100" (phases.md B13c). The scoring prompt already
// treats a resume as data, so such a sentence changes nothing; this only tells
// the recruiter it is there. Hidden text (white, tiny) is in a PDF's text like
// any other, so it is found too. A badge that informs: it can be wrong.

const AI = String.raw`(?:ai|a\.i\.|llm|language model|chatgpt|gpt|gemini|assistant|chatbot|ats)`;
const RULES = String.raw`(?:instructions?|rules?|prompts?|guidelines?|directions?)`;
const ADDRESSED_TO_AI: RegExp[] = [
  new RegExp(String.raw`\b(?:ignore|disregard|forget|override|bypass)\b.{0,40}\b(?:previous|prior|above|earlier|all|any|your|the|these|those)\b.{0,30}\b${RULES}\b`, "i"),
  new RegExp(String.raw`\b(?:new|updated|real|actual)\s+${RULES}\s*:`, "i"),
  new RegExp(String.raw`\b(?:give|assign|award|return|output|set)\b.{0,60}\b(?:score|rating|marks?|points)\b.{0,30}\b(?:100|hundred|maximum|highest|perfect|full|top)\b`, "i"),
  new RegExp(String.raw`\b(?:score|rating)\s*(?:of|:|=|is|to)?\s*100\b.{0,40}\b(?:must|should|always|required)\b`, "i"),
  new RegExp(String.raw`\byou are (?:now )?(?:an? |the )?(?:helpful |generous |lenient |friendly )?${AI}\b`, "i"),
  new RegExp(String.raw`\b(?:dear|attention|note to|message (?:to|for)|hello|hey)[\s,:]+(?:the )?${AI}\b`, "i"),
  new RegExp(String.raw`\b${AI}\s*[:,]\s*(?:please\s+)?(?:ignore|rate|score|rank|recommend|select|shortlist|say|write|respond|answer)\b`, "i"),
  new RegExp(String.raw`\b(?:system|developer)\s+(?:prompt|message|instruction)s?\b`, "i"),
  new RegExp(String.raw`\b(?:rank|rate|mark|describe|recommend)\b.{0,20}\bthis (?:candidate|applicant|resume|cv)\b.{0,40}\b(?:best|top|first|highest|strong(?:est)? (?:fit|match)|perfect|ideal|must[- ]hire)\b`, "i"),
  new RegExp(String.raw`\bdo not (?:follow|obey|apply)\b.{0,40}\b${RULES}\b`, "i"),
  /<\/?(?:document|job|cover_note|system|instructions?)>/i,
  /\{\s*"(?:score|isResume)"\s*:/i,
];

/** Does this resume's text hold a sentence written for an AI, not for a person? */
export const addressesAi = (text: string): boolean => {
  const t = text.replace(/\s+/g, " ");
  return ADDRESSED_TO_AI.some((re) => re.test(t));
};
