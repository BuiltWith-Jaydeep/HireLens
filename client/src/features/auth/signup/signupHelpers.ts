// Non-component helpers of the signup wizards (kept out of SignupKit.tsx so
// fast refresh keeps working there).

import type { ExperienceLevel, Industry, WorkPreference } from "@shared/types";
import { EXPERIENCE_LEVELS, OTHER_INDUSTRY_ID, WORK_PREFERENCES } from "@shared/types";

/** The password rules every wizard shows live (rules.md Rule 7.5); the API
 *  enforces the same rules (lib/api/auth.ts passwordProblem). */
export const passwordRequirements = [
  { label: "8+ char", test: (value: string) => value.length >= 8 },
  { label: "at least 1 num", test: (value: string) => /[0-9]/.test(value) },
  { label: "at least 1 symbol", test: (value: string) => /[^A-Za-z0-9]/.test(value) },
];

/** The industry dropdown (rows from the Industry table) + "Other (type it)". */
export function industryOptions(industries: Industry[] | undefined) {
  return [
    ...(industries ?? []).map((i) => ({ value: i.id, label: i.name })),
    { value: OTHER_INDUSTRY_ID, label: "Other (type it)" },
  ];
}

/**
 * Rules 7.1 / 15: Continue and Register are never greyed out. When one is
 * pressed with something missing, the errors appear next to their fields and
 * this takes the person to the first one (scroll + focus), so nobody has to
 * hunt for it. Pass it as the second argument of react-hook-form's
 * handleSubmit — it reads the form from the submit event.
 */
export function jumpToFirstError(_errors?: unknown, event?: { target?: unknown }) {
  const form = event?.target instanceof HTMLElement ? event.target : null;
  // The errors are drawn after this failed validation: look one frame later.
  window.requestAnimationFrame(() => {
    const message = form?.querySelector<HTMLElement>("[data-field-error]");
    if (!message) return;
    const field = message
      .closest("label, div")
      ?.querySelector<HTMLElement>("input:not([type=hidden]):not([type=file]), select, [role=combobox], textarea");
    (field ?? message).scrollIntoView?.({ block: "center", behavior: "smooth" });
    field?.focus({ preventScroll: true });
  });
}

/** The candidate wizard's other details as the API takes them (B19, D4): the
 *  wizard holds the choices by their labels and the salary as typed digits. */
export function wizardDetails(form: {
  fatherName?: string | undefined;
  experienceLabel?: string | undefined;
  preferredLocation?: string | undefined;
  expectedSalary?: string | undefined;
  workPreferenceLabel?: string | undefined;
}): {
  fatherName: string | null;
  experienceLevel: ExperienceLevel | null;
  preferredLocation: string | null;
  expectedSalary: number | null;
  workPreference: WorkPreference | null;
} {
  return {
    fatherName: form.fatherName?.trim() || null,
    experienceLevel: EXPERIENCE_LEVELS.find((l) => l.label === form.experienceLabel)?.value ?? null,
    preferredLocation: form.preferredLocation?.trim() || null,
    expectedSalary: form.expectedSalary ? Number(form.expectedSalary) : null,
    workPreference: WORK_PREFERENCES.find((w) => w.label === form.workPreferenceLabel)?.value ?? null,
  };
}
