// Non-component helpers of the signup wizards (kept out of SignupKit.tsx so
// fast refresh keeps working there).

import { useEffect, useRef } from "react";
import type { UseFormReturn } from "react-hook-form";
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

/** Uploaded file metadata the wizard remembers across a refresh — never the
 *  file itself, just the key the server already has and the name shown. */
export interface WizardFileMeta {
  key: string;
  name: string;
}

interface WizardSnapshot {
  step: number;
  values: Record<string, unknown>[];
  files: Record<string, WizardFileMeta | null>;
  /** Date.now() when this snapshot was written. */
  savedAt: number;
}

/** An unclaimed upload is swept after 24h (server/src/services/uploads.ts
 *  UPLOAD_TTL_MS) — but a half-filled wizard left open that long is itself
 *  stale, so a snapshot (and the file keys inside it) is only trusted for an
 *  hour, well inside that sweep window. */
const SNAPSHOT_TTL_MS = 60 * 60 * 1000;

/**
 * Signup data must never drop (owner decision): a refresh should restore the
 * wizard's step, every step's typed values (minus passwords, which never
 * touch storage) and any uploaded file's key/name so the person doesn't have
 * to re-pick it. Call once per wizard with that wizard's forms in step order.
 * `clear()` removes the snapshot once the signup actually succeeds — closing
 * the tab or navigating away does NOT clear it, so Back still restores it.
 */
export function useWizardPersist(
  storageKey: string,
  step: number,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each wizard's steps have unrelated shapes
  forms: UseFormReturn<any>[],
  files: Record<string, WizardFileMeta | null>,
  onRestore: (snapshot: Omit<WizardSnapshot, "savedAt">) => void
) {
  const restored = useRef(false);

  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return;
    try {
      const snapshot = JSON.parse(raw) as WizardSnapshot;
      const fresh = Date.now() - snapshot.savedAt <= SNAPSHOT_TTL_MS;
      if (!fresh) {
        // The whole draft is stale; drop it rather than restore typed text
        // next to upload keys the server may already have swept.
        sessionStorage.removeItem(storageKey);
        return;
      }
      onRestore({ step: snapshot.step, values: snapshot.values, files: snapshot.files });
    } catch {
      sessionStorage.removeItem(storageKey);
    }
    // Restoring only ever happens once, right after mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!restored.current) return;
    const values = forms.map((form) => {
      const current = { ...(form.getValues() as Record<string, unknown>) };
      delete current.password;
      return current;
    });
    const snapshot: WizardSnapshot = { step, values, files, savedAt: Date.now() };
    sessionStorage.setItem(storageKey, JSON.stringify(snapshot));
    // Re-save on every render after restoring: cheap, and simplest way to
    // stay in sync with whatever the forms currently hold.
  });

  return {
    clear: () => sessionStorage.removeItem(storageKey),
  };
}
