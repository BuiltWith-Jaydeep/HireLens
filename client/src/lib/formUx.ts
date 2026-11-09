// The form rules every form follows (rules.md Rule 7, BUG-001), in one place:
//
//   - an error appears when a person LEAVES a field or presses submit, never while they are
//     typing the first time (react-hook-form `mode: "onTouched"`, see FORM_MODE);
//   - a field that was wrong and is now right turns green at once ("fixed"): <FormUx> works it
//     out from the form's errors and hands it to the fields below by their `name`;
//   - submit never waits silently: reportInvalid() says how many fields need attention, names
//     the first and puts the cursor there (scrolled into view).

import { createContext, useContext } from "react";
import type { FieldErrors, FieldValues } from "react-hook-form";
import { toast } from "../stores/uiStore";

/** Pass to useForm: errors on leaving a field, then live (a fixed field re-checks as you type). */
export const FORM_MODE = { mode: "onTouched", reValidateMode: "onChange" } as const;

export const FixedContext = createContext<ReadonlySet<string>>(new Set());

/** True when the field called `name` had an error and is now valid. */
export function useFieldFixed(name: string | undefined): boolean {
  const set = useContext(FixedContext);
  return name ? set.has(name) : false;
}

/** "a", "a.b", "a.0.b" … for every leaf error. */
export function errorNames(errors: FieldErrors<FieldValues>, prefix = ""): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(errors ?? {})) {
    if (!value || key === "ref") continue;
    const path = prefix ? `${prefix}.${key}` : key;
    const v = value as Record<string, unknown>;
    if (typeof v.message === "string" || typeof v.type === "string") out.push(path);
    else out.push(...errorNames(v as FieldErrors<FieldValues>, path));
  }
  return out;
}

/** The visible label of the control called `name`, if it can be found. */
function labelOf(name: string): string {
  const el = document.querySelector<HTMLElement>(`[name="${CSS.escape(name)}"]`);
  const text = el?.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent : null;
  return (text ?? name).replace(/\*/g, "").trim();
}

/**
 * Use as handleSubmit's second argument: `handleSubmit(onValid, reportInvalid)`.
 * Says how many fields need attention and takes the person to the first one.
 */
export function reportInvalid(errors: FieldErrors<FieldValues>) {
  const names = errorNames(errors);
  if (names.length === 0) return;
  const first = labelOf(names[0]);
  toast.error(
    names.length === 1 ? "1 field needs attention" : `${names.length} fields need attention`,
    names.length === 1 ? `Check ${first}.` : `Start with ${first}.`
  );
  // react-hook-form focuses a plain input; this also covers custom controls and scrolls to it.
  window.setTimeout(() => {
    const target = document.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!target) return;
    target.scrollIntoView({ block: "center" });
    target.focus({ preventScroll: true });
  }, 0);
}

