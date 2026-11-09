// Pure helpers of the night signup fields (kept out of NightWizard.tsx so fast refresh keeps working there).

import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import { reportInvalid, useFieldFixed } from "../../../lib/formUx";

/** What a field shows: its error, and whether it is right (touched, filled, no error). */
export function useFieldView<T extends FieldValues>(form: UseFormReturn<T>, name: Path<T>) {
  const state = form.getFieldState(name, form.formState);
  const value = form.watch(name);
  const fixed = useFieldFixed(name);
  const filled = typeof value === "string" ? value.trim() !== "" : Boolean(value);
  const error = state.error?.message as string | undefined;
  return { error, ok: (state.isTouched || fixed) && !error && filled, value };
}

export const PASSWORD_RULES = [
  { label: "8+ characters", need: "8 characters", test: (v: string) => v.length >= 8 },
  { label: "A number", need: "a number", test: (v: string) => /[0-9]/.test(v) },
  { label: "A symbol", need: "a symbol", test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

/** "Add 8 characters, a number and a symbol." — only what is still missing; "" when the password is fine. */
export function passwordMessage(value: string): string {
  if (!value) return "Choose a password.";
  const missing = PASSWORD_RULES.filter((r) => !r.test(value)).map((r) => r.need);
  if (missing.length === 0) return "";
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}`;
  return `Add ${list}.`;
}

/** A mobile as typed: digits only, "+91 98765-43210" is fine, never more than 10 (Rule 19). */
export function cleanMobile(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.length > 10 && (d.startsWith("91") || d.startsWith("0"))) d = d.slice(-10);
  return d.slice(0, 10);
}

/** A progress fraction 0..1: required fields that are filled and valid, over all required fields. */
export function fraction(parts: { total: number; done: number }[]): number {
  const total = parts.reduce((n, p) => n + p.total, 0);
  return total === 0 ? 0 : parts.reduce((n, p) => n + p.done, 0) / total;
}

/** For one step: how many of `required` have a value and no schema issue. */
export function stepProgress<T extends FieldValues>(
  values: T,
  required: (keyof T & string)[],
  issues: Set<string>
): { total: number; done: number } {
  const filled = (v: unknown) => (typeof v === "string" ? v.trim() !== "" : Boolean(v));
  return { total: required.length, done: required.filter((k) => filled(values[k]) && !issues.has(k)).length };
}

/** handleSubmit's second argument: the count toast + the jump (reportInvalid), and the first wrong field shakes. */
export function invalidWithShake(errors: Parameters<typeof reportInvalid>[0]) {
  reportInvalid(errors);
  window.setTimeout(() => {
    const field = document.querySelector<HTMLElement>(".hl-field.is-invalid");
    if (!field) return;
    field.classList.remove("is-shake");
    void field.offsetWidth;
    field.classList.add("is-shake");
    window.setTimeout(() => field.classList.remove("is-shake"), 500);
  }, 0);
}
