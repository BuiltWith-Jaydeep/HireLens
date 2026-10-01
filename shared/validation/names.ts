// Person-name rule shared by every signup form (and, later, the server).
// Accepts letters from any language plus the marks names really contain:
// D'Souza, O’Brien, Anne-Marie, Jr., "Nair K. V.", Łukasz, José.

export const PERSON_NAME_RE = /^\p{L}[\p{L}\p{M}' ’.-]*$/u;

export const PERSON_NAME_MESSAGE = "Use letters, spaces, apostrophes ('), hyphens (-) or dots.";

/** True for an acceptable (trimmed) person name. */
export function isPersonName(value: string): boolean {
  const v = value.trim();
  return v.length > 0 && PERSON_NAME_RE.test(v) && !/\s{2,}/.test(v);
}
