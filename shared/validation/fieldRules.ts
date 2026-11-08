// What kind of characters each sort of free-text field may hold (BUG-011).
// Lengths and control characters stay with each schema; these only answer
// "does this look like a city / a job title / a label / an Indian mobile?".
//
//   place  — Pune, New Delhi, Navi Mumbai (Sector 15), St. John's
//   title  — Talent Partner, Level 2 Support, Sr. C++ Developer (Backend)
//   label  — skills, company and stage names: C#, .NET, 3M, 7-Eleven
//   mobile — 98765 43210, +91-98765-43210, 098765 43210 → "9876543210"

const LETTER = /\p{L}/u;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/** Letters (any language) required; digits allowed for sector / block numbers. */
const PLACE_RE = /^[\p{L}\p{M}\p{N} .,'’()&/-]+$/u;
/** Characters no title or headline needs (markup and code-like symbols). Headlines
 *  legitimately carry "·", "|", "–", "@" and "%" ("Frontend Developer · React", "100% Remote SDE"). */
const TITLE_BAD = /[<>{}[\]^`~=;"$*]/;

export const PLACE_MESSAGE = "Enter a place name in letters, like Pune or New Delhi.";
export const DESIGNATION_MESSAGE = "Enter a designation using letters (e.g. Talent Partner).";
export const JOB_TITLE_MESSAGE = "Enter a job title using letters (e.g. Frontend Developer).";
export const LABEL_MESSAGE = "Use at least one letter or number.";
export const INDUSTRY_MESSAGE = "Enter the industry in letters (e.g. Textiles).";
export const MOBILE_MESSAGE = "Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9.";

const tidy = (value: string) => value.trim();

/** True for "" too: emptiness is each schema's own rule. */
export function isPlace(value: string): boolean {
  const v = tidy(value);
  return v === "" || (LETTER.test(v) && PLACE_RE.test(v));
}

/** A designation, headline or job title: at least one letter, never just digits or symbols. */
export function isTitle(value: string): boolean {
  const v = tidy(value);
  return v === "" || (LETTER.test(v) && !TITLE_BAD.test(v));
}

/** A name of a thing (skill, company, stage, exam, category, template): not only symbols. */
export function isLabel(value: string): boolean {
  const v = tidy(value);
  return v === "" || LETTER_OR_DIGIT.test(v);
}

/** Has at least one letter (industry names). */
export function hasLetter(value: string): boolean {
  const v = tidy(value);
  return v === "" || LETTER.test(v);
}

/**
 * The 10-digit Indian mobile inside forgiving input (rules.md 7.6) — spaces,
 * dashes, brackets, a leading +91, 0091, 91 or 0 — or null when it isn't one. Every
 * form stores this same 10-digit form.
 */
export function indianMobile(raw: string): string | null {
  const v = raw.trim();
  if (!/^[\d\s()+-]+$/.test(v)) return null;
  let digits = v.replace(/\D/g, "");
  if (digits.length === 14 && digits.startsWith("0091")) digits = digits.slice(4);
  else if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** True for "" too (an optional mobile left empty). */
export function isMobileOrEmpty(raw: string): boolean {
  return raw.trim() === "" || indianMobile(raw) !== null;
}
