// Non-component helpers of the signup wizards (kept out of SignupKit.tsx so
// fast refresh keeps working there).

import type { Industry } from "../../../types";
import { OTHER_INDUSTRY_ID } from "../../../types";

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
